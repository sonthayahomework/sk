import {
  BackupBundle,
  ComputedRoomBill,
  DepositRecord,
  DepositStatus,
  ElecBillingType,
  PaymentStatus,
  Property,
  RoomBill,
  WaterBillingType,
} from '../types/dorm';
import { computeRoomBill, generateReceiptNumber } from './calculations';
import { toSafeDocId } from './idUtils';

export const EXPORT_HEADERS = [
  'หอพัก',
  'งวดเดือน',
  'เลขห้อง',
  'ชื่อผู้เช่า',
  'ค่าเช่าห้อง',
  'มิเตอร์ไฟยกมา',
  'มิเตอร์ไฟปัจจุบัน',
  'หน่วยไฟที่ใช้',
  'อัตราค่าไฟ/หน่วย',
  'รวมค่าไฟ',
  'มิเตอร์น้ำยกมา',
  'มิเตอร์น้ำปัจจุบัน',
  'หน่วยน้ำที่ใช้',
  'อัตราค่าน้ำ/หน่วย',
  'ประเภทค่าน้ำ',
  'รวมค่าน้ำ',
  'ค่าใช้จ่ายอื่น ๆ',
  'หมายเหตุค่าใช้จ่ายอื่น',
  'ยอดรวมสุทธิ',
  'สถานะชำระเงิน',
  'เลขที่ใบเสร็จ',
  'ประเภทค่าไฟ',
];

export function roomsToExportRows(
  rooms: RoomBill[],
  properties: Property[]
): (string | number)[][] {
  const propMap = new Map(properties.map((p) => [p.id, p]));
  const dataRows = rooms.map((room) => {
    const computed: ComputedRoomBill = computeRoomBill(room);
    const propName = propMap.get(room.propertyId)?.name || room.propertyId;
    return [
      propName,
      computed.period,
      computed.roomNumber,
      computed.tenantName,
      computed.rent,
      computed.elecPrev,
      computed.elecCurr,
      computed.elecUnits,
      computed.elecRate,
      computed.elecTotal,
      computed.waterPrev,
      computed.waterCurr,
      computed.waterUnits,
      computed.waterRate,
      computed.waterType,
      computed.waterTotal,
      computed.otherFees,
      computed.otherFeesNote || '',
      computed.grandTotal,
      computed.paymentStatus,
      computed.receiptNumber,
      computed.elecType || ElecBillingType.PER_UNIT,
    ];
  });

  return [EXPORT_HEADERS, ...dataRows];
}

