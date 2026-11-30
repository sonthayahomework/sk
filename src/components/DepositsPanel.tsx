import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  Download,
  Edit3,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ComputedRoomBill,
  DepositRecord,
  DepositStatus,
  PaymentStatus,
  Property,
} from '../types/dorm';
import {
  bahtText,
  formatBaht,
  formatShortThaiPeriod,
} from '../utils/calculations';
import { exportElementsToPdf } from '../utils/pdfExport';
import { ConfirmModal } from './ConfirmModal';

interface DepositsPanelProps {
  deposits: DepositRecord[];
  properties: Property[];
  rooms: ComputedRoomBill[];
  activePropertyId: string;
  onSaveDeposit: (record: DepositRecord) => void;
  onDeleteDeposit: (id: string) => void;
}

export const DepositsPanel: React.FC<DepositsPanelProps> = ({
  deposits,
  properties,
  rooms,
  activePropertyId,
  onSaveDeposit,
  onDeleteDeposit,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | DepositStatus>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDeposit, setEditingDeposit] = useState<DepositRecord | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<DepositRecord | null>(null);
  const [slipDeposit, setSlipDeposit] = useState<DepositRecord | null>(null);
  const [savingPdf, setSavingPdf] = useState(false);
  const slipRef = useRef<HTMLDivElement | null>(null);

  // Modal Form state
  const [propertyId, setPropertyId] = useState(properties[0]?.id || '');
  const [roomNumber, setRoomNumber] = useState('');
  const [tenantName, setTenantName] = useState('');
  const [tenantPhone, setTenantPhone] = useState('');
  const [depositAmount, setDepositAmount] = useState(5000);
  const [advanceRent, setAdvanceRent] = useState(4000);
  const [depositDate, setDepositDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [status, setStatus] = useState<DepositStatus>(DepositStatus.HELD);
  const [deductionAmount, setDeductionAmount] = useState(0);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (properties.length === 0) return;
    if (!properties.some((p) => p.id === propertyId)) {
      setPropertyId(properties[0].id);
    }
  }, [properties, propertyId]);

  const propMap = useMemo(
    () => new Map(properties.map((p) => [p.id, p])),
    [properties]
  );

  // Compute unpaid arrears for any (propertyId, roomNumber)
  const unpaidByRoomKey = useMemo(() => {
    const map = new Map<string, { total: number; periods: string[] }>();
    rooms.forEach((r) => {
      if (r.paymentStatus === PaymentStatus.PAID) return;
      const key = `${r.propertyId}::${r.roomNumber.trim().toLowerCase()}`;
      const existing = map.get(key) || { total: 0, periods: [] };
      existing.total = Math.round((existing.total + r.grandTotal) * 100) / 100;
      existing.periods.push(formatShortThaiPeriod(r.period));
      map.set(key, existing);
    });
    return map;
  }, [rooms]);

  const filteredDeposits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return deposits.filter((d) => {
      if (activePropertyId !== 'ALL' && d.propertyId !== activePropertyId) {
        return false;
      }
      if (statusFilter !== 'ALL' && d.status !== statusFilter) {
        return false;
      }
      if (q) {
        const matchRoom = d.roomNumber.toLowerCase().includes(q);
        const matchTenant = d.tenantName.toLowerCase().includes(q);
        if (!matchRoom && !matchTenant) return false;
      }
      return true;
    });
  }, [deposits, activePropertyId, statusFilter, searchQuery]);

  const summary = useMemo(() => {
    const heldRecords = filteredDeposits.filter(
      (d) => d.status === DepositStatus.HELD
    );
    const heldDepositTotal = heldRecords.reduce(
      (s, d) => s + d.depositAmount,
      0
    );
    const heldAdvanceTotal = heldRecords.reduce((s, d) => s + d.advanceRent, 0);
    const refundedTotal = filteredDeposits
      .filter((d) => d.status !== DepositStatus.HELD)
      .reduce((s, d) => s + d.refundedAmount, 0);
    return {
      heldCount: heldRecords.length,
      heldDepositTotal,
      heldAdvanceTotal,
      refundedTotal,
    };
  }, [filteredDeposits]);

  const openNewModal = () => {
    setEditingDeposit(null);
    setPropertyId(
      activePropertyId !== 'ALL' ? activePropertyId : properties[0]?.id || ''
    );
    setRoomNumber('');
    setTenantName('');
    setTenantPhone('');
    setDepositAmount(5000);
    setAdvanceRent(4000);
    setDepositDate(new Date().toISOString().slice(0, 10));
    setStatus(DepositStatus.HELD);
    setDeductionAmount(0);
    setNote('');
    setModalOpen(true);
  };

  const openEditModal = (rec: DepositRecord) => {
    setEditingDeposit(rec);
    setPropertyId(rec.propertyId);
    setRoomNumber(rec.roomNumber);
    setTenantName(rec.tenantName);
    setTenantPhone(rec.tenantPhone || '');
    setDepositAmount(rec.depositAmount);
    setAdvanceRent(rec.advanceRent);
    setDepositDate(rec.depositDate);
    setStatus(rec.status);
    setDeductionAmount(rec.deductionAmount);
    setNote(rec.note || '');
    setModalOpen(true);
  };

  const currentModalArrears = useMemo(() => {
    const key = `${propertyId}::${roomNumber.trim().toLowerCase()}`;
    return unpaidByRoomKey.get(key) || { total: 0, periods: [] };
  }, [propertyId, roomNumber, unpaidByRoomKey]);

  const totalHeldFund = Number(depositAmount || 0) + Number(advanceRent || 0);
  const netRefundCalc = Math.max(0, totalHeldFund - Number(deductionAmount || 0));

  const handleApplyArrearsToDeduction = () => {
    setDeductionAmount(currentModalArrears.total);
    if (currentModalArrears.periods.length > 0 && !note.includes('หักค้างชำระ')) {
      const prefix = note ? `${note} · ` : '';
      setNote(
        `${prefix}หักค้างชำระงวด ${currentModalArrears.periods.join(', ')}`
      );
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomNumber.trim() || !propertyId) return;

    const computedRefund =
      status === DepositStatus.HELD ? 0 : netRefundCalc;

    onSaveDeposit({
      id: editingDeposit?.id || `dep-${Date.now()}`,
      propertyId,
      roomNumber: roomNumber.trim(),
      tenantName: tenantName.trim() || 'ไม่ระบุชื่อผู้เช่า',
      tenantPhone: tenantPhone.trim() || undefined,
      depositAmount: Number(depositAmount) || 0,
      advanceRent: Number(advanceRent) || 0,
      depositDate,
      status,
      deductionAmount: Number(deductionAmount) || 0,
      refundedAmount: computedRefund,
      settledDate:
        status === DepositStatus.HELD
          ? undefined
          : editingDeposit?.settledDate || new Date().toISOString().slice(0, 10),
      note: note.trim() || undefined,
    });
    setModalOpen(false);
  };

  const inputCls =
    'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-teal-600 dark:focus:border-teal-500 focus:outline-none';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            ระบบบันทึกเงินมัดจำ / ประกันห้องพัก
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            บันทึกเงินประกัน ค่าเช่าล่วงหน้า และคำนวณหักยอดค้างชำระอัตโนมัติเมื่อผู้เช่าย้ายออก
          </p>
        </div>

        <button
          type="button"
          onClick={openNewModal}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-4 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>บันทึกมัดจำใหม่</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 no-print">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            ห้องที่ถือครองมัดจำอยู่
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-slate-100">
            {summary.heldCount} ห้อง
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            เงินประกันห้องถือครองรวม
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-teal-800 dark:text-teal-400">
            ฿{formatBaht(summary.heldDepositTotal)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            ค่าเช่าล่วงหน้ารวม
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-slate-100">
            ฿{formatBaht(summary.heldAdvanceTotal)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            คืนมัดจำแล้วสะสม
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-emerald-700 dark:text-emerald-400">
            ฿{formatBaht(summary.refundedTotal)}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 sm:px-4 py-3 no-print">
        <div className="relative w-full sm:w-auto">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ค้นหาเลขห้อง / ชื่อผู้เช่า"
            className="w-full sm:w-56 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1 w-full sm:w-auto">
          {(['ALL', DepositStatus.HELD, DepositStatus.REFUNDED, DepositStatus.DEDUCTED] as const).map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`flex-1 sm:flex-none rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === st
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {st === 'ALL' ? 'ทั้งหมด' : st}
              </button>
            )
          )}
        </div>
      </div>

      {/* Mobile Deposit Cards (< md) */}
      <div className="md:hidden space-y-3 no-print">
        {filteredDeposits.map((dep) => {
          const prop = propMap.get(dep.propertyId);
          const arrearKey = `${dep.propertyId}::${dep.roomNumber
            .trim()
            .toLowerCase()}`;
          const arrearInfo = unpaidByRoomKey.get(arrearKey);

          return (
            <div
              key={dep.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-base font-bold text-slate-900 dark:text-slate-100">
                      ห้อง {dep.roomNumber}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      · {prop?.name || '-'}
                    </span>
                  </div>
                  <div className="text-xs font-medium text-slate-800 dark:text-slate-200 mt-0.5 truncate">
                    {dep.tenantName}
                  </div>
                </div>
                <span
                  className={`inline-block rounded border px-2 py-0.5 text-[11px] font-medium shrink-0 ${
                    dep.status === DepositStatus.HELD
                      ? 'border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                      : dep.status === DepositStatus.REFUNDED
                      ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                      : 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {dep.status}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-2.5 text-xs">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">เงินประกันห้อง</div>
                  <div className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                    ฿{formatBaht(dep.depositAmount)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">ค่าเช่าล่วงหน้า</div>
                  <div className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                    ฿{formatBaht(dep.advanceRent)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">วันที่วางมัดจำ</div>
                  <div className="font-mono-num text-slate-700 dark:text-slate-300">
                    {dep.depositDate}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">ค้างชำระปัจจุบัน</div>
                  <div className="font-mono-num">
                    {arrearInfo && arrearInfo.total > 0 ? (
                      <span className="text-red-600 dark:text-red-400 font-semibold">
                        ฿{formatBaht(arrearInfo.total)} ({arrearInfo.periods.length} ด.)
                      </span>
                    ) : (
                      <span className="text-slate-400">-</span>
                    )}
                  </div>
                </div>
              </div>

              {dep.note && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  หมายเหตุ: {dep.note}
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSlipDeposit(dep)}
                  className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-3 py-2 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-100"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>ใบมัดจำ / PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => openEditModal(dep)}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>แก้ไข</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(dep)}
                  className="min-h-[40px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-slate-400 hover:text-red-600"
                  aria-label="ลบรายการมัดจำ"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop Deposits Table (>= md) */}
      <div className="hidden md:block rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden no-print">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 text-slate-600 dark:text-slate-300 font-semibold">
                <th className="px-4 py-3.5 whitespace-nowrap">หอพัก</th>
                <th className="px-3 py-3.5 whitespace-nowrap">เลขห้อง</th>
                <th className="px-3 py-3.5 whitespace-nowrap">ชื่อผู้เช่า</th>
                <th className="px-3 py-3.5 whitespace-nowrap">วันที่วางมัดจำ</th>
                <th className="px-3 py-3.5 whitespace-nowrap text-right">เงินประกันห้อง</th>
                <th className="px-3 py-3.5 whitespace-nowrap text-right">ค่าเช่าล่วงหน้า</th>
                <th className="px-3 py-3.5 whitespace-nowrap text-right">ยอดค้างชำระปัจจุบัน</th>
                <th className="px-3 py-3.5 whitespace-nowrap text-right">หัก / คืนสุทธิ</th>
                <th className="px-3 py-3.5 whitespace-nowrap">สถานะ</th>
                <th className="px-4 py-3.5 whitespace-nowrap text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredDeposits.map((dep) => {
                const prop = propMap.get(dep.propertyId);
                const arrearKey = `${dep.propertyId}::${dep.roomNumber
                  .trim()
                  .toLowerCase()}`;
                const arrearInfo = unpaidByRoomKey.get(arrearKey);

                return (
                  <tr
                    key={dep.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {prop?.name || '-'}
                    </td>
                    <td className="px-3 py-3 font-mono-num font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {dep.roomNumber}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {dep.tenantName}
                      </div>
                      {dep.note && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 max-w-[200px] truncate">
                          {dep.note}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono-num text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {dep.depositDate}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                      {formatBaht(dep.depositAmount)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num text-slate-700 dark:text-slate-300">
                      {formatBaht(dep.advanceRent)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num">
                      {arrearInfo && arrearInfo.total > 0 ? (
                        <span className="text-red-600 dark:text-red-400 font-semibold">
                          ฿{formatBaht(arrearInfo.total)} ({arrearInfo.periods.length} ด.)
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num text-slate-700 dark:text-slate-300">
                      {dep.status === DepositStatus.HELD
                        ? '-'
                        : `หัก ${formatBaht(dep.deductionAmount)} / คืน ${formatBaht(
                            dep.refundedAmount
                          )}`}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span
                        className={`inline-block rounded border px-2 py-0.5 text-[11px] font-medium ${
                          dep.status === DepositStatus.HELD
                            ? 'border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                            : dep.status === DepositStatus.REFUNDED
                            ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                            : 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {dep.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSlipDeposit(dep)}
                          className="inline-flex items-center gap-1 rounded-md border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-2.5 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/60 whitespace-nowrap shrink-0"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>ใบมัดจำ</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(dep)}
                          className="rounded-md p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
                          title="แก้ไข / คำนวณคืนมัดจำ"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(dep)}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-600 dark:hover:text-red-400"
                          title="ลบรายการมัดจำ"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Deposit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/70 p-2.5 sm:p-4 overflow-y-auto no-print"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl my-auto max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3.5 sm:py-4">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingDeposit ? `แก้ไขมัดจำห้อง ${editingDeposit.roomNumber}` : 'บันทึกเงินมัดจำใหม่'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    หอพัก
                  </label>
                  <select
                    value={propertyId}
                    onChange={(e) => setPropertyId(e.target.value)}
                    className={inputCls}
                  >
                    {properties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    เลขห้อง *
                  </label>
                  <input
                    type="text"
                    required
                    value={roomNumber}
                    onChange={(e) => setRoomNumber(e.target.value)}
                    placeholder="101"
                    className={`${inputCls} font-mono-num`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ชื่อผู้เช่า
                  </label>
                  <input
                    type="text"
                    value={tenantName}
                    onChange={(e) => setTenantName(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    วันที่รับมัดจำ
                  </label>
                  <input
                    type="date"
                    value={depositDate}
                    onChange={(e) => setDepositDate(e.target.value)}
                    className={`${inputCls} font-mono-num`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    เงินประกันห้อง (บาท)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={depositAmount === 0 ? '' : depositAmount}
                    onChange={(e) =>
                      setDepositAmount(
                        e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0)
                      )
                    }
                    className={`${inputCls} font-mono-num`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ค่าเช่าล่วงหน้า (บาท)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={advanceRent === 0 ? '' : advanceRent}
                    onChange={(e) =>
                      setAdvanceRent(
                        e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0)
                      )
                    }
                    className={`${inputCls} font-mono-num`}
                  />
                </div>
              </div>

              {/* Move-out & Arrears Deduction Calculator */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    สถานะมัดจำ & คำนวณคืนเมื่อย้ายออก
                  </span>
                  {currentModalArrears.total > 0 && (
                    <button
                      type="button"
                      onClick={handleApplyArrearsToDeduction}
                      className="inline-flex items-center gap-1 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 px-2.5 py-1 text-[11px] font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-100"
                    >
                      <Calculator className="h-3 w-3" />
                      <span>
                        ดึงยอดค้างชำระ ฿{formatBaht(currentModalArrears.total)} มาหักมัดจำ
                      </span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                      สถานะมัดจำ
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as DepositStatus)}
                      className={inputCls}
                    >
                      <option value={DepositStatus.HELD}>ถือครองอยู่</option>
                      <option value={DepositStatus.REFUNDED}>คืนมัดจำแล้ว</option>
                      <option value={DepositStatus.DEDUCTED}>
                        หักค้างชำระ/ซ่อมแซม
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                      ยอดหักค่าเสียหาย / ค้างชำระ (บาท)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={deductionAmount === 0 ? '' : deductionAmount}
                      onChange={(e) =>
                        setDeductionAmount(
                          e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0)
                        )
                      }
                      className={`${inputCls} font-mono-num`}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-slate-600 dark:text-slate-400">
                    ยอดรวมมัดจำ+ล่วงหน้า: ฿{formatBaht(totalHeldFund)}
                  </span>
                  <span className="font-mono-num font-bold text-teal-800 dark:text-teal-400">
                    คงเหลือคืนผู้เช่า: ฿{formatBaht(netRefundCalc)}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  หมายเหตุ (สัญญา / คีย์การ์ด / รายการหัก)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="เช่น สัญญา 1 ปี · คีย์การ์ด 2 ใบ"
                  className={inputCls}
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 dark:border-slate-800 px-6 py-4">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-4 py-2 text-sm font-medium text-white"
              >
                บันทึกข้อมูลมัดจำ
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Deposit Receipt Modal */}
      {slipDeposit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-black/75 p-2.5 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 shadow-2xl overflow-hidden my-auto">
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 sm:px-5 py-3 no-print">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                ใบรับเงินมัดจำ / สรุปคืนเงินประกัน · ห้อง {slipDeposit.roomNumber}
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingPdf}
                  onClick={async () => {
                    if (!slipRef.current) return;
                    setSavingPdf(true);
                    try {
                      await exportElementsToPdf(
                        [slipRef.current],
                        `ใบมัดจำ-${slipDeposit.roomNumber}.pdf`
                      );
                    } finally {
                      setSavingPdf(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-4 py-2 text-xs font-medium text-white disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{savingPdf ? 'กำลังสร้าง PDF...' : 'บันทึก PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>พิมพ์</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSlipDeposit(null)}
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="p-3 sm:p-6 max-h-[80vh] overflow-y-auto print:max-h-none print:overflow-visible print:p-0">
              {(() => {
                const prop = propMap.get(slipDeposit.propertyId);
                const totalFund =
                  slipDeposit.depositAmount + slipDeposit.advanceRent;
                const netAmount =
                  slipDeposit.status === DepositStatus.HELD
                    ? totalFund
                    : slipDeposit.refundedAmount;

                return (
                  <div
                    ref={slipRef}
                    className="print-receipt-card rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 sm:p-6 text-slate-900 dark:text-slate-100 print:bg-white print:text-slate-900 print:border-slate-300"
                  >
                    <div className="flex justify-between items-start border-b border-slate-200 dark:border-slate-800 print:border-slate-200 pb-4">
                      <div>
                        <h4 className="text-lg font-bold">{prop?.name}</h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 print:text-slate-600 mt-0.5">
                          {prop?.address} · โทร. {prop?.phone}
                        </p>
                      </div>
                      <div className="text-right">
                        <div className="text-base font-bold text-teal-800 dark:text-teal-400 print:text-slate-900">
                          {slipDeposit.status === DepositStatus.HELD
                            ? 'ใบรับเงินมัดจำ / ประกันห้องพัก'
                            : 'ใบสรุปคืนเงินประกันห้องพัก'}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 font-mono-num">
                          วันที่วางมัดจำ: {slipDeposit.depositDate}
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 text-xs flex justify-between bg-slate-50 dark:bg-slate-950/60 print:bg-slate-50 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 print:border-slate-200">
                      <span>
                        ห้องพัก: <strong className="font-mono-num">{slipDeposit.roomNumber}</strong> · ผู้เช่า:{' '}
                        <strong>{slipDeposit.tenantName}</strong>
                      </span>
                      <span>สถานะ: <strong>{slipDeposit.status}</strong></span>
                    </div>

                    <table className="mt-4 w-full border-collapse text-xs">
                      <thead>
                        <tr className="border-y border-slate-300 dark:border-slate-700 print:border-slate-300 bg-slate-100 dark:bg-slate-800 print:bg-slate-100">
                          <th className="py-2 px-3 text-left">รายการ</th>
                          <th className="py-2 px-3 text-right">จำนวนเงิน (บาท)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800 print:divide-slate-200">
                        <tr>
                          <td className="py-2 px-3">เงินประกันความเสียหายห้องพัก</td>
                          <td className="py-2 px-3 text-right font-mono-num">
                            {formatBaht(slipDeposit.depositAmount)}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3">ค่าเช่าล่วงหน้า</td>
                          <td className="py-2 px-3 text-right font-mono-num">
                            {formatBaht(slipDeposit.advanceRent)}
                          </td>
                        </tr>
                        {slipDeposit.deductionAmount > 0 && (
                          <tr>
                            <td className="py-2 px-3 text-red-700 dark:text-red-400 print:text-red-700">
                              หักค่าเสียหาย / ยอดค้างชำระ
                            </td>
                            <td className="py-2 px-3 text-right font-mono-num text-red-700 dark:text-red-400 print:text-red-700">
                              -{formatBaht(slipDeposit.deductionAmount)}
                            </td>
                          </tr>
                        )}
                      </tbody>
                      <tfoot>
                        <tr className="border-t-2 border-slate-300 dark:border-slate-700 print:border-slate-300 bg-slate-50 dark:bg-slate-950/60 print:bg-slate-50 font-bold">
                          <td className="py-2.5 px-3">
                            {slipDeposit.status === DepositStatus.HELD
                              ? 'ยอดเงินมัดจำรับไว้ทั้งสิ้น'
                              : 'ยอดเงินมัดจำคืนสุทธิ'}{' '}
                            <span className="font-normal">({bahtText(netAmount)})</span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-base text-teal-800 dark:text-teal-400 print:text-slate-900">
                            {formatBaht(netAmount)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>

                    {slipDeposit.note && (
                      <div className="mt-3 text-xs text-slate-600 dark:text-slate-400 print:text-slate-600">
                        หมายเหตุ: {slipDeposit.note}
                      </div>
                    )}

                    <div className="mt-6 grid grid-cols-2 gap-8 text-xs text-center pt-4">
                      <div>
                        <div className="border-b border-slate-400 pb-6" />
                        <div className="mt-1">{slipDeposit.tenantName}</div>
                        <div className="text-[11px] text-slate-500">ผู้เช่า / ผู้วางมัดจำ</div>
                      </div>
                      <div>
                        <div className="border-b border-slate-400 pb-6" />
                        <div className="mt-1">{prop?.receiverName}</div>
                        <div className="text-[11px] text-slate-500">ผู้รับเงิน / ผู้จัดการหอพัก</div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        tone="danger"
        title="ยืนยันการลบข้อมูลมัดจำ"
        description={
          deleteTarget
            ? `ต้องการลบข้อมูลมัดจำห้อง ${deleteTarget.roomNumber} (${deleteTarget.tenantName}) ใช่หรือไม่`
            : ''
        }
        confirmLabel="ลบรายการมัดจำ"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onDeleteDeposit(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
};
