import {
  collection,
  doc,
  DocumentReference,
  getDocFromServer,
  getDocs,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  DepositRecord,
  DepositStatus,
  ElecBillingType,
  PaymentStatus,
  Property,
  RoomBill,
  StoredPasscodeLock,
  WaterBillingType,
} from '../types/dorm';
import {
  db,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../firebase';
import { toSafeDocId } from './idUtils';

export const DEFAULT_LEDGER_ID = 'skledger-main';
const MAX_BATCH_OPS = 350;

export interface CloudLedgerSnapshot {
  properties: Property[];
  rooms: RoomBill[];
  deposits: DepositRecord[];
  period: string;
}

type BatchWriteOp =
  | {
      type: 'set';
      ref: DocumentReference;
      data: Record<string, unknown>;
      merge?: boolean;
    }
  | {
      type: 'delete';
      ref: DocumentReference;
    };

let ledgerConfirmed = false;
let lastLocalWriteAt = 0;

function markLocalWrite() {
  lastLocalWriteAt = Date.now();
}

function ledgerDocRef() {
  return doc(db, 'ledgers', DEFAULT_LEDGER_ID);
}

function propertiesColRef() {
  return collection(db, 'ledgers', DEFAULT_LEDGER_ID, 'properties');
}

function roomsColRef() {
  return collection(db, 'ledgers', DEFAULT_LEDGER_ID, 'rooms');
}

function depositsColRef() {
  return collection(db, 'ledgers', DEFAULT_LEDGER_ID, 'deposits');
}

function clampMoney(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(Math.min(100_000_000, num) * 100) / 100;
}

function boundedStr(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function nonEmptyStr(val: unknown, maxLen: number, fallback: string): string {
  const trimmed = boundedStr(val, maxLen);
  return trimmed.length > 0 ? trimmed : fallback.slice(0, maxLen);
}

function sanitizePeriod(period: unknown, fallback = '2026-11'): string {
  const raw = String(period ?? '').trim();
  if (/^\d{4}-\d{2}$/.test(raw)) return raw;
  return /^\d{4}-\d{2}$/.test(fallback)
    ? fallback
    : new Date().toISOString().slice(0, 7);
}

function fromFirestorePasscodeLock(
  data: Record<string, unknown> | undefined
): StoredPasscodeLock | null {
  if (!data) return null;
  const salt = typeof data.passcodeSalt === 'string' ? data.passcodeSalt : '';
  const passcodeHash =
    typeof data.passcodeHash === 'string' ? data.passcodeHash : '';
  const createdAt =
    typeof data.passcodeCreatedAt === 'string' && data.passcodeCreatedAt
      ? data.passcodeCreatedAt
      : '';
  if (
    !/^[0-9a-fA-F]{16,128}$/.test(salt) ||
    !/^[0-9a-fA-F]{32,128}$/.test(passcodeHash) ||
    !createdAt
  ) {
    return null;
  }
  const updatedAt =
    typeof data.passcodeUpdatedAt === 'string' && data.passcodeUpdatedAt
      ? data.passcodeUpdatedAt
      : undefined;
  return { salt, passcodeHash, createdAt, updatedAt };
}

function toFirestorePasscodeFields(
  lock: StoredPasscodeLock
): Record<string, unknown> {
  const fields: Record<string, unknown> = {
    passcodeSalt: lock.salt,
    passcodeHash: lock.passcodeHash,
    passcodeCreatedAt: lock.createdAt.slice(0, 40),
  };
  if (lock.updatedAt) {
    fields.passcodeUpdatedAt = lock.updatedAt.slice(0, 40);
  }
  return fields;
}

function toFirestoreProperty(prop: Property): {
  id: string;
  payload: Record<string, unknown>;
} {
  const safeId = toSafeDocId(prop.id || `prop-${Date.now()}`, 'prop');
  const payload: Record<string, unknown> = {
    id: safeId,
    name: nonEmptyStr(prop.name, 160, 'หอพัก'),
    address: boundedStr(prop.address, 400),
    phone: boundedStr(prop.phone, 64),
    bankInfo: boundedStr(prop.bankInfo, 400),
    receiverName: boundedStr(prop.receiverName, 160),
    defaultElecRate: clampMoney(prop.defaultElecRate),
    defaultWaterRate: clampMoney(prop.defaultWaterRate),
    defaultWaterType:
      prop.defaultWaterType === WaterBillingType.FLAT_RATE ||
      prop.defaultWaterType === WaterBillingType.MINIMUM
        ? prop.defaultWaterType
        : WaterBillingType.PER_UNIT,
    defaultWaterMinFee: clampMoney(prop.defaultWaterMinFee),
    receiptPrefix: boundedStr(prop.receiptPrefix, 16) || 'SKL',
    updatedAt: serverTimestamp(),
  };

  if (typeof prop.taxId === 'string' && prop.taxId.trim()) {
    payload.taxId = boundedStr(prop.taxId, 32);
  }
  if (
    prop.defaultElecType === ElecBillingType.PER_UNIT ||
    prop.defaultElecType === ElecBillingType.FLAT_RATE
  ) {
    payload.defaultElecType = prop.defaultElecType;
  }

  return { id: safeId, payload };
}

function fromFirestoreProperty(
  data: Record<string, unknown>,
  docId: string
): Property {
  return {
    id: typeof data.id === 'string' && data.id ? data.id : docId,
    name: typeof data.name === 'string' ? data.name : 'หอพัก',
    address: typeof data.address === 'string' ? data.address : '-',
    phone: typeof data.phone === 'string' ? data.phone : '-',
    taxId: typeof data.taxId === 'string' && data.taxId ? data.taxId : undefined,
    bankInfo: typeof data.bankInfo === 'string' ? data.bankInfo : '-',
    receiverName:
      typeof data.receiverName === 'string' ? data.receiverName : 'ผู้จัดการหอพัก',
    defaultElecRate: clampMoney(data.defaultElecRate),
    defaultElecType:
      data.defaultElecType === ElecBillingType.FLAT_RATE
        ? ElecBillingType.FLAT_RATE
        : ElecBillingType.PER_UNIT,
    defaultWaterRate: clampMoney(data.defaultWaterRate),
    defaultWaterType:
      data.defaultWaterType === WaterBillingType.FLAT_RATE
        ? WaterBillingType.FLAT_RATE
        : data.defaultWaterType === WaterBillingType.MINIMUM
        ? WaterBillingType.MINIMUM
        : WaterBillingType.PER_UNIT,
    defaultWaterMinFee: clampMoney(data.defaultWaterMinFee),
    receiptPrefix:
      typeof data.receiptPrefix === 'string' && data.receiptPrefix
        ? data.receiptPrefix
        : 'SKL',
  };
}

function toFirestoreRoom(room: RoomBill): {
  id: string;
  payload: Record<string, unknown>;
} {
  const safeId = toSafeDocId(room.id || `room-${Date.now()}`, 'room');
  const safePropId = toSafeDocId(room.propertyId || 'prop-1', 'prop');
  const payload: Record<string, unknown> = {
    id: safeId,
    propertyId: safePropId,
    period: sanitizePeriod(room.period),
    roomNumber: nonEmptyStr(room.roomNumber, 40, '101'),
    tenantName: nonEmptyStr(room.tenantName, 160, 'ไม่ระบุชื่อผู้เช่า'),
    rent: clampMoney(room.rent),
    elecPrev: clampMoney(room.elecPrev),
    elecCurr: clampMoney(room.elecCurr),
    elecRate: clampMoney(room.elecRate),
    waterPrev: clampMoney(room.waterPrev),
    waterCurr: clampMoney(room.waterCurr),
    waterRate: clampMoney(room.waterRate),
    waterType:
      room.waterType === WaterBillingType.FLAT_RATE ||
      room.waterType === WaterBillingType.MINIMUM
        ? room.waterType
        : WaterBillingType.PER_UNIT,
    otherFees: clampMoney(room.otherFees),
    paymentStatus:
      room.paymentStatus === PaymentStatus.PAID ||
      room.paymentStatus === PaymentStatus.OVERDUE
        ? room.paymentStatus
        : PaymentStatus.UNPAID,
    receiptNumber: boundedStr(room.receiptNumber, 64),
    updatedAt: serverTimestamp(),
  };

  if (typeof room.tenantPhone === 'string' && room.tenantPhone.trim()) {
    payload.tenantPhone = boundedStr(room.tenantPhone, 64);
  }
  if (
    room.elecType === ElecBillingType.PER_UNIT ||
    room.elecType === ElecBillingType.FLAT_RATE
  ) {
    payload.elecType = room.elecType;
  }
  if (room.waterMinFee !== undefined) {
    payload.waterMinFee = clampMoney(room.waterMinFee);
  }
  if (typeof room.otherFeesNote === 'string' && room.otherFeesNote.trim()) {
    payload.otherFeesNote = boundedStr(room.otherFeesNote, 300);
  }
  if (typeof room.paidAt === 'string' && room.paidAt.trim()) {
    payload.paidAt = boundedStr(room.paidAt, 32);
  }
  if (typeof room.paymentMethod === 'string' && room.paymentMethod.trim()) {
    payload.paymentMethod = boundedStr(room.paymentMethod, 64);
  }
  if (typeof room.dueDate === 'string' && room.dueDate.trim()) {
    payload.dueDate = boundedStr(room.dueDate, 32);
  }

  return { id: safeId, payload };
}

function fromFirestoreRoom(
  data: Record<string, unknown>,
  docId: string
): RoomBill {
  return {
    id: typeof data.id === 'string' && data.id ? data.id : docId,
    propertyId:
      typeof data.propertyId === 'string' && data.propertyId
        ? data.propertyId
        : 'prop-1',
    period: sanitizePeriod(data.period),
    roomNumber:
      typeof data.roomNumber === 'string' && data.roomNumber
        ? data.roomNumber
        : '101',
    tenantName:
      typeof data.tenantName === 'string' && data.tenantName
        ? data.tenantName
        : 'ไม่ระบุชื่อผู้เช่า',
    tenantPhone:
      typeof data.tenantPhone === 'string' && data.tenantPhone
        ? data.tenantPhone
        : undefined,
    rent: clampMoney(data.rent),
    elecPrev: clampMoney(data.elecPrev),
    elecCurr: clampMoney(data.elecCurr),
    elecRate: clampMoney(data.elecRate),
    elecType:
      data.elecType === ElecBillingType.FLAT_RATE
        ? ElecBillingType.FLAT_RATE
        : ElecBillingType.PER_UNIT,
    waterPrev: clampMoney(data.waterPrev),
    waterCurr: clampMoney(data.waterCurr),
    waterRate: clampMoney(data.waterRate),
    waterType:
      data.waterType === WaterBillingType.FLAT_RATE
        ? WaterBillingType.FLAT_RATE
        : data.waterType === WaterBillingType.MINIMUM
        ? WaterBillingType.MINIMUM
        : WaterBillingType.PER_UNIT,
    waterMinFee:
      data.waterMinFee !== undefined ? clampMoney(data.waterMinFee) : 100,
    otherFees: clampMoney(data.otherFees),
    otherFeesNote:
      typeof data.otherFeesNote === 'string' && data.otherFeesNote
        ? data.otherFeesNote
        : undefined,
    paymentStatus:
      data.paymentStatus === PaymentStatus.PAID
        ? PaymentStatus.PAID
        : data.paymentStatus === PaymentStatus.OVERDUE
        ? PaymentStatus.OVERDUE
        : PaymentStatus.UNPAID,
    paidAt:
      typeof data.paidAt === 'string' && data.paidAt ? data.paidAt : undefined,
    paymentMethod:
      typeof data.paymentMethod === 'string' && data.paymentMethod
        ? data.paymentMethod
        : undefined,
    receiptNumber:
      typeof data.receiptNumber === 'string' ? data.receiptNumber : '',
    dueDate:
      typeof data.dueDate === 'string' && data.dueDate ? data.dueDate : undefined,
  };
}

function toFirestoreDeposit(dep: DepositRecord): {
  id: string;
  payload: Record<string, unknown>;
} {
  const safeId = toSafeDocId(dep.id || `dep-${Date.now()}`, 'dep');
  const safePropId = toSafeDocId(dep.propertyId || 'prop-1', 'prop');
  const payload: Record<string, unknown> = {
    id: safeId,
    propertyId: safePropId,
    roomNumber: nonEmptyStr(dep.roomNumber, 40, '101'),
    tenantName: nonEmptyStr(dep.tenantName, 160, 'ไม่ระบุชื่อผู้เช่า'),
    depositAmount: clampMoney(dep.depositAmount),
    advanceRent: clampMoney(dep.advanceRent),
    depositDate: boundedStr(dep.depositDate, 32) || new Date().toISOString().slice(0, 10),
    status:
      dep.status === DepositStatus.REFUNDED ||
      dep.status === DepositStatus.DEDUCTED
        ? dep.status
        : DepositStatus.HELD,
    deductionAmount: clampMoney(dep.deductionAmount),
    refundedAmount: clampMoney(dep.refundedAmount),
    updatedAt: serverTimestamp(),
  };

  if (typeof dep.tenantPhone === 'string' && dep.tenantPhone.trim()) {
    payload.tenantPhone = boundedStr(dep.tenantPhone, 64);
  }
  if (typeof dep.settledDate === 'string' && dep.settledDate.trim()) {
    payload.settledDate = boundedStr(dep.settledDate, 32);
  }
  if (typeof dep.note === 'string' && dep.note.trim()) {
    payload.note = boundedStr(dep.note, 400);
  }

  return { id: safeId, payload };
}

function fromFirestoreDeposit(
  data: Record<string, unknown>,
  docId: string
): DepositRecord {
  return {
    id: typeof data.id === 'string' && data.id ? data.id : docId,
    propertyId:
      typeof data.propertyId === 'string' && data.propertyId
        ? data.propertyId
        : 'prop-1',
    roomNumber:
      typeof data.roomNumber === 'string' && data.roomNumber
        ? data.roomNumber
        : '101',
    tenantName:
      typeof data.tenantName === 'string' && data.tenantName
        ? data.tenantName
        : 'ไม่ระบุชื่อผู้เช่า',
    tenantPhone:
      typeof data.tenantPhone === 'string' && data.tenantPhone
        ? data.tenantPhone
        : undefined,
    depositAmount: clampMoney(data.depositAmount),
    advanceRent: clampMoney(data.advanceRent),
    depositDate:
      typeof data.depositDate === 'string' && data.depositDate
        ? data.depositDate
        : new Date().toISOString().slice(0, 10),
    status:
      data.status === DepositStatus.REFUNDED
        ? DepositStatus.REFUNDED
        : data.status === DepositStatus.DEDUCTED
        ? DepositStatus.DEDUCTED
        : DepositStatus.HELD,
    deductionAmount: clampMoney(data.deductionAmount),
    refundedAmount: clampMoney(data.refundedAmount),
    settledDate:
      typeof data.settledDate === 'string' && data.settledDate
        ? data.settledDate
        : undefined,
    note: typeof data.note === 'string' && data.note ? data.note : undefined,
  };
}

async function commitWriteOperations(ops: BatchWriteOp[]): Promise<void> {
  markLocalWrite();
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const chunk = ops.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const op of chunk) {
      if (op.type === 'set') {
        if (op.merge) {
          batch.set(op.ref, op.data, { merge: true });
        } else {
          batch.set(op.ref, op.data);
        }
      } else {
        batch.delete(op.ref);
      }
    }
    await batch.commit();
    markLocalWrite();
  }
}