export function buildCsvText(
  rooms: RoomBill[],
  properties: Property[],
  includeBom = true
): string {
  const rows = roomsToExportRows(rooms, properties);
  const body = rows
    .map((row) =>
      row
        .map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`)
        .join(',')
    )
    .join('\n');
  return includeBom ? '\uFEFF' + body : body;
}

export function downloadCsvExport(
  rooms: RoomBill[],
  properties: Property[],
  filename: string
): void {
  const csvContent = buildCsvText(rooms, properties, true);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function createBackupBundle(
  properties: Property[],
  rooms: RoomBill[],
  deposits: DepositRecord[],
  period: string
): BackupBundle {
  return {
    app: 'SKLedger',
    version: 1,
    exportedAt: new Date().toISOString(),
    period,
    properties,
    rooms,
    deposits,
  };
}

export function downloadJsonBackup(bundle: BackupBundle): void {
  const dateTag = new Date().toISOString().slice(0, 10);
  const json = JSON.stringify(bundle, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `SKLedger-backup-${dateTag}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export function parseBackupJsonText(rawText: string): BackupBundle {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('ไฟล์ที่เลือกไม่ใช่ไฟล์ JSON ที่ถูกต้อง');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('โครงสร้างไฟล์สำรองข้อมูลไม่ถูกต้อง');
  }

  const obj = parsed as Record<string, unknown>;
  if (
    !Array.isArray(obj.properties) ||
    !Array.isArray(obj.rooms) ||
    (obj.deposits !== undefined && !Array.isArray(obj.deposits))
  ) {
    throw new Error(
      'ไม่พบข้อมูลหอพักหรือข้อมูลห้องเช่าที่สมบูรณ์ในไฟล์สำรองข้อมูลนี้'
    );
  }

  const propIdMap = new Map<string, string>();
  const usedPropIds = new Set<string>();
  const properties: Property[] = obj.properties
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
    .map((p, idx) => {
      const rawId =
        typeof p.id === 'string' && p.id.trim()
          ? p.id.trim()
          : `prop-${Date.now()}-${idx}`;
      let safeId = toSafeDocId(rawId, `prop-${idx + 1}`);
      if (usedPropIds.has(safeId)) {
        safeId = toSafeDocId(`${safeId}-${idx + 1}`, 'prop');
      }
      usedPropIds.add(safeId);
      propIdMap.set(rawId, safeId);
      propIdMap.set(safeId, safeId);

      return {
        id: safeId,
        name:
          typeof p.name === 'string' && p.name.trim()
            ? p.name.trim()
            : `หอพัก ${idx + 1}`,
        address: typeof p.address === 'string' ? p.address : '-',
        phone: typeof p.phone === 'string' ? p.phone : '-',
        taxId: typeof p.taxId === 'string' && p.taxId ? p.taxId : undefined,
        bankInfo:
          typeof p.bankInfo === 'string' && p.bankInfo
            ? p.bankInfo
            : 'ติดต่อสำนักงานหอพักเพื่อชำระเงิน',
        receiverName:
          typeof p.receiverName === 'string' && p.receiverName
            ? p.receiverName
            : 'ผู้จัดการหอพัก',
        defaultElecRate: Math.max(0, Number(p.defaultElecRate) || 7),
        defaultElecType:
          p.defaultElecType === ElecBillingType.FLAT_RATE
            ? ElecBillingType.FLAT_RATE
            : ElecBillingType.PER_UNIT,
        defaultWaterRate: Math.max(0, Number(p.defaultWaterRate) || 18),
        defaultWaterType:
          p.defaultWaterType === WaterBillingType.FLAT_RATE
            ? WaterBillingType.FLAT_RATE
            : p.defaultWaterType === WaterBillingType.MINIMUM
            ? WaterBillingType.MINIMUM
            : WaterBillingType.PER_UNIT,
        defaultWaterMinFee: Math.max(0, Number(p.defaultWaterMinFee) || 100),
        receiptPrefix:
          typeof p.receiptPrefix === 'string' && p.receiptPrefix
            ? p.receiptPrefix
            : `SK${idx + 1}`,
      };
    });

  const usedRoomIds = new Set<string>();
  const rooms: RoomBill[] = obj.rooms
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
    .map((r, idx) => {
      const rawRoomId =
        typeof r.id === 'string' && r.id.trim()
          ? r.id.trim()
          : `room-${Date.now()}-${idx}`;
      let safeRoomId = toSafeDocId(rawRoomId, `room-${idx + 1}`);
      if (usedRoomIds.has(safeRoomId)) {
        safeRoomId = toSafeDocId(`${safeRoomId}-${idx + 1}`, 'room');
      }
      usedRoomIds.add(safeRoomId);

      const rawPropRef =
        typeof r.propertyId === 'string' && r.propertyId.trim()
          ? r.propertyId.trim()
          : '';
      const mappedPropId =
        propIdMap.get(rawPropRef) ||
        (rawPropRef ? toSafeDocId(rawPropRef, 'prop') : '') ||
        properties[0]?.id ||
        'prop-1';

      return {
        id: safeRoomId,
        propertyId: mappedPropId,
        period:
          typeof r.period === 'string' && /^\d{4}-\d{2}$/.test(r.period)
            ? r.period
            : new Date().toISOString().slice(0, 7),
        roomNumber:
          typeof r.roomNumber === 'string' && r.roomNumber.trim()
            ? r.roomNumber.trim()
            : `R-${idx + 1}`,
        tenantName:
          typeof r.tenantName === 'string' && r.tenantName.trim()
            ? r.tenantName.trim()
            : 'ไม่ระบุชื่อผู้เช่า',
        tenantPhone: typeof r.tenantPhone === 'string' ? r.tenantPhone : undefined,
        rent: Math.max(0, Number(r.rent) || 0),
        elecPrev: Math.max(0, Number(r.elecPrev) || 0),
        elecCurr: Math.max(0, Number(r.elecCurr) || 0),
        elecRate: Math.max(0, Number(r.elecRate) || 0),
        elecType:
          r.elecType === ElecBillingType.FLAT_RATE
            ? ElecBillingType.FLAT_RATE
            : ElecBillingType.PER_UNIT,
        waterPrev: Math.max(0, Number(r.waterPrev) || 0),
        waterCurr: Math.max(0, Number(r.waterCurr) || 0),
        waterRate: Math.max(0, Number(r.waterRate) || 0),
        waterType:
          r.waterType === WaterBillingType.FLAT_RATE
            ? WaterBillingType.FLAT_RATE
            : r.waterType === WaterBillingType.MINIMUM
            ? WaterBillingType.MINIMUM
            : WaterBillingType.PER_UNIT,
        waterMinFee: Math.max(0, Number(r.waterMinFee) || 100),
        otherFees: Math.max(0, Number(r.otherFees) || 0),
        otherFeesNote:
          typeof r.otherFeesNote === 'string' ? r.otherFeesNote : undefined,
        paymentStatus:
          r.paymentStatus === PaymentStatus.PAID
            ? PaymentStatus.PAID
            : r.paymentStatus === PaymentStatus.OVERDUE
            ? PaymentStatus.OVERDUE
            : PaymentStatus.UNPAID,
        paidAt: typeof r.paidAt === 'string' ? r.paidAt : undefined,
        paymentMethod:
          typeof r.paymentMethod === 'string' ? r.paymentMethod : undefined,
        receiptNumber:
          typeof r.receiptNumber === 'string' && r.receiptNumber
            ? r.receiptNumber
            : `SK-${idx + 1}`,
        dueDate: typeof r.dueDate === 'string' ? r.dueDate : undefined,
      };
    });

  const validPropertyIds = new Set(properties.map((p) => p.id));
  const normalizedRooms: RoomBill[] = rooms.map((r) => ({
    ...r,
    propertyId: validPropertyIds.has(r.propertyId)
      ? r.propertyId
      : properties[0]?.id || r.propertyId,
  }));

  const usedDepositIds = new Set<string>();
  const deposits: DepositRecord[] = Array.isArray(obj.deposits)
    ? obj.deposits
        .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
        .map((d, idx) => {
          const rawStatus = d.status;
          const status =
            rawStatus === DepositStatus.REFUNDED
              ? DepositStatus.REFUNDED
              : rawStatus === DepositStatus.DEDUCTED
              ? DepositStatus.DEDUCTED
              : DepositStatus.HELD;
          const rawPropRef =
            typeof d.propertyId === 'string' ? d.propertyId.trim() : '';
          const mappedProp = propIdMap.get(rawPropRef) || rawPropRef;
          const rawPropId =
            mappedProp && validPropertyIds.has(mappedProp)
              ? mappedProp
              : properties[0]?.id || 'prop-1';

          const rawDepId =
            typeof d.id === 'string' && d.id.trim()
              ? d.id.trim()
              : `dep-${Date.now()}-${idx}`;
          let safeDepId = toSafeDocId(rawDepId, `dep-${idx + 1}`);
          if (usedDepositIds.has(safeDepId)) {
            safeDepId = toSafeDocId(`${safeDepId}-${idx + 1}`, 'dep');
          }
          usedDepositIds.add(safeDepId);

          return {
            id: safeDepId,
            propertyId: rawPropId,
            roomNumber:
              typeof d.roomNumber === 'string' && d.roomNumber.trim()
                ? d.roomNumber.trim()
                : `R-${idx + 1}`,
            tenantName:
              typeof d.tenantName === 'string' && d.tenantName.trim()
                ? d.tenantName.trim()
                : 'ไม่ระบุชื่อผู้เช่า',
            tenantPhone:
              typeof d.tenantPhone === 'string' && d.tenantPhone.trim()
                ? d.tenantPhone.trim()
                : undefined,
            depositAmount: Math.max(0, Number(d.depositAmount) || 0),
            advanceRent: Math.max(0, Number(d.advanceRent) || 0),
            depositDate:
              typeof d.depositDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.depositDate)
                ? d.depositDate
                : new Date().toISOString().slice(0, 10),
            status,
            deductionAmount: Math.max(0, Number(d.deductionAmount) || 0),
            refundedAmount: Math.max(0, Number(d.refundedAmount) || 0),
            settledDate:
              typeof d.settledDate === 'string' && d.settledDate.trim()
                ? d.settledDate.trim()
                : undefined,
            note:
              typeof d.note === 'string' && d.note.trim()
                ? d.note.trim()
                : undefined,
          };
        })
    : [];

  return {
    app: 'SKLedger',
    version: Number(obj.version) || 1,
    exportedAt:
      typeof obj.exportedAt === 'string'
        ? obj.exportedAt
        : new Date().toISOString(),
    period:
      typeof obj.period === 'string' && /^\d{4}-\d{2}$/.test(obj.period)
        ? obj.period
        : rooms[0]?.period || new Date().toISOString().slice(0, 7),
    properties,
    rooms: normalizedRooms,
    deposits,
  };
}

