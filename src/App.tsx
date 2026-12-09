import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  FolderArchive,
  Home,
  KeyRound,
  Layers,
  LogOut,
  Menu,
  Moon,
  Plus,
  Receipt,
  Search,
  ShieldCheck,
  Sun,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import {
  BackupBundle,
  ComputedRoomBill,
  DepositRecord,
  PaymentStatus,
  Property,
  RoomBill,
} from './types/dorm';
import {
  INITIAL_DEPOSITS,
  INITIAL_PERIOD,
  INITIAL_PROPERTIES,
  INITIAL_ROOMS,
} from './data/initialData';
import {
  computeAllRoomBillsWithArrears,
  formatBaht,
  formatThaiPeriod,
  generateReceiptNumber,
  getNextPeriod,
  getPrevPeriod,
} from './utils/calculations';
import {
  createBackupBundle,
  CsvImportResult,
  downloadCsvExport,
  downloadJsonBackup,
} from './utils/backupExport';
import { BillingTable } from './components/BillingTable';
import { OverviewPanel } from './components/OverviewPanel';
import { ReceiptCenter } from './components/ReceiptCenter';
import { ReceiptModal } from './components/ReceiptModal';
import { BackupPanel } from './components/BackupPanel';
import { ArrearsPanel } from './components/ArrearsPanel';
import { DepositsPanel } from './components/DepositsPanel';
import { PropertyModal } from './components/PropertyModal';
import { RoomModal } from './components/RoomModal';
import { ConfirmModal } from './components/ConfirmModal';
import { HomeScreen } from './components/HomeScreen';
import { TenantPortal } from './components/TenantPortal';
import { AdminCredentialsModal } from './components/AdminCredentialsModal';
import {
  hasConfiguredPasscode,
  isRememberedUnlocked,
  lockManagement,
  readStoredLock,
  syncCloudPasscodeLock,
} from './utils/passcodeAuth';
import {
  broadcastSyncMessage,
  clearSyncParamFromUrl,
  decodeSyncToken,
  extractSyncFromInput,
  LEGACY_STORAGE_KEYS,
  parseCurrentUrlSyncState,
  STORAGE_KEYS,
  subscribeSyncEvents,
} from './utils/syncEngine';
import {
  cloudDeleteDeposit,
  cloudDeletePropertyWithChildren,
  cloudDeleteRoom,
  cloudImportCsvScope,
  cloudMergeBundle,
  cloudReplaceAll,
  cloudUpsertDeposit,
  cloudUpsertProperty,
  cloudUpsertRoom,
  cloudUpsertRooms,
  initializeOrSubscribeCloudLedger,
} from './utils/firestoreSync';
import { toSafeDocId } from './utils/idUtils';