async function ensureLedgerExists(fallbackPeriod = '2026-11'): Promise<void> {
  if (ledgerConfirmed) return;
  try {
    const snap = await getDocFromServer(ledgerDocRef());
    if (snap.exists()) {
      ledgerConfirmed = true;
      return;
    }
    markLocalWrite();
    await setDoc(
      ledgerDocRef(),
      {
        ledgerId: DEFAULT_LEDGER_ID,
        period: sanitizePeriod(fallbackPeriod),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    markLocalWrite();
    ledgerConfirmed = true;
  } catch {
    // Allow Firestore offline queue or subsequent write handlers to report errors
  }
}

export async function cloudFetchPasscodeLock(): Promise<StoredPasscodeLock | null> {
  const path = `ledgers/${DEFAULT_LEDGER_ID}`;
  try {
    const snap = await getDocFromServer(ledgerDocRef());
    if (!snap.exists()) return null;
    ledgerConfirmed = true;
    return fromFirestorePasscodeLock(snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function cloudSetupPasscodeLock(
  lock: StoredPasscodeLock,
  fallbackPeriod = '2026-11'
): Promise<{ created: boolean; lock: StoredPasscodeLock }> {
  const path = `ledgers/${DEFAULT_LEDGER_ID}`;
  try {
    markLocalWrite();
    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ledgerDocRef());
      if (snap.exists()) {
        const existing = fromFirestorePasscodeLock(
          snap.data() as Record<string, unknown>
        );
        if (existing) {
          return { created: false, lock: existing };
        }
        tx.set(
          ledgerDocRef(),
          {
            ...toFirestorePasscodeFields(lock),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        return { created: true, lock };
      }

      tx.set(ledgerDocRef(), {
        ledgerId: DEFAULT_LEDGER_ID,
        period: sanitizePeriod(fallbackPeriod),
        ...toFirestorePasscodeFields(lock),
        updatedAt: serverTimestamp(),
      });
      return { created: true, lock };
    });
    markLocalWrite();
    ledgerConfirmed = true;
    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cloudUpdatePasscodeLock(
  lock: StoredPasscodeLock,
  fallbackPeriod = '2026-11'
): Promise<void> {
  const path = `ledgers/${DEFAULT_LEDGER_ID}`;
  try {
    markLocalWrite();
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ledgerDocRef());
      if (snap.exists()) {
        const existing = fromFirestorePasscodeLock(
          snap.data() as Record<string, unknown>
        );
        tx.set(
          ledgerDocRef(),
          {
            ...toFirestorePasscodeFields({
              ...lock,
              createdAt: existing?.createdAt || lock.createdAt,
            }),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } else {
        tx.set(ledgerDocRef(), {
          ledgerId: DEFAULT_LEDGER_ID,
          period: sanitizePeriod(fallbackPeriod),
          ...toFirestorePasscodeFields(lock),
          updatedAt: serverTimestamp(),
        });
      }
    });
    markLocalWrite();
    ledgerConfirmed = true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cloudSetPeriod(period: string): Promise<void> {
  const path = `ledgers/${DEFAULT_LEDGER_ID}`;
  try {
    markLocalWrite();
    await setDoc(
      ledgerDocRef(),
      {
        ledgerId: DEFAULT_LEDGER_ID,
        period: sanitizePeriod(period),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    markLocalWrite();
    ledgerConfirmed = true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cloudUpsertProperty(prop: Property): Promise<void> {
  const { id, payload } = toFirestoreProperty(prop);
  const path = `ledgers/${DEFAULT_LEDGER_ID}/properties/${id}`;
  try {
    await ensureLedgerExists();
    markLocalWrite();
    await setDoc(doc(propertiesColRef(), id), payload);
    markLocalWrite();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cloudDeletePropertyWithChildren(
  propId: string,
  roomIds: string[],
  depositIds: string[]
): Promise<void> {
  const safePropId = toSafeDocId(propId, 'prop');
  const path = `ledgers/${DEFAULT_LEDGER_ID}/properties/${safePropId}`;
  try {
    await ensureLedgerExists();
    const ops: BatchWriteOp[] = [
      { type: 'delete', ref: doc(propertiesColRef(), safePropId) },
      ...roomIds.map((rid) => ({
        type: 'delete' as const,
        ref: doc(roomsColRef(), toSafeDocId(rid, 'room')),
      })),
      ...depositIds.map((did) => ({
        type: 'delete' as const,
        ref: doc(depositsColRef(), toSafeDocId(did, 'dep')),
      })),
    ];
    await commitWriteOperations(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function cloudUpsertRoom(room: RoomBill): Promise<void> {
  const { id, payload } = toFirestoreRoom(room);
  const path = `ledgers/${DEFAULT_LEDGER_ID}/rooms/${id}`;
  try {
    await ensureLedgerExists(room.period);
    markLocalWrite();
    await setDoc(doc(roomsColRef(), id), payload);
    markLocalWrite();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cloudUpsertRooms(
  roomsToWrite: RoomBill[],
  nextPeriod?: string
): Promise<void> {
  if (roomsToWrite.length === 0 && !nextPeriod) return;
  const path = `ledgers/${DEFAULT_LEDGER_ID}/rooms`;
  try {
    await ensureLedgerExists(nextPeriod || roomsToWrite[0]?.period);
    const ops: BatchWriteOp[] = [];
    if (nextPeriod) {
      ops.push({
        type: 'set',
        ref: ledgerDocRef(),
        merge: true,
        data: {
          ledgerId: DEFAULT_LEDGER_ID,
          period: sanitizePeriod(nextPeriod),
          updatedAt: serverTimestamp(),
        },
      });
    }
    for (const r of roomsToWrite) {
      const { id, payload } = toFirestoreRoom(r);
      ops.push({
        type: 'set',
        ref: doc(roomsColRef(), id),
        data: payload,
      });
    }
    await commitWriteOperations(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cloudDeleteRoom(roomId: string): Promise<void> {
  const safeId = toSafeDocId(roomId, 'room');
  const path = `ledgers/${DEFAULT_LEDGER_ID}/rooms/${safeId}`;
  try {
    await ensureLedgerExists();
    const ops: BatchWriteOp[] = [
      { type: 'delete', ref: doc(roomsColRef(), safeId) },
    ];
    await commitWriteOperations(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function cloudUpsertDeposit(dep: DepositRecord): Promise<void> {
  const { id, payload } = toFirestoreDeposit(dep);
  const path = `ledgers/${DEFAULT_LEDGER_ID}/deposits/${id}`;
  try {
    await ensureLedgerExists();
    markLocalWrite();
    await setDoc(doc(depositsColRef(), id), payload);
    markLocalWrite();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cloudDeleteDeposit(depId: string): Promise<void> {
  const safeId = toSafeDocId(depId, 'dep');
  const path = `ledgers/${DEFAULT_LEDGER_ID}/deposits/${safeId}`;
  try {
    await ensureLedgerExists();
    const ops: BatchWriteOp[] = [
      { type: 'delete', ref: doc(depositsColRef(), safeId) },
    ];
    await commitWriteOperations(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function cloudReplaceAll(snapshot: CloudLedgerSnapshot): Promise<void> {
  const path = `ledgers/${DEFAULT_LEDGER_ID}`;
  try {
    const [existingPropsSnap, existingRoomsSnap, existingDepositsSnap] =
      await Promise.all([
        getDocs(propertiesColRef()),
        getDocs(roomsColRef()),
        getDocs(depositsColRef()),
      ]);

    const nextPropIds = new Set(
      snapshot.properties.map((p) => toSafeDocId(p.id, 'prop'))
    );
    const nextRoomIds = new Set(
      snapshot.rooms.map((r) => toSafeDocId(r.id, 'room'))
    );
    const nextDepositIds = new Set(
      snapshot.deposits.map((d) => toSafeDocId(d.id, 'dep'))
    );

    const ops: BatchWriteOp[] = [
      {
        type: 'set',
        ref: ledgerDocRef(),
        merge: true,
        data: {
          ledgerId: DEFAULT_LEDGER_ID,
          period: sanitizePeriod(snapshot.period),
          updatedAt: serverTimestamp(),
        },
      },
    ];

    existingPropsSnap.forEach((d) => {
      if (!nextPropIds.has(d.id)) {
        ops.push({ type: 'delete', ref: d.ref });
      }
    });
    existingRoomsSnap.forEach((d) => {
      if (!nextRoomIds.has(d.id)) {
        ops.push({ type: 'delete', ref: d.ref });
      }
    });
    existingDepositsSnap.forEach((d) => {
      if (!nextDepositIds.has(d.id)) {
        ops.push({ type: 'delete', ref: d.ref });
      }
    });

    for (const prop of snapshot.properties) {
      const { id, payload } = toFirestoreProperty(prop);
      ops.push({
        type: 'set',
        ref: doc(propertiesColRef(), id),
        data: payload,
      });
    }
    for (const room of snapshot.rooms) {
      const { id, payload } = toFirestoreRoom(room);
      ops.push({
        type: 'set',
        ref: doc(roomsColRef(), id),
        data: payload,
      });
    }
    for (const dep of snapshot.deposits) {
      const { id, payload } = toFirestoreDeposit(dep);
      ops.push({
        type: 'set',
        ref: doc(depositsColRef(), id),
        data: payload,
      });
    }

    await commitWriteOperations(ops);
    ledgerConfirmed = true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cloudMergeBundle(
  snapshot: Partial<CloudLedgerSnapshot>
): Promise<void> {
  const path = `ledgers/${DEFAULT_LEDGER_ID}`;
  try {
    await ensureLedgerExists(snapshot.period);
    const ops: BatchWriteOp[] = [];
    if (snapshot.period) {
      ops.push({
        type: 'set',
        ref: ledgerDocRef(),
        merge: true,
        data: {
          ledgerId: DEFAULT_LEDGER_ID,
          period: sanitizePeriod(snapshot.period),
          updatedAt: serverTimestamp(),
        },
      });
    }
    for (const prop of snapshot.properties || []) {
      const { id, payload } = toFirestoreProperty(prop);
      ops.push({
        type: 'set',
        ref: doc(propertiesColRef(), id),
        data: payload,
      });
    }
    for (const room of snapshot.rooms || []) {
      const { id, payload } = toFirestoreRoom(room);
      ops.push({
        type: 'set',
        ref: doc(roomsColRef(), id),
        data: payload,
      });
    }
    for (const dep of snapshot.deposits || []) {
      const { id, payload } = toFirestoreDeposit(dep);
      ops.push({
        type: 'set',
        ref: doc(depositsColRef(), id),
        data: payload,
      });
    }
    await commitWriteOperations(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cloudImportCsvScope(params: {
  createdProperties: Property[];
  upsertedRooms: RoomBill[];
  deleteRoomIds: string[];
  nextPeriod?: string;
}): Promise<void> {
  const path = `ledgers/${DEFAULT_LEDGER_ID}/rooms`;
  try {
    await ensureLedgerExists(params.nextPeriod || params.upsertedRooms[0]?.period);
    const ops: BatchWriteOp[] = [];

    if (params.nextPeriod) {
      ops.push({
        type: 'set',
        ref: ledgerDocRef(),
        merge: true,
        data: {
          ledgerId: DEFAULT_LEDGER_ID,
          period: sanitizePeriod(params.nextPeriod),
          updatedAt: serverTimestamp(),
        },
      });
    }
    for (const prop of params.createdProperties) {
      const { id, payload } = toFirestoreProperty(prop);
      ops.push({
        type: 'set',
        ref: doc(propertiesColRef(), id),
        data: payload,
      });
    }
    for (const rid of params.deleteRoomIds) {
      ops.push({
        type: 'delete',
        ref: doc(roomsColRef(), toSafeDocId(rid, 'room')),
      });
    }
    for (const room of params.upsertedRooms) {
      const { id, payload } = toFirestoreRoom(room);
      ops.push({
        type: 'set',
        ref: doc(roomsColRef(), id),
        data: payload,
      });
    }

    await commitWriteOperations(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface SubscribeCloudLedgerParams {
  localSnapshot: CloudLedgerSnapshot;
  initialLocalPasscodeLock?: StoredPasscodeLock | null;
  onCloudProperties: (properties: Property[]) => void;
  onCloudRooms: (rooms: RoomBill[]) => void;
  onCloudDeposits: (deposits: DepositRecord[]) => void;
  onCloudPeriod: (period: string) => void;
  onCloudPasscodeLock: (lock: StoredPasscodeLock | null) => void;
  onRemoteUpdateToast: (message: string) => void;
  onError: (err: Error) => void;
}

export function initializeOrSubscribeCloudLedger(
  params: SubscribeCloudLedgerParams
): () => void {
  let cancelled = false;
  const unsubscribers: Array<() => void> = [];

  const hydrated = {
    ledger: false,
    properties: false,
    rooms: false,
    deposits: false,
  };
  let toastTimer: number | null = null;
  const scheduleRemoteToast = () => {
    if (Date.now() - lastLocalWriteAt < 3000) return;
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(() => {
      toastTimer = null;
      if (Date.now() - lastLocalWriteAt < 3000) return;
      params.onRemoteUpdateToast('ซิงค์ข้อมูลล่าสุดจากอุปกรณ์อื่นอัตโนมัติแล้ว');
    }, 250);
  };

  const attachListeners = () => {
    if (cancelled) return;

    unsubscribers.push(
      onSnapshot(
        ledgerDocRef(),
        (snap) => {
          if (cancelled || !snap.exists()) return;
          ledgerConfirmed = true;
          const data = snap.data() as Record<string, unknown>;
          const nextPeriod = sanitizePeriod(data.period);
          const nextLock = fromFirestorePasscodeLock(data);
          const wasHydrated = hydrated.ledger;
          hydrated.ledger = true;
          params.onCloudPasscodeLock(nextLock);
          params.onCloudPeriod(nextPeriod);
          if (wasHydrated && !snap.metadata.hasPendingWrites && !snap.metadata.fromCache) {
            scheduleRemoteToast();
          }
        },
        (error) => {
          try {
            handleFirestoreError(
              error,
              OperationType.GET,
              `ledgers/${DEFAULT_LEDGER_ID}`
            );
          } catch (wrapped) {
            params.onError(
              wrapped instanceof Error ? wrapped : new Error(String(wrapped))
            );
          }
        }
      )
    );

    unsubscribers.push(
      onSnapshot(
        propertiesColRef(),
        (snap) => {
          if (cancelled) return;
          const nextProps = snap.docs
            .map((d) => fromFirestoreProperty(d.data() as Record<string, unknown>, d.id))
            .sort((a, b) => a.id.localeCompare(b.id));
          const wasHydrated = hydrated.properties;
          hydrated.properties = true;
          params.onCloudProperties(nextProps);
          if (wasHydrated && !snap.metadata.hasPendingWrites && !snap.metadata.fromCache) {
            scheduleRemoteToast();
          }
        },
        (error) => {
          try {
            handleFirestoreError(
              error,
              OperationType.LIST,
              `ledgers/${DEFAULT_LEDGER_ID}/properties`
            );
          } catch (wrapped) {
            params.onError(
              wrapped instanceof Error ? wrapped : new Error(String(wrapped))
            );
          }
        }
      )
    );

    unsubscribers.push(
      onSnapshot(
        roomsColRef(),
        (snap) => {
          if (cancelled) return;
          const nextRooms = snap.docs
            .map((d) => fromFirestoreRoom(d.data() as Record<string, unknown>, d.id))
            .sort((a, b) => a.id.localeCompare(b.id));
          const wasHydrated = hydrated.rooms;
          hydrated.rooms = true;
          params.onCloudRooms(nextRooms);
          if (wasHydrated && !snap.metadata.hasPendingWrites && !snap.metadata.fromCache) {
            scheduleRemoteToast();
          }
        },
        (error) => {
          try {
            handleFirestoreError(
              error,
              OperationType.LIST,
              `ledgers/${DEFAULT_LEDGER_ID}/rooms`
            );
          } catch (wrapped) {
            params.onError(
              wrapped instanceof Error ? wrapped : new Error(String(wrapped))
            );
          }
        }
      )
    );

    unsubscribers.push(
      onSnapshot(
        depositsColRef(),
        (snap) => {
          if (cancelled) return;
          const nextDeposits = snap.docs
            .map((d) => fromFirestoreDeposit(d.data() as Record<string, unknown>, d.id))
            .sort((a, b) => a.id.localeCompare(b.id));
          const wasHydrated = hydrated.deposits;
          hydrated.deposits = true;
          params.onCloudDeposits(nextDeposits);
          if (wasHydrated && !snap.metadata.hasPendingWrites && !snap.metadata.fromCache) {
            scheduleRemoteToast();
          }
        },
        (error) => {
          try {
            handleFirestoreError(
              error,
              OperationType.LIST,
              `ledgers/${DEFAULT_LEDGER_ID}/deposits`
            );
          } catch (wrapped) {
            params.onError(
              wrapped instanceof Error ? wrapped : new Error(String(wrapped))
            );
          }
        }
      )
    );
  };

  void (async () => {
    try {
      await testConnection();
      const ledgerSnap = await getDocFromServer(ledgerDocRef());
      if (cancelled) return;

      if (!ledgerSnap.exists()) {
        const seedLedgerData: Record<string, unknown> = {
          ledgerId: DEFAULT_LEDGER_ID,
          period: sanitizePeriod(params.localSnapshot.period),
          updatedAt: serverTimestamp(),
          ...(params.initialLocalPasscodeLock
            ? toFirestorePasscodeFields(params.initialLocalPasscodeLock)
            : {}),
        };
        const seedOps: BatchWriteOp[] = [
          {
            type: 'set',
            ref: ledgerDocRef(),
            merge: true,
            data: seedLedgerData,
          },
        ];

        for (const prop of params.localSnapshot.properties) {
          const { id, payload } = toFirestoreProperty(prop);
          seedOps.push({
            type: 'set',
            ref: doc(propertiesColRef(), id),
            data: payload,
          });
        }
        for (const room of params.localSnapshot.rooms) {
          const { id, payload } = toFirestoreRoom(room);
          seedOps.push({
            type: 'set',
            ref: doc(roomsColRef(), id),
            data: payload,
          });
        }
        for (const dep of params.localSnapshot.deposits) {
          const { id, payload } = toFirestoreDeposit(dep);
          seedOps.push({
            type: 'set',
            ref: doc(depositsColRef(), id),
            data: payload,
          });
        }

        await commitWriteOperations(seedOps);
        ledgerConfirmed = true;
        if (!cancelled) {
          params.onCloudPasscodeLock(params.initialLocalPasscodeLock ?? null);
        }
      } else {
        ledgerConfirmed = true;
        const ledgerData = ledgerSnap.data() as Record<string, unknown>;
        const cloudLock = fromFirestorePasscodeLock(ledgerData);
        if (!cloudLock && params.initialLocalPasscodeLock) {
          try {
            const promoted = await cloudSetupPasscodeLock(
              params.initialLocalPasscodeLock,
              params.localSnapshot.period
            );
            if (!cancelled) {
              params.onCloudPasscodeLock(promoted.lock);
            }
          } catch {
            if (!cancelled) {
              params.onCloudPasscodeLock(params.initialLocalPasscodeLock);
            }
          }
        } else if (!cancelled) {
          params.onCloudPasscodeLock(cloudLock);
        }
      }
    } catch {
      if (!cancelled) {
        params.onCloudPasscodeLock(params.initialLocalPasscodeLock ?? null);
      }
      // Offline or unreachable at startup: attach listeners so Firestore SDK syncs when online
    } finally {
      if (!cancelled) {
        attachListeners();
      }
    }
  })();

  return () => {
    cancelled = true;
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
    }
    unsubscribers.forEach((unsub) => unsub());
  };
}