export function parseCsvText(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

const THAI_MONTH_MAP: { pattern: string; month: string }[] = [
  { pattern: 'มกราคม', month: '01' },
  { pattern: 'ม.ค.', month: '01' },
  { pattern: 'มค', month: '01' },
  { pattern: 'กุมภาพันธ์', month: '02' },
  { pattern: 'ก.พ.', month: '02' },
  { pattern: 'กพ', month: '02' },
  { pattern: 'มีนาคม', month: '03' },
  { pattern: 'มี.ค.', month: '03' },
  { pattern: 'มีค', month: '03' },
  { pattern: 'เมษายน', month: '04' },
  { pattern: 'เม.ย.', month: '04' },
  { pattern: 'เมย', month: '04' },
  { pattern: 'พฤษภาคม', month: '05' },
  { pattern: 'พ.ค.', month: '05' },
  { pattern: 'พค', month: '05' },
  { pattern: 'มิถุนายน', month: '06' },
  { pattern: 'มิ.ย.', month: '06' },
  { pattern: 'มิย', month: '06' },
  { pattern: 'กรกฎาคม', month: '07' },
  { pattern: 'ก.ค.', month: '07' },
  { pattern: 'กค', month: '07' },
  { pattern: 'สิงหาคม', month: '08' },
  { pattern: 'ส.ค.', month: '08' },
  { pattern: 'สค', month: '08' },
  { pattern: 'กันยายน', month: '09' },
  { pattern: 'ก.ย.', month: '09' },
  { pattern: 'กย', month: '09' },
  { pattern: 'ตุลาคม', month: '10' },
  { pattern: 'ต.ค.', month: '10' },
  { pattern: 'ตค', month: '10' },
  { pattern: 'พฤศจิกายน', month: '11' },
  { pattern: 'พ.ย.', month: '11' },
  { pattern: 'พย', month: '11' },
  { pattern: 'ธันวาคม', month: '12' },
  { pattern: 'ธ.ค.', month: '12' },
  { pattern: 'ธค', month: '12' },
];

export function inferPeriodFromLabel(
  label: string | undefined,
  fallback: string
): string {
  if (!label) return fallback;
  const text = label.trim();

  const isoMatch = text.match(/(2[05]\d{2})[-_/](0?[1-9]|1[0-2])\b/);
  if (isoMatch) {
    let year = Number(isoMatch[1]);
    if (year >= 2500) year -= 543;
    return `${year}-${isoMatch[2].padStart(2, '0')}`;
  }

  const dmyMatch = text.match(/\b(0?[1-9]|1[0-2])[-_/](2[05]\d{2})\b/);
  if (dmyMatch) {
    let year = Number(dmyMatch[2]);
    if (year >= 2500) year -= 543;
    return `${year}-${dmyMatch[1].padStart(2, '0')}`;
  }

  for (const item of THAI_MONTH_MAP) {
    if (text.includes(item.pattern)) {
      const yr4 = text.match(/\b(25\d{2}|20\d{2})\b/);
      if (yr4) {
        let year = Number(yr4[1]);
        if (year >= 2500) year -= 543;
        return `${year}-${item.month}`;
      }
      const yr2 = text.match(/\b([6-9]\d)\b/);
      if (yr2) {
        const year = 2500 + Number(yr2[1]) - 543;
        return `${year}-${item.month}`;
      }
      const fallbackYear =
        fallback.split('-')[0] || String(new Date().getFullYear());
      return `${fallbackYear}-${item.month}`;
    }
  }

  return fallback;
}

function parseElecType(raw: string | undefined): ElecBillingType {
  if (!raw) return ElecBillingType.PER_UNIT;
  const trimmed = raw.trim();
  if (trimmed === ElecBillingType.FLAT_RATE || trimmed.includes('เหมา')) {
    return ElecBillingType.FLAT_RATE;
  }
  return ElecBillingType.PER_UNIT;
}

function parseWaterType(raw: string | undefined): WaterBillingType {
  if (!raw) return WaterBillingType.PER_UNIT;
  const trimmed = raw.trim();
  if (trimmed === WaterBillingType.FLAT_RATE || trimmed.includes('เหมา')) {
    return WaterBillingType.FLAT_RATE;
  }
  if (trimmed === WaterBillingType.MINIMUM || trimmed.includes('ขั้นต่ำ')) {
    return WaterBillingType.MINIMUM;
  }
  return WaterBillingType.PER_UNIT;
}

function parsePaymentStatus(raw: string | undefined): PaymentStatus {
  if (!raw) return PaymentStatus.UNPAID;
  const trimmed = raw.trim();
  if (
    trimmed === PaymentStatus.PAID ||
    trimmed.includes('ชำระแล้ว') ||
    trimmed.includes('จ่ายแล้ว')
  ) {
    return PaymentStatus.PAID;
  }
  if (trimmed === PaymentStatus.OVERDUE || trimmed.includes('ค้าง')) {
    return PaymentStatus.OVERDUE;
  }
  return PaymentStatus.UNPAID;
}

function findHeaderRowIndex(values: string[][]): number {
  const maxScan = Math.min(values.length, 10);
  const headerKeywords = [
    'เลขห้อง',
    'ห้อง',
    'room',
    'ชื่อผู้เช่า',
    'ผู้เช่า',
    'tenant',
    'ค่าเช่า',
    'มิเตอร์ไฟ',
    'มิเตอร์น้ำ',
    'ค่าไฟ',
    'ค่าน้ำ',
    'สถานะ',
  ];

  let bestIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < maxScan; i++) {
    const row = values[i];
    if (!row) continue;
    const cells = row.map((c) => String(c || '').trim().toLowerCase());
    let score = 0;
    for (const cell of cells) {
      if (!cell) continue;
      if (headerKeywords.some((kw) => cell.includes(kw))) {
        score++;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestScore >= 2 ? bestIdx : 0;
}

export interface CsvImportResult {
  rooms: RoomBill[];
  createdProperties: Property[];
  importedPeriods: string[];
}

export function csvRowsToSyncResult(
  values: string[][],
  fallbackProperty: Property,
  allProperties: Property[],
  fallbackPeriod: string
): CsvImportResult {
  if (!values || values.length < 2) {
    return { rooms: [], createdProperties: [], importedPeriods: [] };
  }

  const headerIdx = findHeaderRowIndex(values);
  if (headerIdx >= values.length - 1) {
    return { rooms: [], createdProperties: [], importedPeriods: [] };
  }

  let effectiveFallbackPeriod = fallbackPeriod;
  for (let i = 0; i < headerIdx; i++) {
    const rowText = (values[i] || []).join(' ');
    const detected = inferPeriodFromLabel(rowText, '');
    if (detected) {
      effectiveFallbackPeriod = detected;
      break;
    }
  }

  const header = values[headerIdx].map((h) => String(h || '').trim());
  const headerLower = header.map((h) => h.toLowerCase());

  const findExactOrPartial = (patterns: string[]): number => {
    for (const pattern of patterns) {
      const p = pattern.toLowerCase();
      const exact = headerLower.findIndex((h) => h === p);
      if (exact >= 0) return exact;
    }
    for (const pattern of patterns) {
      const p = pattern.toLowerCase();
      const partial = headerLower.findIndex((h) => h.includes(p));
      if (partial >= 0) return partial;
    }
    return -1;
  };

  const isStandardTable =
    header.some((h) => h.includes('เลขที่ใบเสร็จ')) ||
    header.some((h) => h.includes('มิเตอร์ไฟยกมา'));

  const col = (patterns: string[], fallbackIdx: number): number => {
    const found = findExactOrPartial(patterns);
    if (found >= 0) return found;
    return isStandardTable ? fallbackIdx : -1;
  };

  const idxProp = col(['หอพัก', 'ชื่อหอ', 'อาคาร'], 0);
  const idxPeriod = col(['งวดเดือน', 'งวด', 'เดือน', 'period'], 1);
  const idxRoom = col(['เลขห้อง', 'ห้องพัก', 'ห้อง', 'room'], 2);
  const idxTenant = col(['ชื่อผู้เช่า', 'ผู้เช่า', 'ชื่อ-สกุล', 'ชื่อ', 'tenant'], 3);
  const idxRent = col(['ค่าเช่าห้อง', 'ค่าเช่า', 'ค่าห้อง', 'rent'], 4);
  const idxElecPrev = col(['มิเตอร์ไฟยกมา', 'มิเตอร์ไฟเดิม', 'ไฟเดิม', 'ไฟยกมา'], 5);
  const idxElecCurr = col(['มิเตอร์ไฟปัจจุบัน', 'มิเตอร์ไฟใหม่', 'ไฟใหม่', 'ไฟปัจจุบัน'], 6);
  const idxElecRate = col(['อัตราค่าไฟ', 'ค่าไฟ/หน่วย', 'เรทไฟ'], 8);
  const idxElecTotal = col(['รวมค่าไฟ', 'ค่ากระแสไฟฟ้า', 'ค่าไฟฟ้า', 'ค่าไฟ'], 9);
  const idxWaterPrev = col(['มิเตอร์น้ำยกมา', 'มิเตอร์น้ำเดิม', 'น้ำเดิม', 'น้ำยกมา'], 10);
  const idxWaterCurr = col(['มิเตอร์น้ำปัจจุบัน', 'มิเตอร์น้ำใหม่', 'น้ำใหม่', 'น้ำปัจจุบัน'], 11);
  const idxWaterRate = col(['อัตราค่าน้ำ', 'ค่าน้ำ/หน่วย', 'เรทน้ำ'], 13);
  const idxWaterType = col(['ประเภทค่าน้ำ'], 14);
  const idxWaterTotal = col(['รวมค่าน้ำ', 'ค่าน้ำประปา', 'ค่าน้ำ'], 15);
  const idxOther = col(['ค่าใช้จ่ายอื่น', 'ค่าขยะ', 'ค่าส่วนกลาง', 'ค่าเน็ต', 'อื่น'], 16);
  const idxOtherNote = col(['หมายเหตุ', 'รายละเอียด'], 17);
  const idxStatus = col(['สถานะชำระเงิน', 'สถานะการชำระ', 'สถานะ', 'status'], 19);
  const idxReceipt = col(['เลขที่ใบเสร็จ', 'ใบเสร็จ'], 20);
  const idxElecType = col(['ประเภทค่าไฟ'], 21);

  if (idxRoom < 0 && idxTenant < 0 && idxRent < 0) {
    return { rooms: [], createdProperties: [], importedPeriods: [] };
  }

  const toNum = (v: unknown, def = 0) => {
    const cleaned = String(v ?? '')
      .replace(/[฿,\sบาท]/g, '')
      .trim();
    if (!cleaned || cleaned === '-') return def;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : def;
  };

  const rooms: RoomBill[] = [];
  const createdProperties: Property[] = [];
  const workingProperties: Property[] = [...allProperties];
  const findPropByName = (name: string) => {
    const normalized = name.trim().toLowerCase();
    return workingProperties.find(
      (p) => p.name.trim().toLowerCase() === normalized || p.id.toLowerCase() === normalized
    );
  };

  const dataRows = values.slice(headerIdx + 1);

  dataRows.forEach((row, i) => {
    if (!row || !row.some((cell) => String(cell || '').trim() !== '')) return;

    const rawRoom = idxRoom >= 0 ? String(row[idxRoom] || '').trim() : '';
    const rawTenant = idxTenant >= 0 ? String(row[idxTenant] || '').trim() : '';

    const roomLower = rawRoom.toLowerCase();
    const tenantLower = rawTenant.toLowerCase();
    if (
      roomLower.startsWith('รวม') ||
      roomLower === 'total' ||
      roomLower === 'สรุป' ||
      tenantLower.startsWith('รวมทั้งสิ้น') ||
      tenantLower.startsWith('ยอดรวม') ||
      (!rawRoom && !rawTenant)
    ) {
      return;
    }

    const propNameRaw = idxProp >= 0 ? String(row[idxProp] || '').trim() : '';
    let matchedProp = propNameRaw ? findPropByName(propNameRaw) : fallbackProperty;
    if (!matchedProp && propNameRaw) {
      const nextIndex = workingProperties.length + 1;
      const newProp: Property = {
        id: toSafeDocId(`prop-csv-${Date.now()}-${createdProperties.length + 1}`, 'prop'),
        name: propNameRaw,
        address: fallbackProperty.address || '-',
        phone: fallbackProperty.phone || '-',
        bankInfo:
          fallbackProperty.bankInfo || 'ติดต่อสำนักงานหอพักเพื่อชำระเงิน',
        receiverName: fallbackProperty.receiverName || 'ผู้จัดการหอพัก',
        defaultElecRate:
          idxElecRate >= 0
            ? Math.max(0, toNum(row[idxElecRate], fallbackProperty.defaultElecRate))
            : fallbackProperty.defaultElecRate,
        defaultElecType:
          idxElecType >= 0
            ? parseElecType(row[idxElecType])
            : fallbackProperty.defaultElecType || ElecBillingType.PER_UNIT,
        defaultWaterRate:
          idxWaterRate >= 0
            ? Math.max(0, toNum(row[idxWaterRate], fallbackProperty.defaultWaterRate))
            : fallbackProperty.defaultWaterRate,
        defaultWaterType:
          idxWaterType >= 0
            ? parseWaterType(row[idxWaterType])
            : fallbackProperty.defaultWaterType,
        defaultWaterMinFee: fallbackProperty.defaultWaterMinFee || 100,
        receiptPrefix: `SK${nextIndex}`,
      };
      workingProperties.push(newProp);
      createdProperties.push(newProp);
      matchedProp = newProp;
    }
    if (!matchedProp) {
      matchedProp = fallbackProperty;
    }

    const rawPeriod = idxPeriod >= 0 ? String(row[idxPeriod] || '').trim() : '';
    const period = inferPeriodFromLabel(rawPeriod, effectiveFallbackPeriod);
    const roomNumber = rawRoom || `R-${i + 1}`;
    const receiptNumber =
      (idxReceipt >= 0 ? String(row[idxReceipt] || '').trim() : '') ||
      generateReceiptNumber(matchedProp.receiptPrefix, period, roomNumber);

    const elecPrev = idxElecPrev >= 0 ? Math.max(0, toNum(row[idxElecPrev], 0)) : 0;
    const elecCurr = idxElecCurr >= 0 ? Math.max(0, toNum(row[idxElecCurr], 0)) : 0;
    let elecType =
      idxElecType >= 0
        ? parseElecType(row[idxElecType])
        : matchedProp.defaultElecType || ElecBillingType.PER_UNIT;
    let elecRate =
      idxElecRate >= 0
        ? Math.max(0, toNum(row[idxElecRate], matchedProp.defaultElecRate))
        : matchedProp.defaultElecRate;
    const elecTotalCell = idxElecTotal >= 0 ? toNum(row[idxElecTotal], -1) : -1;

    if (
      elecType === ElecBillingType.PER_UNIT &&
      elecPrev === 0 &&
      elecCurr === 0 &&
      elecTotalCell > 0
    ) {
      elecType = ElecBillingType.FLAT_RATE;
      elecRate = elecTotalCell;
    }

    const waterPrev = idxWaterPrev >= 0 ? Math.max(0, toNum(row[idxWaterPrev], 0)) : 0;
    const waterCurr = idxWaterCurr >= 0 ? Math.max(0, toNum(row[idxWaterCurr], 0)) : 0;
    let waterType =
      idxWaterType >= 0
        ? parseWaterType(row[idxWaterType])
        : matchedProp.defaultWaterType;
    let waterRate =
      idxWaterRate >= 0
        ? Math.max(0, toNum(row[idxWaterRate], matchedProp.defaultWaterRate))
        : matchedProp.defaultWaterRate;
    const waterTotalCell =
      idxWaterTotal >= 0 ? toNum(row[idxWaterTotal], -1) : -1;

    if (
      waterType !== WaterBillingType.FLAT_RATE &&
      waterPrev === 0 &&
      waterCurr === 0 &&
      waterTotalCell > 0
    ) {
      waterType = WaterBillingType.FLAT_RATE;
      waterRate = waterTotalCell;
    }

    rooms.push({
      id: toSafeDocId(
        `csv-${matchedProp.id}-${period}-${roomNumber}-${Date.now()}-${i}`,
        'csv'
      ),
      propertyId: toSafeDocId(matchedProp.id, 'prop'),
      period,
      roomNumber,
      tenantName: rawTenant || 'ไม่ระบุชื่อผู้เช่า',
      rent: idxRent >= 0 ? Math.max(0, toNum(row[idxRent], 0)) : 0,
      elecPrev,
      elecCurr,
      elecRate,
      elecType,
      waterPrev,
      waterCurr,
      waterRate,
      waterType,
      waterMinFee: matchedProp.defaultWaterMinFee,
      otherFees: idxOther >= 0 ? toNum(row[idxOther], 0) : 0,
      otherFeesNote:
        idxOtherNote >= 0
          ? String(row[idxOtherNote] || '').trim() || undefined
          : undefined,
      paymentStatus:
        idxStatus >= 0 ? parsePaymentStatus(row[idxStatus]) : PaymentStatus.UNPAID,
      receiptNumber,
    });
  });

  const importedPeriods = Array.from(new Set(rooms.map((r) => r.period))).sort();
  return { rooms, createdProperties, importedPeriods };
}

export function csvRowsToRooms(
  values: string[][],
  fallbackProperty: Property,
  allProperties: Property[],
  fallbackPeriod: string
): RoomBill[] {
  return csvRowsToSyncResult(values, fallbackProperty, allProperties, fallbackPeriod)
    .rooms;
}