type ActiveTab = 'billing' | 'arrears' | 'deposits' | 'overview' | 'receipts' | 'backup';
type ThemeMode = 'dark' | 'light';
type AppViewMode = 'home' | 'tenant' | 'manage';

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw =
      localStorage.getItem(key) ||
      (LEGACY_STORAGE_KEYS[key] ? localStorage.getItem(LEGACY_STORAGE_KEYS[key]) : null);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved =
        localStorage.getItem(STORAGE_KEYS.THEME) ||
        localStorage.getItem(LEGACY_STORAGE_KEYS[STORAGE_KEYS.THEME]);
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  // View & Pure Frontend Management Lock State
  const [viewMode, setViewMode] = useState<AppViewMode>(() => {
    const urlState = parseCurrentUrlSyncState();
    return urlState.viewMode === 'tenant' ? 'tenant' : 'home';
  });
  const [needsSetup, setNeedsSetup] = useState(() => !hasConfiguredPasscode());
  const [isCheckingPasscode, setIsCheckingPasscode] = useState(
    () => !hasConfiguredPasscode()
  );
  const [isUnlocked, setIsUnlocked] = useState(() => isRememberedUnlocked());
  const [adminCredentialsModalOpen, setAdminCredentialsModalOpen] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [properties, setProperties] = useState<Property[]>(() =>
    loadFromStorage(STORAGE_KEYS.PROPERTIES, INITIAL_PROPERTIES)
  );
  const [rooms, setRooms] = useState<RoomBill[]>(() =>
    loadFromStorage(STORAGE_KEYS.ROOMS, INITIAL_ROOMS)
  );
  const [deposits, setDeposits] = useState<DepositRecord[]>(() =>
    loadFromStorage(STORAGE_KEYS.DEPOSITS, INITIAL_DEPOSITS)
  );
  const [period, setPeriod] = useState<string>(() =>
    loadFromStorage(STORAGE_KEYS.PERIOD, INITIAL_PERIOD)
  );

  const [activeTab, setActiveTab] = useState<ActiveTab>('billing');
  const [activePropertyId, setActivePropertyId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PaymentStatus>('ALL');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const isMountedRef = useRef(false);
  const isPeriodMountedRef = useRef(false);
  const skipNextBroadcastRef = useRef(false);
  const initialCloudPeriodSyncedRef = useRef(false);
  const hasUserChangedPeriodRef = useRef(false);
  const initialSnapshotRef = useRef({
    properties,
    rooms,
    deposits,
    period,
  });
  const pendingRoomDraftsRef = useRef<Map<string, RoomBill>>(new Map());
  const pendingRoomTimersRef = useRef<Map<string, number>>(new Map());

  // Modals
  const [propertyModalOpen, setPropertyModalOpen] = useState(false);
  const [editingProperty, setEditingProperty] = useState<Property | null>(null);
  const [deleteTargetProperty, setDeleteTargetProperty] = useState<Property | null>(null);
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<RoomBill | null>(null);
  const [receiptRoomId, setReceiptRoomId] = useState<string | null>(null);
  const [deleteTargetRoom, setDeleteTargetRoom] = useState<RoomBill | null>(null);
  const [carryOverConfirmOpen, setCarryOverConfirmOpen] = useState(false);

  // Sync theme with <html> class and localStorage
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  // Persist domain data locally and notify all other open tabs
  useEffect(() => {
    if (!isMountedRef.current) {
      isMountedRef.current = true;
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEYS.PROPERTIES, JSON.stringify(properties));
      localStorage.setItem(STORAGE_KEYS.ROOMS, JSON.stringify(rooms));
      localStorage.setItem(STORAGE_KEYS.DEPOSITS, JSON.stringify(deposits));
    } catch {
      // ignore storage quota errors
    }
    if (skipNextBroadcastRef.current) {
      skipNextBroadcastRef.current = false;
      return;
    }
    broadcastSyncMessage('DATA_UPDATED');
  }, [properties, rooms, deposits]);

  // Persist viewed period locally only (stepping months does not sync across tabs/devices)
  useEffect(() => {
    if (!isPeriodMountedRef.current) {
      isPeriodMountedRef.current = true;
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEYS.PERIOD, JSON.stringify(period));
    } catch {
      // ignore storage quota errors
    }
  }, [period]);

  // Keep activePropertyId valid whenever properties sync/change
  useEffect(() => {
    if (
      activePropertyId !== 'ALL' &&
      !properties.some((p) => p.id === activePropertyId)
    ) {
      setActivePropertyId('ALL');
    }
  }, [properties, activePropertyId]);

  // Subscribe to real-time updates from other tabs/windows (BroadcastChannel + storage)
  useEffect(() => {
    const reloadDomainFromStorage = () => {
      skipNextBroadcastRef.current = true;
      const nextProps = loadFromStorage(STORAGE_KEYS.PROPERTIES, INITIAL_PROPERTIES);
      const nextRooms = loadFromStorage(STORAGE_KEYS.ROOMS, INITIAL_ROOMS);
      const nextDeposits = loadFromStorage(STORAGE_KEYS.DEPOSITS, INITIAL_DEPOSITS);

      setProperties(nextProps);
      setRooms(nextRooms);
      setDeposits(nextDeposits);
      setSyncNotice({
        type: 'success',
        text: `ซิงค์ข้อมูลล่าสุดอัตโนมัติแล้ว (${nextProps.length} หอพัก · ${nextRooms.length} รายการบิล)`,
      });
    };

    const reloadAuthFromStorage = () => {
      setNeedsSetup(!hasConfiguredPasscode());
      setIsUnlocked(isRememberedUnlocked());
    };

    return subscribeSyncEvents(reloadDomainFromStorage, reloadAuthFromStorage);
  }, []);

  // Subscribe to real-time cross-device updates from Firestore
  useEffect(() => {
    const timers = pendingRoomTimersRef.current;
    const drafts = pendingRoomDraftsRef.current;
    const unsub = initializeOrSubscribeCloudLedger({
      localSnapshot: initialSnapshotRef.current,
      initialLocalPasscodeLock: readStoredLock(),
      onCloudProperties: (nextProps) => {
        skipNextBroadcastRef.current = true;
        setProperties(nextProps);
      },
      onCloudRooms: (nextRooms) => {
        skipNextBroadcastRef.current = true;
        if (drafts.size === 0) {
          setRooms(nextRooms);
          return;
        }
        const merged = nextRooms.map((r) => drafts.get(r.id) ?? r);
        const existingIds = new Set(nextRooms.map((r) => r.id));
        drafts.forEach((draft, id) => {
          if (!existingIds.has(id)) {
            merged.push(draft);
          }
        });
        setRooms(merged);
      },
      onCloudDeposits: (nextDeposits) => {
        skipNextBroadcastRef.current = true;
        setDeposits(nextDeposits);
      },
      onCloudPeriod: (nextPeriod) => {
        if (
          !initialCloudPeriodSyncedRef.current &&
          !hasUserChangedPeriodRef.current
        ) {
          initialCloudPeriodSyncedRef.current = true;
          setPeriod(nextPeriod);
        }
      },
      onCloudPasscodeLock: (cloudLock) => {
        if (cloudLock) {
          syncCloudPasscodeLock(cloudLock);
          setNeedsSetup(false);
        } else {
          setNeedsSetup(!hasConfiguredPasscode());
        }
        setIsCheckingPasscode(false);
      },
      onRemoteUpdateToast: (message) => {
        setSyncNotice({ type: 'success', text: message });
      },
      onError: () => {
        setIsCheckingPasscode(false);
        setSyncNotice({
          type: 'error',
          text: 'ไม่สามารถเชื่อมต่อระบบซิงค์คลาวด์ได้ชั่วคราว ข้อมูลยังถูกบันทึกไว้ในเครื่องนี้',
        });
      },
    });
    return () => {
      unsub();
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
    };
  }, []);

  const syncCloudWrite = (task: Promise<void>) => {
    void task.catch(() => {
      setSyncNotice({
        type: 'error',
        text: 'ไม่สามารถซิงค์ข้อมูลขึ้นคลาวด์ได้ชั่วคราว กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต',
      });
    });
  };

  const handleUnlockSuccess = () => {
    setIsUnlocked(true);
    setNeedsSetup(false);
    setViewMode('manage');
  };

  const handleLockManage = () => {
    lockManagement();
    setIsUnlocked(false);
    setViewMode('home');
    setMobileMenuOpen(false);
  };

  // Compute all room bills including prior-month accumulated arrears
  const computedRooms: ComputedRoomBill[] = useMemo(
    () => computeAllRoomBillsWithArrears(rooms),
    [rooms]
  );

  // Count rooms with 2+ months unpaid across all periods
  const multiMonthArrearsCount = useMemo(() => {
    const counts = new Map<string, number>();
    computedRooms.forEach((r) => {
      if (r.paymentStatus === PaymentStatus.PAID) return;
      const key = `${r.propertyId}::${r.roomNumber.trim().toLowerCase()}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    let twoPlus = 0;
    counts.forEach((c) => {
      if (c >= 2) twoPlus += 1;
    });
    return twoPlus;
  }, [computedRooms]);

  // Filter rooms for active period, property, search, and payment status
  const visibleRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return computedRooms.filter((room) => {
      if (room.period !== period) return false;
      if (activePropertyId !== 'ALL' && room.propertyId !== activePropertyId) {
        return false;
      }
      if (statusFilter !== 'ALL' && room.paymentStatus !== statusFilter) {
        return false;
      }
      if (q) {
        const matchRoom = room.roomNumber.toLowerCase().includes(q);
        const matchTenant = room.tenantName.toLowerCase().includes(q);
        if (!matchRoom && !matchTenant) return false;
      }
      return true;
    });
  }, [computedRooms, period, activePropertyId, statusFilter, searchQuery]);

  // Summary metrics for current filtered view
  const summary = useMemo(() => {
    const totalRent = visibleRooms.reduce((s, r) => s + r.rent, 0);
    const totalElec = visibleRooms.reduce((s, r) => s + r.elecTotal, 0);
    const totalWater = visibleRooms.reduce((s, r) => s + r.waterTotal, 0);
    const totalOther = visibleRooms.reduce((s, r) => s + r.otherFees, 0);
    const grandTotal = visibleRooms.reduce((s, r) => s + r.grandTotal, 0);
    const priorArrearsTotal = visibleRooms.reduce(
      (s, r) => s + r.priorArrearsTotal,
      0
    );
    const paidTotal = visibleRooms
      .filter((r) => r.paymentStatus === PaymentStatus.PAID)
      .reduce((s, r) => s + r.grandTotal, 0);
    const unpaidTotal = grandTotal - paidTotal;
    return {
      totalRent,
      totalElec,
      totalWater,
      totalOther,
      grandTotal,
      priorArrearsTotal,
      paidTotal,
      unpaidTotal,
    };
  }, [visibleRooms]);

  const activeProperty = properties.find((p) => p.id === activePropertyId) || null;
  const receiptRoom =
    computedRooms.find((r) => r.id === receiptRoomId) || null;
  const receiptProperty = receiptRoom
    ? properties.find((p) => p.id === receiptRoom.propertyId) || null
    : null;

  const handleManagePeriodChange = (nextPeriod: string) => {
    hasUserChangedPeriodRef.current = true;
    setPeriod(nextPeriod);
  };

  const handleUpdateRoom = (roomId: string, patch: Partial<RoomBill>) => {
    const target =
      pendingRoomDraftsRef.current.get(roomId) ||
      rooms.find((r) => r.id === roomId);
    if (!target) return;
    const updated: RoomBill = { ...target, ...patch };
    setRooms((prev) =>
      prev.map((r) => (r.id === roomId ? updated : r))
    );

    const existingTimer = pendingRoomTimersRef.current.get(roomId);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      pendingRoomTimersRef.current.delete(roomId);
    }

    const isImmediateAction = 'paymentStatus' in patch || 'sortOrder' in patch;
    if (isImmediateAction) {
      pendingRoomDraftsRef.current.delete(roomId);
      syncCloudWrite(cloudUpsertRoom(updated));
      return;
    }

    pendingRoomDraftsRef.current.set(roomId, updated);
    const timer = window.setTimeout(() => {
      pendingRoomTimersRef.current.delete(roomId);
      const latest = pendingRoomDraftsRef.current.get(roomId);
      if (!latest) return;
      void cloudUpsertRoom(latest)
        .then(() => {
          if (pendingRoomDraftsRef.current.get(roomId) === latest) {
            pendingRoomDraftsRef.current.delete(roomId);
          }
        })
        .catch(() => {
          if (pendingRoomDraftsRef.current.get(roomId) === latest) {
            pendingRoomDraftsRef.current.delete(roomId);
          }
          setSyncNotice({
            type: 'error',
            text: 'ไม่สามารถซิงค์ข้อมูลขึ้นคลาวด์ได้ชั่วคราว กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต',
          });
        });
    }, 450);
    pendingRoomTimersRef.current.set(roomId, timer);
  };

  const clearPendingRoomDraft = (roomId: string) => {
    const existingTimer = pendingRoomTimersRef.current.get(roomId);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      pendingRoomTimersRef.current.delete(roomId);
    }
    pendingRoomDraftsRef.current.delete(roomId);
  };

  const handleBulkUpdateStatus = (roomIds: string[], status: PaymentStatus) => {
    roomIds.forEach(clearPendingRoomDraft);
    const idSet = new Set(roomIds);
    const today = new Date().toISOString().slice(0, 10);
    const updatedList: RoomBill[] = rooms
      .filter((r) => idSet.has(r.id))
      .map((r) => ({
        ...r,
        paymentStatus: status,
        paidAt: status === PaymentStatus.PAID ? r.paidAt || today : undefined,
      }));
    setRooms((prev) =>
      prev.map((r) =>
        idSet.has(r.id)
          ? {
              ...r,
              paymentStatus: status,
              paidAt: status === PaymentStatus.PAID ? r.paidAt || today : undefined,
            }
          : r
      )
    );
    syncCloudWrite(cloudUpsertRooms(updatedList));
  };

  const handleSettleRoomIds = (roomIds: string[]) => {
    roomIds.forEach(clearPendingRoomDraft);
    const idSet = new Set(roomIds);
    const today = new Date().toISOString().slice(0, 10);
    const updatedList: RoomBill[] = rooms
      .filter((r) => idSet.has(r.id))
      .map((r) => ({
        ...r,
        paymentStatus: PaymentStatus.PAID,
        paidAt: today,
        paymentMethod: r.paymentMethod || 'โอนเงิน',
      }));
    setRooms((prev) =>
      prev.map((r) =>
        idSet.has(r.id)
          ? {
              ...r,
              paymentStatus: PaymentStatus.PAID,
              paidAt: today,
              paymentMethod: r.paymentMethod || 'โอนเงิน',
            }
          : r
      )
    );
    syncCloudWrite(cloudUpsertRooms(updatedList));
  };

  const handleSaveRoom = (saved: RoomBill) => {
    const normalized: RoomBill = {
      ...saved,
      id: toSafeDocId(saved.id, 'room'),
      propertyId: toSafeDocId(saved.propertyId, 'prop'),
    };
    clearPendingRoomDraft(normalized.id);
    setRooms((prev) => {
      const exists = prev.some((r) => r.id === normalized.id);
      if (exists) {
        return prev.map((r) => (r.id === normalized.id ? normalized : r));
      }
      return [...prev, normalized];
    });
    syncCloudWrite(cloudUpsertRoom(normalized));
    setRoomModalOpen(false);
    setEditingRoom(null);
  };

  const handleDeleteRoomConfirm = () => {
    if (!deleteTargetRoom) return;
    const targetId = deleteTargetRoom.id;
    clearPendingRoomDraft(targetId);
    setRooms((prev) => prev.filter((r) => r.id !== targetId));
    syncCloudWrite(cloudDeleteRoom(targetId));
    setDeleteTargetRoom(null);
  };

  const handleSaveProperty = (saved: Property) => {
    const normalized: Property = {
      ...saved,
      id: toSafeDocId(saved.id, 'prop'),
    };
    setProperties((prev) => {
      const exists = prev.some((p) => p.id === normalized.id);
      if (exists) {
        return prev.map((p) => (p.id === normalized.id ? normalized : p));
      }
      return [...prev, normalized];
    });
    syncCloudWrite(cloudUpsertProperty(normalized));
    setActivePropertyId(normalized.id);
    setPropertyModalOpen(false);
    setEditingProperty(null);
  };

  const handleRequestDeleteProperty = (prop: Property) => {
    setPropertyModalOpen(false);
    setEditingProperty(null);
    setDeleteTargetProperty(prop);
  };

  const handleDeletePropertyConfirm = () => {
    if (!deleteTargetProperty) return;
    const targetId = deleteTargetProperty.id;
    const childRoomIds = rooms
      .filter((r) => r.propertyId === targetId)
      .map((r) => r.id);
    childRoomIds.forEach(clearPendingRoomDraft);
    const childDepositIds = deposits
      .filter((d) => d.propertyId === targetId)
      .map((d) => d.id);

    setProperties((prev) => prev.filter((p) => p.id !== targetId));
    setRooms((prev) => prev.filter((r) => r.propertyId !== targetId));
    setDeposits((prev) => prev.filter((d) => d.propertyId !== targetId));
    if (activePropertyId === targetId) {
      setActivePropertyId('ALL');
    }
    syncCloudWrite(
      cloudDeletePropertyWithChildren(targetId, childRoomIds, childDepositIds)
    );
    setDeleteTargetProperty(null);
  };

  const handleSaveDeposit = (record: DepositRecord) => {
    const normalized: DepositRecord = {
      ...record,
      id: toSafeDocId(record.id, 'dep'),
      propertyId: toSafeDocId(record.propertyId, 'prop'),
    };
    setDeposits((prev) => {
      const exists = prev.some((d) => d.id === normalized.id);
      if (exists) {
        return prev.map((d) => (d.id === normalized.id ? normalized : d));
      }
      return [normalized, ...prev];
    });
    syncCloudWrite(cloudUpsertDeposit(normalized));
  };

  const handleDeleteDeposit = (id: string) => {
    setDeposits((prev) => prev.filter((d) => d.id !== id));
    syncCloudWrite(cloudDeleteDeposit(id));
  };

  // Carry over current month's closing meters to next month's opening meters
  const handleCarryOverMeters = () => {
    const nextPeriod = getNextPeriod(period);
    const sourceRooms = rooms.filter(
      (r) =>
        r.period === period &&
        (activePropertyId === 'ALL' || r.propertyId === activePropertyId)
    );

    if (sourceRooms.length === 0) {
      setCarryOverConfirmOpen(false);
      return;
    }

    const propMap = new Map(properties.map((p) => [p.id, p]));
    const stamp = Date.now();
    const carriedRooms: RoomBill[] = sourceRooms.map((src, idx) => {
      const prop = propMap.get(src.propertyId);
      const existing = rooms.find(
        (r) =>
          r.period === nextPeriod &&
          r.propertyId === src.propertyId &&
          r.roomNumber === src.roomNumber
      );

      return {
        ...src,
        id:
          existing?.id ||
          toSafeDocId(
            `room-${src.propertyId}-${nextPeriod}-${src.roomNumber}-${stamp}-${idx}`,
            'room'
          ),
        period: nextPeriod,
        elecPrev: src.elecCurr,
        elecCurr: 0,
        waterPrev: src.waterCurr,
        waterCurr: 0,
        paymentStatus: PaymentStatus.UNPAID,
        paidAt: undefined,
        paymentMethod: undefined,
        receiptNumber: generateReceiptNumber(
          prop?.receiptPrefix || 'SKL',
          nextPeriod,
          src.roomNumber
        ),
        dueDate: `${nextPeriod}-05`,
      };
    });

    const carriedMap = new Map(carriedRooms.map((r) => [r.id, r]));
    setRooms((prev) => {
      const nextList = prev.map((r) => carriedMap.get(r.id) || r);
      const existingIds = new Set(prev.map((r) => r.id));
      carriedRooms.forEach((r) => {
        if (!existingIds.has(r.id)) {
          nextList.push(r);
        }
      });
      return nextList;
    });

    setPeriod(nextPeriod);
    syncCloudWrite(cloudUpsertRooms(carriedRooms, nextPeriod));
    setCarryOverConfirmOpen(false);
  };

  const applySyncedBundle = (
    bundle: BackupBundle,
    mode: 'replace' | 'merge',
    navigateToBilling = false
  ) => {
    if (mode === 'replace') {
      const latestFromRooms =
        bundle.rooms.length > 0
          ? [...bundle.rooms].map((r) => r.period).sort().pop()
          : undefined;
      const nextPeriod = bundle.period || latestFromRooms || period;

      setProperties(bundle.properties);
      setRooms(bundle.rooms);
      setDeposits(bundle.deposits);
      if (nextPeriod) {
        setPeriod(nextPeriod);
      }
      setActivePropertyId(
        bundle.properties.length === 1 ? bundle.properties[0].id : 'ALL'
      );

      syncCloudWrite(
        cloudReplaceAll({
          properties: bundle.properties,
          rooms: bundle.rooms,
          deposits: bundle.deposits,
          period: nextPeriod,
        })
      );
    } else {
      const propIdRemap = new Map<string, string>();
      const propById = new Map(properties.map((p) => [p.id, p]));
      const propByName = new Map(
        properties.map((p) => [p.name.trim().toLowerCase(), p.id])
      );
      const upsertedProps: Property[] = [];
      bundle.properties.forEach((p) => {
        const existingId = propById.has(p.id)
          ? p.id
          : propByName.get(p.name.trim().toLowerCase());
        if (existingId) {
          propIdRemap.set(p.id, existingId);
          const mergedProp = { ...p, id: existingId };
          propById.set(existingId, mergedProp);
          upsertedProps.push(mergedProp);
        } else {
          propIdRemap.set(p.id, p.id);
          propById.set(p.id, p);
          upsertedProps.push(p);
        }
      });
      const nextProps = Array.from(propById.values());

      const roomMap = new Map(rooms.map((r) => [r.id, r]));
      const roomKeyToId = new Map(
        rooms.map((r) => [
          `${r.propertyId}::${r.period}::${r.roomNumber.trim().toLowerCase()}`,
          r.id,
        ])
      );
      const upsertedRooms: RoomBill[] = [];
      bundle.rooms.forEach((r) => {
        const mappedPropId = propIdRemap.get(r.propertyId) || r.propertyId;
        const naturalKey = `${mappedPropId}::${r.period}::${r.roomNumber
          .trim()
          .toLowerCase()}`;
        const existingId = roomMap.has(r.id) ? r.id : roomKeyToId.get(naturalKey);
        const finalId = existingId || r.id;
        const mergedRoom = { ...r, id: finalId, propertyId: mappedPropId };
        roomMap.set(finalId, mergedRoom);
        roomKeyToId.set(naturalKey, finalId);
        upsertedRooms.push(mergedRoom);
      });
      const nextRooms = Array.from(roomMap.values());

      const depMap = new Map(deposits.map((d) => [d.id, d]));
      const upsertedDeposits: DepositRecord[] = [];
      bundle.deposits.forEach((d) => {
        const mappedPropId = propIdRemap.get(d.propertyId) || d.propertyId;
        const mergedDep = { ...d, propertyId: mappedPropId };
        depMap.set(d.id, mergedDep);
        upsertedDeposits.push(mergedDep);
      });
      const nextDeposits = Array.from(depMap.values());

      const shouldSwitchPeriod =
        Boolean(bundle.period) &&
        !nextRooms.some((r) => r.period === period) &&
        nextRooms.some((r) => r.period === bundle.period);
      const nextPeriod = shouldSwitchPeriod ? bundle.period : undefined;

      setProperties(nextProps);
      setRooms(nextRooms);
      setDeposits(nextDeposits);
      if (nextPeriod) {
        setPeriod(nextPeriod);
      }

      syncCloudWrite(
        cloudMergeBundle({
          properties: upsertedProps,
          rooms: upsertedRooms,
          deposits: upsertedDeposits,
          period: nextPeriod,
        })
      );
    }

    if (navigateToBilling) {
      setActiveTab('billing');
    }
  };

  const handleRestoreBackup = (
    bundle: BackupBundle,
    mode: 'replace' | 'merge'
  ) => {
    applySyncedBundle(bundle, mode, true);
    setSyncNotice({
      type: 'success',
      text: `ซิงค์ข้อมูลจากไฟล์สำรองเรียบร้อย (${bundle.properties.length} หอพัก · ${bundle.rooms.length} บิล)`,
    });
  };

  const handleImportCsvRooms = (
    result: CsvImportResult,
    replaceCurrentScope: boolean
  ) => {
    const { rooms: importedRooms, createdProperties, importedPeriods } = result;

    if (createdProperties.length > 0) {
      setProperties((prev) => {
        const map = new Map(prev.map((p) => [p.id, p]));
        createdProperties.forEach((p) => map.set(p.id, p));
        return Array.from(map.values());
      });
    }

    let upsertedRooms: RoomBill[] = [];
    let deleteRoomIds: string[] = [];

    if (replaceCurrentScope) {
      const importedPeriodSet = new Set(importedRooms.map((r) => r.period));
      const importedPropSet = new Set(importedRooms.map((r) => r.propertyId));
      deleteRoomIds = rooms
        .filter(
          (r) => importedPeriodSet.has(r.period) && importedPropSet.has(r.propertyId)
        )
        .map((r) => r.id);
      upsertedRooms = importedRooms;

      setRooms((prev) => {
        const kept = prev.filter(
          (r) => !(importedPeriodSet.has(r.period) && importedPropSet.has(r.propertyId))
        );
        return [...kept, ...importedRooms];
      });
    } else {
      const map = new Map(rooms.map((r) => [r.id, r]));
      const keyToId = new Map(
        rooms.map((r) => [
          `${r.propertyId}::${r.period}::${r.roomNumber.trim().toLowerCase()}`,
          r.id,
        ])
      );
      importedRooms.forEach((r) => {
        const naturalKey = `${r.propertyId}::${r.period}::${r.roomNumber
          .trim()
          .toLowerCase()}`;
        const existingId = keyToId.get(naturalKey);
        const resolved = existingId ? { ...r, id: existingId } : r;
        map.set(resolved.id, resolved);
        keyToId.set(naturalKey, resolved.id);
        upsertedRooms.push(resolved);
      });
      setRooms(Array.from(map.values()));
    }

    let nextPeriod: string | undefined;
    if (importedPeriods.length > 0 && !importedPeriods.includes(period)) {
      const latestPeriod = importedPeriods[importedPeriods.length - 1];
      if (latestPeriod) {
        nextPeriod = latestPeriod;
        setPeriod(latestPeriod);
      }
    }

    syncCloudWrite(
      cloudImportCsvScope({
        createdProperties,
        upsertedRooms,
        deleteRoomIds,
        nextPeriod,
      })
    );

    const importedPropIds = new Set(importedRooms.map((r) => r.propertyId));
    if (
      activePropertyId !== 'ALL' &&
      (importedPropIds.size > 1 || !importedPropIds.has(activePropertyId))
    ) {
      setActivePropertyId('ALL');
    }

    setSyncNotice({
      type: 'success',
      text: `นำเข้าและซิงค์ข้อมูล CSV สำเร็จ (${importedRooms.length} ห้อง${
        createdProperties.length > 0
          ? ` · สร้าง ${createdProperties.length} หอพักใหม่`
          : ''
      })`,
    });
    setActiveTab('billing');
  };

  const handleImportSyncInput = async (
    rawInput: string
  ): Promise<{ ok: boolean; summary?: string; error?: string }> => {
    const extracted = extractSyncFromInput(rawInput);
    if (!extracted) {
      return {
        ok: false,
        error: 'ไม่พบรหัสหรือลิงก์ซิงค์ที่ถูกต้อง กรุณาตรวจสอบข้อความที่วาง',
      };
    }

    try {
      const bundle = await decodeSyncToken(extracted.token);
      applySyncedBundle(bundle, 'replace', viewMode === 'manage');
      const summary = `ซิงค์ข้อมูลล่าสุดสำเร็จ (${bundle.properties.length} หอพัก · ${bundle.rooms.length} บิล · ${bundle.deposits.length} มัดจำ)`;
      setSyncNotice({ type: 'success', text: summary });
      if (extracted.viewMode === 'tenant') {
        setViewMode('tenant');
      }
      return { ok: true, summary };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error ? err.message : 'ไม่สามารถถอดรหัสข้อมูลซิงค์ได้',
      };
    }
  };

  // Auto-apply #sync= payload from URL on initial mount or hash navigation
  useEffect(() => {
    const processUrlSync = async () => {
      const urlState = parseCurrentUrlSyncState();
      if (urlState.viewMode === 'tenant') {
        setViewMode('tenant');
      }
      if (!urlState.token) return;

      try {
        const bundle = await decodeSyncToken(urlState.token);
        applySyncedBundle(bundle, 'replace', false);
        setSyncNotice({
          type: 'success',
          text: `ซิงค์ข้อมูลจากลิงก์เรียบร้อย (${bundle.properties.length} หอพัก · ${bundle.rooms.length} บิล)`,
        });
      } catch (err) {
        setSyncNotice({
          type: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'ไม่สามารถซิงค์ข้อมูลจากลิงก์นี้ได้',
        });
      } finally {
        clearSyncParamFromUrl(urlState.viewMode);
      }
    };

    void processUrlSync();
    const onHashChange = () => {
      void processUrlSync();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleExportCsv = () => {
    downloadCsvExport(visibleRooms, properties, `SKLedger-billing-${period}.csv`);
  };

  const handleQuickJsonExport = () => {
    downloadJsonBackup(createBackupBundle(properties, rooms, deposits, period));
  };

  const navItems: {
    id: ActiveTab;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }[] = [
    {
      id: 'billing',
      label: 'ตารางค่าห้องและมิเตอร์',
      icon: <Table2 className="h-4 w-4" />,
    },
    {
      id: 'arrears',
      label: 'ยอดค้างชำระหลายเดือน',
      icon: <AlertTriangle className="h-4 w-4" />,
      count: multiMonthArrearsCount > 0 ? multiMonthArrearsCount : undefined,
    },
    {
      id: 'deposits',
      label: 'ระบบบันทึกมัดจำ',
      icon: <ShieldCheck className="h-4 w-4" />,
    },
    {
      id: 'receipts',
      label: 'ระบบใบเสร็จ',
      icon: <Receipt className="h-4 w-4" />,
    },
    {
      id: 'overview',
      label: 'ภาพรวมทุกหอพัก',
      icon: <Layers className="h-4 w-4" />,
    },
    {
      id: 'backup',
      label: 'สำรองข้อมูล (Export / Import)',
      icon: <FolderArchive className="h-4 w-4" />,
    },
  ];

  const periodRoomCountByProp = useMemo(() => {
    const counts = new Map<string, number>();
    rooms
      .filter((r) => r.period === period)
      .forEach((r) => counts.set(r.propertyId, (counts.get(r.propertyId) || 0) + 1));
    return counts;
  }, [rooms, period]);

  if (viewMode === 'tenant') {
    return (
      <>
        <TenantPortal
          properties={properties}
          computedRooms={computedRooms}
          deposits={deposits}
          period={period}
          onChangePeriod={handleManagePeriodChange}
          theme={theme}
          onToggleTheme={toggleTheme}
          onBackHome={() => setViewMode('home')}
          onOpenManage={() => setViewMode(isUnlocked ? 'manage' : 'home')}
          onViewReceipt={(roomId) => setReceiptRoomId(roomId)}
          syncNotice={syncNotice}
          onDismissSyncNotice={() => setSyncNotice(null)}
          onImportSyncInput={handleImportSyncInput}
        />
        <ReceiptModal
          readOnly
          room={receiptRoom}
          property={receiptProperty}
          onClose={() => setReceiptRoomId(null)}
        />
      </>
    );
  }

  if (viewMode === 'home' || !isUnlocked) {
    return (
      <>
        <HomeScreen
          needsSetup={needsSetup}
          isCheckingPasscode={isCheckingPasscode}
          isUnlocked={isUnlocked}
          propertyCount={properties.length}
          roomCount={rooms.length}
          theme={theme}
          onToggleTheme={toggleTheme}
          onEnterTenant={() => setViewMode('tenant')}
          onEnterManage={() => {
            if (isUnlocked) setViewMode('manage');
          }}
          onUnlockSuccess={handleUnlockSuccess}
          onAlreadyConfigured={() => {
            setNeedsSetup(false);
            setIsCheckingPasscode(false);
          }}
          onLockManage={handleLockManage}
          onOpenChangePasscode={() => setAdminCredentialsModalOpen(true)}
          syncNotice={syncNotice}
          onDismissSyncNotice={() => setSyncNotice(null)}
          onImportSyncInput={handleImportSyncInput}
          onRestoreBackupFromHome={(bundle) => applySyncedBundle(bundle, 'replace', false)}
        />
        <AdminCredentialsModal
          open={adminCredentialsModalOpen}
          onSuccess={() => {
            setIsUnlocked(true);
            setNeedsSetup(false);
          }}
          onClose={() => setAdminCredentialsModalOpen(false)}
        />
      </>
    );
  }

  const SidebarContent = () => (
    <div className="flex h-full flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
          SKLedger
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
            title={theme === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'}
            aria-label={theme === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'}
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="ปิดเมนู"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Navigation */}
      <div className="px-3 py-4 space-y-1">
        <div className="px-2.5 pb-1.5 text-xs font-medium text-slate-400 dark:text-slate-500">
          เมนูหลัก
        </div>
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                {item.icon}
                <span className="truncate">{item.label}</span>
              </span>
              {item.count !== undefined && (
                <span className="font-mono-num text-[11px] font-semibold text-red-600 dark:text-red-400">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Property Switcher with Delete Option */}
      <div className="flex-1 overflow-y-auto px-3 py-3 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between px-2.5 pb-2">
          <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
            หอพักในความดูแล ({properties.length})
          </span>
          <button
            type="button"
            onClick={() => {
              setEditingProperty(null);
              setPropertyModalOpen(true);
            }}
            className="rounded p-1 text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/60"
            title="เพิ่มหอพักใหม่"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="space-y-1">
          <button
            type="button"
            onClick={() => {
              setActivePropertyId('ALL');
              setMobileMenuOpen(false);
            }}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs transition-colors ${
              activePropertyId === 'ALL'
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
            }`}
          >
            <span className="truncate">ทุกหอพักรวมกัน</span>
            <span className="font-mono-num text-[11px] opacity-80">
              {rooms.filter((r) => r.period === period).length}
            </span>
          </button>

          {properties.map((prop) => {
            const active = activePropertyId === prop.id;
            const count = periodRoomCountByProp.get(prop.id) || 0;
            return (
              <div
                key={prop.id}
                className={`group flex items-center gap-1 rounded-lg transition-colors ${
                  active
                    ? 'bg-teal-700 dark:bg-teal-600 text-white font-medium'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActivePropertyId(prop.id);
                    if (activeTab === 'overview') setActiveTab('billing');
                    setMobileMenuOpen(false);
                  }}
                  className="flex flex-1 min-w-0 items-center justify-between pl-3 pr-1 py-2 text-xs text-left"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Building2 className="h-3.5 w-3.5 shrink-0 opacity-80" />
                    <span className="truncate">{prop.name}</span>
                  </span>
                  <span className="font-mono-num text-[11px] opacity-80 ml-2">
                    {count}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTargetProperty(prop)}
                  className={`mr-1.5 rounded p-1 transition-opacity ${
                    active
                      ? 'text-white/80 hover:text-white hover:bg-white/15'
                      : 'text-slate-400 opacity-70 lg:opacity-0 lg:group-hover:opacity-100 hover:text-red-600 dark:hover:text-red-400'
                  }`}
                  title={`ลบหอพัก "${prop.name}"`}
                  aria-label={`ลบหอพัก ${prop.name}`}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Quick Backup + Admin Session Footer */}
      <div className="border-t border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
        <button
          type="button"
          onClick={handleQuickJsonExport}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-3 py-2 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-colors"
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          <span>สำรองข้อมูล (.JSON)</span>
        </button>

        <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
              <ShieldCheck className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
              <span>โหมดจัดการหอพัก</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setViewMode('home');
                setMobileMenuOpen(false);
              }}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 whitespace-nowrap"
              title="กลับหน้าแรก"
            >
              <Home className="h-3 w-3" />
              <span>หน้าแรก</span>
            </button>
          </div>
          <div className="flex items-center gap-1.5 pt-1 border-t border-slate-200/80 dark:border-slate-700/80">
            <button
              type="button"
              onClick={() => {
                setAdminCredentialsModalOpen(true);
                setMobileMenuOpen(false);
              }}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/60 whitespace-nowrap"
              title="เปลี่ยนรหัสผ่านระบบจัดการ"
            >
              <KeyRound className="h-3 w-3" />
              <span>เปลี่ยนรหัส</span>
            </button>
            <button
              type="button"
              onClick={handleLockManage}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 whitespace-nowrap"
              title="ล็อกระบบจัดการ"
            >
              <LogOut className="h-3 w-3" />
              <span>ล็อกระบบ</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  const handleTouchStartEdge = (e: React.TouchEvent<HTMLDivElement>) => {
    if (mobileMenuOpen) return;
    const touch = e.touches[0];
    if (!touch || touch.clientX > 44) {
      touchStartRef.current = null;
      return;
    }
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEndEdge = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = Math.abs(touch.clientY - start.y);
    if (dx >= 48 && dx > dy * 1.2) {
      setMobileMenuOpen(true);
    }
  };

  return (
    <div
      onTouchStart={handleTouchStartEdge}
      onTouchEnd={handleTouchEndEdge}
      className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
    >
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 no-print">
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile Swipeable Slide-Over Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden no-print">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-slate-900/50 dark:bg-black/75 backdrop-blur-[1px]"
              onClick={() => setMobileMenuOpen(false)}
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 36 }}
              drag="x"
              dragConstraints={{ left: -280, right: 0 }}
              dragElastic={0.05}
              onDragEnd={(_, info) => {
                if (info.offset.x < -70 || info.velocity.x < -300) {
                  setMobileMenuOpen(false);
                }
              }}
              className="relative z-10 w-[278px] max-w-[85vw] h-full shadow-2xl touch-pan-y"
            >
              <SidebarContent />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col overflow-x-hidden">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-2 sm:gap-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 sm:px-6 py-2.5 sm:py-3.5 no-print">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              aria-label="เปิดเมนูสไลด์ด้านข้าง"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                <span className="truncate">
                  {activeProperty ? activeProperty.name : 'ทุกหอพักรวมกัน'}
                </span>
                <span aria-hidden="true">/</span>
                <span className="whitespace-nowrap">{formatThaiPeriod(period)}</span>
              </div>
              <h1 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                {navItems.find((n) => n.id === activeTab)?.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {activeProperty && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditingProperty(activeProperty);
                    setPropertyModalOpen(true);
                  }}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  <Building2 className="h-3.5 w-3.5" />
                  <span>ตั้งค่าหอพัก</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTargetProperty(activeProperty)}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/50 whitespace-nowrap shrink-0"
                  title={`ลบหอพัก ${activeProperty.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>ลบหอพัก</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('backup')}
              className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              title="Export / Import ไฟล์สำรองข้อมูล"
            >
              <FolderArchive className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
              <span>Export / Import</span>
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="lg:hidden rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              aria-label={theme === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'}
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingRoom(null);
                setRoomModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-3 sm:px-4 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="sm:hidden">เพิ่มห้อง</span>
              <span className="hidden sm:inline">เพิ่มห้องเช่า</span>
            </button>
          </div>
        </header>

        {/* Mobile Horizontal Slide Switcher (Tabs & Dormitories) */}
        <div className="lg:hidden border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 no-print">
          {/* Slide Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-3 py-2 snap-x">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`snap-start inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-teal-700 dark:bg-teal-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.count !== undefined && (
                    <span
                      className={`font-mono-num text-[10px] font-bold ${
                        active ? 'text-amber-200' : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      ({item.count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Slide Dormitory Switcher */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-3 pb-2 snap-x">
            <button
              type="button"
              onClick={() => setActivePropertyId('ALL')}
              className={`snap-start inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                activePropertyId === 'ALL'
                  ? 'border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300'
              }`}
            >
              <span>ทุกหอพัก</span>
              <span className="font-mono-num opacity-80">
                {rooms.filter((r) => r.period === period).length}
              </span>
            </button>
            {properties.map((prop) => {
              const active = activePropertyId === prop.id;
              const count = periodRoomCountByProp.get(prop.id) || 0;
              return (
                <button
                  key={prop.id}
                  type="button"
                  onClick={() => {
                    setActivePropertyId(prop.id);
                    if (activeTab === 'overview') setActiveTab('billing');
                  }}
                  className={`snap-start inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Building2 className="h-3 w-3 shrink-0" />
                  <span className="max-w-[140px] truncate">{prop.name}</span>
                  <span className="font-mono-num opacity-80">{count}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setEditingProperty(null);
                setPropertyModalOpen(true);
              }}
              className="snap-start inline-flex items-center gap-1 rounded-md border border-dashed border-teal-400 dark:border-teal-700 px-2.5 py-1 text-[11px] font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3 w-3" />
              <span>เพิ่มหอ</span>
            </button>
          </div>
        </div>

        {/* Workspace Viewport */}
        <main className="flex-1 p-3 sm:p-6 space-y-5 sm:space-y-6">
          {syncNotice && (
            <div
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs no-print ${
                syncNotice.type === 'success'
                  ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                  : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300'
              }`}
            >
              <span>{syncNotice.text}</span>
              <button
                type="button"
                onClick={() => setSyncNotice(null)}
                className="rounded px-2 py-0.5 font-medium hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
              >
                ปิด
              </button>
            </div>
          )}

          {/* Period & Filter Toolbar (shown on Billing, Receipts, Overview) */}
          {(activeTab === 'billing' || activeTab === 'receipts' || activeTab === 'overview') && (
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 sm:px-4 py-3 no-print">
              {/* Period Stepper */}
              <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleManagePeriodChange(getPrevPeriod(period))}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    title="เดือนก่อนหน้า"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <div className="min-w-[120px] sm:min-w-[140px] text-center">
                    <div className="text-[11px] text-slate-400 dark:text-slate-500">
                      งวดบิลประจำเดือน
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {formatThaiPeriod(period)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleManagePeriodChange(getNextPeriod(period))}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    title="เดือนถัดไป"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setCarryOverConfirmOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  <CalendarClock className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                  <span>ยกยอดมิเตอร์ไปเดือนถัดไป</span>
                </button>
              </div>

              {/* Search & Status Filter (on Billing tab) */}
              {activeTab === 'billing' && (
                <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                  <div className="relative w-full sm:w-auto">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="ค้นหาเลขห้อง / ชื่อผู้เช่า"
                      className="w-full sm:w-56 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-3 py-2 sm:py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-teal-600 dark:focus:border-teal-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1 w-full sm:w-auto">
                    {(['ALL', PaymentStatus.UNPAID, PaymentStatus.PAID, PaymentStatus.OVERDUE] as const).map(
                      (status) => (
                        <button
                          key={status}
                          type="button"
                          onClick={() => setStatusFilter(status)}
                          className={`flex-1 sm:flex-none rounded-md px-2 sm:px-2.5 py-1.5 sm:py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            statusFilter === status
                              ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                          }`}
                        >
                          {status === 'ALL' ? 'ทั้งหมด' : status}
                        </button>
                      )
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>CSV</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('receipts')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-3 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/60 whitespace-nowrap shrink-0"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>พิมพ์ใบเสร็จชุด A4</span>
                  </button>

                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="hidden lg:inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                    title={theme === 'dark' ? 'โหมดสว่าง' : 'โหมดมืด'}
                  >
                    {theme === 'dark' ? (
                      <>
                        <Sun className="h-3.5 w-3.5" />
                        <span>Light</span>
                      </>
                    ) : (
                      <>
                        <Moon className="h-3.5 w-3.5" />
                        <span>Dark</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Billing View */}
          {activeTab === 'billing' && (
            <>
              {/* 4-column KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    ยอดรวมเดือนนี้ ({visibleRooms.length} ห้อง)
                  </div>
                  <div className="mt-1.5 font-mono-num text-xl font-bold text-slate-900 dark:text-slate-100">
                    ฿{formatBaht(summary.grandTotal)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    รวมค่าไฟ · รวมค่าน้ำ · อื่น ๆ
                  </div>
                  <div className="mt-1.5 font-mono-num text-sm font-semibold text-slate-800 dark:text-slate-200">
                    ไฟ ฿{formatBaht(summary.totalElec)} · น้ำ ฿
                    {formatBaht(summary.totalWater)} · อื่น ฿
                    {formatBaht(summary.totalOther)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    รับชำระแล้ว / รอชำระเดือนนี้
                  </div>
                  <div className="mt-1.5 font-mono-num text-sm font-semibold">
                    <span className="text-emerald-700 dark:text-emerald-400">
                      ฿{formatBaht(summary.paidTotal)}
                    </span>
                    <span className="text-slate-400 dark:text-slate-600 mx-1.5">/</span>
                    <span className="text-amber-700 dark:text-amber-400">
                      ฿{formatBaht(summary.unpaidTotal)}
                    </span>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>ค้างสะสมจากเดือนก่อน</span>
                    {summary.priorArrearsTotal > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('arrears')}
                        className="text-teal-700 dark:text-teal-400 hover:underline font-medium"
                      >
                        รวมยอดค้าง
                      </button>
                    )}
                  </div>
                  <div className="mt-1.5 font-mono-num text-xl font-bold text-red-600 dark:text-red-400">
                    ฿{formatBaht(summary.priorArrearsTotal)}
                  </div>
                </div>
              </div>

              <BillingTable
                rooms={visibleRooms}
                properties={properties}
                showPropertyCol={activePropertyId === 'ALL'}
                onUpdateRoom={handleUpdateRoom}
                onBulkUpdateStatus={handleBulkUpdateStatus}
                onEditRoomModal={(room) => {
                  setEditingRoom(room);
                  setRoomModalOpen(true);
                }}
                onDeleteRoom={(room) => setDeleteTargetRoom(room)}
                onOpenReceipt={(room) => setReceiptRoomId(room.id)}
                onOpenArrearsView={() => setActiveTab('arrears')}
              />
            </>
          )}

          {/* Multi-Month Arrears Consolidation View */}
          {activeTab === 'arrears' && (
            <ArrearsPanel
              rooms={computedRooms}
              properties={properties}
              activePropertyId={activePropertyId}
              onSettleRoomIds={handleSettleRoomIds}
            />
          )}

          {/* Security Deposits View */}
          {activeTab === 'deposits' && (
            <DepositsPanel
              deposits={deposits}
              properties={properties}
              rooms={computedRooms}
              activePropertyId={activePropertyId}
              onSaveDeposit={handleSaveDeposit}
              onDeleteDeposit={handleDeleteDeposit}
            />
          )}

          {/* Overview View */}
          {activeTab === 'overview' && (
            <OverviewPanel
              properties={properties}
              rooms={computedRooms}
              period={period}
              onSelectProperty={(propId) => {
                setActivePropertyId(propId);
                setActiveTab('billing');
              }}
              onEditProperty={(prop) => {
                setEditingProperty(prop);
                setPropertyModalOpen(true);
              }}
              onDeleteProperty={(prop) => setDeleteTargetProperty(prop)}
              onAddProperty={() => {
                setEditingProperty(null);
                setPropertyModalOpen(true);
              }}
            />
          )}

          {/* Batch Receipt Center */}
          {activeTab === 'receipts' && (
            <ReceiptCenter
              rooms={visibleRooms}
              properties={properties}
              period={period}
            />
          )}

          {/* Local Backup Export / Import & Sync Panel */}
          {activeTab === 'backup' && (
            <BackupPanel
              properties={properties}
              rooms={rooms}
              deposits={deposits}
              period={period}
              activePropertyId={activePropertyId}
              onRestoreBackup={handleRestoreBackup}
              onImportCsvRooms={handleImportCsvRooms}
              onImportSyncInput={handleImportSyncInput}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      <PropertyModal
        open={propertyModalOpen}
        editingProperty={editingProperty}
        onSave={handleSaveProperty}
        onDelete={handleRequestDeleteProperty}
        onClose={() => {
          setPropertyModalOpen(false);
          setEditingProperty(null);
        }}
      />

      <RoomModal
        open={roomModalOpen}
        editingRoom={editingRoom}
        properties={properties}
        defaultPropertyId={
          activePropertyId === 'ALL'
            ? properties[0]?.id || ''
            : activePropertyId
        }
        period={period}
        onSave={handleSaveRoom}
        onClose={() => {
          setRoomModalOpen(false);
          setEditingRoom(null);
        }}
      />

      <ReceiptModal
        room={receiptRoom}
        property={receiptProperty}
        onClose={() => setReceiptRoomId(null)}
        onTogglePaid={handleUpdateRoom}
      />

      <ConfirmModal
        open={Boolean(deleteTargetRoom)}
        tone="danger"
        title="ยืนยันการลบข้อมูลห้องเช่า"
        description={
          deleteTargetRoom
            ? `คุณต้องการลบข้อมูลห้อง ${deleteTargetRoom.roomNumber} (${deleteTargetRoom.tenantName}) ประจำเดือน ${formatThaiPeriod(deleteTargetRoom.period)} ใช่หรือไม่`
            : ''
        }
        confirmLabel="ลบข้อมูลห้อง"
        onCancel={() => setDeleteTargetRoom(null)}
        onConfirm={handleDeleteRoomConfirm}
      />

      <ConfirmModal
        open={Boolean(deleteTargetProperty)}
        tone="danger"
        title="ยืนยันการลบหอพักออกจากระบบ"
        description={
          deleteTargetProperty
            ? `คุณต้องการลบหอพัก "${deleteTargetProperty.name}" ออกจากระบบใช่หรือไม่ ข้อมูลบิลและมัดจำทั้งหมดของหอพักนี้จะถูกลบไปด้วย`
            : ''
        }
        details={
          deleteTargetProperty
            ? [
                `หอพักที่จะลบ: ${deleteTargetProperty.name}`,
                `รายการบิลที่จะถูกลบ: ${
                  rooms.filter((r) => r.propertyId === deleteTargetProperty.id)
                    .length
                } รายการ`,
                `รายการมัดจำที่จะถูกลบ: ${
                  deposits.filter((d) => d.propertyId === deleteTargetProperty.id)
                    .length
                } รายการ`,
              ]
            : []
        }
        confirmLabel="ยืนยันลบหอพัก"
        onCancel={() => setDeleteTargetProperty(null)}
        onConfirm={handleDeletePropertyConfirm}
      />

      <ConfirmModal
        open={carryOverConfirmOpen}
        title="ยกยอดมิเตอร์น้ำ-ไฟไปเดือนถัดไป"
        description={`ระบบจะนำเลข "มิเตอร์ไฟปัจจุบัน" และ "มิเตอร์น้ำปัจจุบัน" ของงวด ${formatThaiPeriod(
          period
        )} ไปตั้งเป็น "มิเตอร์ยกมา" ในงวด ${formatThaiPeriod(
          getNextPeriod(period)
        )} และตั้งค่ามิเตอร์ปัจจุบันเป็นช่องว่าง`}
        details={[
          activeProperty
            ? `หอพักเป้าหมาย: ${activeProperty.name}`
            : `หอพักเป้าหมาย: ทุกหอพักรวมกัน`,
          `จำนวนห้องที่จะยกยอด: ${
            rooms.filter(
              (r) =>
                r.period === period &&
                (activePropertyId === 'ALL' || r.propertyId === activePropertyId)
            ).length
          } ห้อง`,
        ]}
        confirmLabel="ยืนยันยกยอดมิเตอร์"
        onCancel={() => setCarryOverConfirmOpen(false)}
        onConfirm={handleCarryOverMeters}
      />

      <AdminCredentialsModal
        open={adminCredentialsModalOpen}
        onSuccess={() => setIsUnlocked(true)}
        onClose={() => setAdminCredentialsModalOpen(false)}
      />
    </div>
  );
}
