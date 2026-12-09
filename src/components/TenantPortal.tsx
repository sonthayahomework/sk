import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  Link2,
  Lock,
  Moon,
  Phone,
  Receipt,
  Search,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import {
  ComputedRoomBill,
  DepositRecord,
  DepositStatus,
  ElecBillingType,
  PaymentStatus,
  Property,
  WaterBillingType,
} from '../types/dorm';
import {
  formatBaht,
  formatNumber,
  formatThaiPeriod,
  getNextPeriod,
  getPrevPeriod,
} from '../utils/calculations';

interface TenantPortalProps {
  properties: Property[];
  computedRooms: ComputedRoomBill[];
  deposits: DepositRecord[];
  period: string;
  onChangePeriod: (nextPeriod: string) => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onBackHome: () => void;
  onOpenManage: () => void;
  onViewReceipt: (roomId: string) => void;
  syncNotice?: { type: 'success' | 'error'; text: string } | null;
  onDismissSyncNotice?: () => void;
  onImportSyncInput?: (
    rawInput: string
  ) => Promise<{ ok: boolean; summary?: string; error?: string }>;
}

export const TenantPortal: React.FC<TenantPortalProps> = ({
  properties,
  computedRooms,
  deposits,
  period,
  onChangePeriod,
  theme,
  onToggleTheme,
  onBackHome,
  onOpenManage,
  onViewReceipt,
  syncNotice,
  onDismissSyncNotice,
  onImportSyncInput,
}) => {
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncInput, setSyncInput] = useState('');
  const [syncLoading, setSyncLoading] = useState(false);
  const [localSyncError, setLocalSyncError] = useState<string | null>(null);

  useEffect(() => {
    if (
      selectedPropertyId !== 'ALL' &&
      !properties.some((p) => p.id === selectedPropertyId)
    ) {
      setSelectedPropertyId('ALL');
    }
  }, [properties, selectedPropertyId]);

  const propertyMap = useMemo(() => {
    const map = new Map<string, Property>();
    properties.forEach((p) => map.set(p.id, p));
    return map;
  }, [properties]);

  const activeProperty =
    selectedPropertyId === 'ALL'
      ? null
      : propertyMap.get(selectedPropertyId) || null;

  const heldDepositByRoom = useMemo(() => {
    const map = new Map<string, DepositRecord>();
    deposits.forEach((d) => {
      if (d.status !== DepositStatus.HELD) return;
      const key = `${d.propertyId}::${d.roomNumber.trim().toLowerCase()}`;
      map.set(key, d);
    });
    return map;
  }, [deposits]);

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return computedRooms
      .filter((r) => {
        if (r.period !== period) return false;
        if (selectedPropertyId !== 'ALL' && r.propertyId !== selectedPropertyId) {
          return false;
        }
        if (q) {
          const propName = propertyMap.get(r.propertyId)?.name.toLowerCase() || '';
          const matchRoom = r.roomNumber.toLowerCase().includes(q);
          const matchTenant = r.tenantName.toLowerCase().includes(q);
          const matchProp = propName.includes(q);
          if (!matchRoom && !matchTenant && !matchProp) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const floorRank = (room: string) => {
          if (room.includes('ชั้นล่าง')) return 0;
          if (room.includes('ชั้นบน')) return 1;
          return 2;
        };
        const rankDiff = floorRank(a.roomNumber) - floorRank(b.roomNumber);
        if (rankDiff !== 0) return rankDiff;
        return a.roomNumber.localeCompare(b.roomNumber, 'th', { numeric: true });
      });
  }, [computedRooms, period, selectedPropertyId, searchQuery, propertyMap]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 no-print">
        <div className="mx-auto max-w-6xl flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>หน้าแรก</span>
            </button>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                SKLedger · ตรวจสอบค่าเช่าสำหรับผู้เช่า
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                งวดประจำเดือน {formatThaiPeriod(period)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onImportSyncInput && (
              <button
                type="button"
                onClick={() => {
                  setSyncOpen((prev) => !prev);
                  setLocalSyncError(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-2.5 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-100 whitespace-nowrap"
              >
                <Link2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">ซิงค์บิลล่าสุด</span>
                <span className="sm:hidden">ซิงค์</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenManage}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <Lock className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">เข้าสู่โหมดจัดการ</span>
              <span className="sm:hidden">จัดการ</span>
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="rounded-lg border border-slate-200 dark:border-slate-800 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label={theme === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'}
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Content */}
      <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 py-5 sm:py-6 space-y-5 no-print">
        {syncNotice && (
          <div
            className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium ${
              syncNotice.type === 'success'
                ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                : 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-300'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{syncNotice.text}</span>
            </span>
            {onDismissSyncNotice && (
              <button
                type="button"
                onClick={onDismissSyncNotice}
                className="text-[11px] opacity-75 hover:opacity-100"
              >
                ปิด
              </button>
            )}
          </div>
        )}

        {syncOpen && onImportSyncInput && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!syncInput.trim()) return;
              setSyncLoading(true);
              setLocalSyncError(null);
              try {
                const res = await onImportSyncInput(syncInput);
                if (!res.ok) {
                  setLocalSyncError(res.error || 'ไม่สามารถซิงค์ข้อมูลได้');
                  return;
                }
                setSyncInput('');
                setSyncOpen(false);
              } finally {
                setSyncLoading(false);
              }
            }}
            className="rounded-xl border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 p-3.5 space-y-2"
          >
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
              วางลิงก์หรือรหัสซิงค์จากผู้ดูแลหอพักเพื่ออัปเดตบิลล่าสุดบนเครื่องนี้
            </div>
            {localSyncError && (
              <div className="text-xs text-red-600 dark:text-red-400">
                {localSyncError}
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={syncInput}
                onChange={(e) => setSyncInput(e.target.value)}
                placeholder="วางลิงก์ซิงค์ หรือ รหัส SKL-SYNC:..."
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={syncLoading || !syncInput.trim()}
                className="rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap"
              >
                {syncLoading ? 'กำลังซิงค์...' : 'อัปเดตข้อมูล'}
              </button>
            </div>
          </form>
        )}

        {/* Filters */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center gap-3">
            {/* Search */}
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาเลขห้อง หรือ ชื่อผู้เช่า..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-teal-600 dark:focus:border-teal-500 focus:outline-none"
              />
            </div>

            {/* Period switcher */}
            <div className="flex items-center justify-between md:justify-start rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 shrink-0">
              <button
                type="button"
                onClick={() => onChangePeriod(getPrevPeriod(period))}
                className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-l-lg"
                aria-label="เดือนก่อนหน้า"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-3 text-xs font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                {formatThaiPeriod(period)}
              </span>
              <button
                type="button"
                onClick={() => onChangePeriod(getNextPeriod(period))}
                className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-r-lg"
                aria-label="เดือนถัดไป"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Dormitory horizontal slide bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedPropertyId('ALL')}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                selectedPropertyId === 'ALL'
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              ทุกหอพัก
            </button>
            {properties.map((prop) => (
              <button
                key={prop.id}
                type="button"
                onClick={() => setSelectedPropertyId(prop.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  selectedPropertyId === prop.id
                    ? 'bg-teal-700 dark:bg-teal-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>{prop.name}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Property Payment Info Banner when a dormitory is selected */}
        {activeProperty && (
          <div className="rounded-xl border border-teal-200 dark:border-teal-800/80 bg-teal-50/60 dark:bg-teal-950/30 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
            <div className="space-y-0.5">
              <div className="font-semibold text-teal-900 dark:text-teal-200">
                ช่องทางชำระเงิน · {activeProperty.name}
              </div>
              <div className="text-teal-800 dark:text-teal-300">
                {activeProperty.bankInfo}
              </div>
            </div>
            {activeProperty.phone && (
              <div className="inline-flex items-center gap-1.5 text-teal-800 dark:text-teal-300 shrink-0 font-medium">
                <Phone className="h-3.5 w-3.5" />
                <span>ติดต่อ: {activeProperty.phone}</span>
              </div>
            )}
          </div>
        )}

        {/* Room Cards */}
        {filteredRooms.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-12 text-center space-y-2">
            <Receipt className="h-8 w-8 mx-auto text-slate-400" />
            <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              ไม่พบบิลค่าเช่าในเงื่อนไขที่เลือก
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              ลองเปลี่ยนงวดเดือน เลือกหอพักอื่น หรือพิมพ์ค้นหาเลขห้อง / ชื่อผู้เช่าใหม่
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredRooms.map((room) => {
              const prop = propertyMap.get(room.propertyId);
              const deposit = heldDepositByRoom.get(
                `${room.propertyId}::${room.roomNumber.trim().toLowerCase()}`
              );
              const isPaid = room.paymentStatus === PaymentStatus.PAID;
              const isOverdue = room.paymentStatus === PaymentStatus.OVERDUE;
              const finalTotal =
                room.priorArrearsTotal > 0 ? room.totalWithArrears : room.grandTotal;

              return (
                <article
                  key={room.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm"
                >
                  <div className="space-y-3">
                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-teal-700 dark:text-teal-400 truncate">
                          {prop?.name || 'หอพัก'}
                        </div>
                        <div className="text-base font-bold text-slate-900 dark:text-slate-100 font-mono-num">
                          ห้อง {room.roomNumber}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                          ผู้เช่า: {room.tenantName}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-semibold ${
                          isPaid
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                            : isOverdue
                            ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800'
                            : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                        }`}
                      >
                        {room.paymentStatus}
                      </span>
                    </div>

                    {/* Line Breakdown */}
                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between text-slate-600 dark:text-slate-300">
                        <span>ค่าเช่าห้อง</span>
                        <span className="font-mono-num font-medium text-slate-900 dark:text-slate-100">
                          {formatBaht(room.rent)} บ.
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-600 dark:text-slate-300">
                        <span>
                          ค่าไฟ{' '}
                          {room.elecType === ElecBillingType.FLAT_RATE
                            ? '(เหมาจ่าย)'
                            : `(${formatNumber(room.elecUnits)} หน่วย)`}
                        </span>
                        <span className="font-mono-num font-medium text-slate-900 dark:text-slate-100">
                          {formatBaht(room.elecTotal)} บ.
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-600 dark:text-slate-300">
                        <span>
                          ค่าน้ำ{' '}
                          {room.waterType === WaterBillingType.FLAT_RATE
                            ? '(เหมาจ่าย)'
                            : `(${formatNumber(room.waterUnits)} หน่วย)`}
                        </span>
                        <span className="font-mono-num font-medium text-slate-900 dark:text-slate-100">
                          {formatBaht(room.waterTotal)} บ.
                        </span>
                      </div>
                      {room.otherFees > 0 && (
                        <div className="flex justify-between text-slate-600 dark:text-slate-300">
                          <span className="truncate pr-2">
                            {room.otherFeesNote || 'ค่าใช้จ่ายอื่น ๆ'}
                          </span>
                          <span className="font-mono-num font-medium text-slate-900 dark:text-slate-100 shrink-0">
                            {formatBaht(room.otherFees)} บ.
                          </span>
                        </div>
                      )}
                      {room.priorArrearsTotal > 0 && (
                        <div className="flex justify-between text-amber-700 dark:text-amber-300 font-medium">
                          <span>ค้างชำระเก่า ({room.priorArrears.length} เดือน)</span>
                          <span className="font-mono-num">
                            {formatBaht(room.priorArrearsTotal)} บ.
                          </span>
                        </div>
                      )}
                    </div>

                    {deposit && (
                      <div className="flex items-center justify-between rounded-lg bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <ShieldCheck className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                          <span>มัดจำที่ถือครอง</span>
                        </span>
                        <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-100">
                          {formatBaht(deposit.depositAmount + deposit.advanceRent)} บ.
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Card Footer */}
                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        ยอดรวมทั้งสิ้น
                      </div>
                      <div className="text-lg font-bold font-mono-num text-teal-700 dark:text-teal-400">
                        {formatBaht(finalTotal)} ฿
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onViewReceipt(room.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-3 py-2 text-xs font-medium text-white transition-colors shrink-0"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span>ใบแจ้งหนี้ / PDF</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};
