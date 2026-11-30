import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Printer,
  X,
} from 'lucide-react';
import {
  ComputedRoomBill,
  PaymentStatus,
  Property,
} from '../types/dorm';
import {
  bahtText,
  formatBaht,
  formatNumber,
  formatShortThaiPeriod,
  formatThaiPeriod,
} from '../utils/calculations';
import { exportElementsToPdf } from '../utils/pdfExport';
import { ConfirmModal } from './ConfirmModal';

interface ArrearsGroup {
  key: string;
  propertyId: string;
  propertyName: string;
  roomNumber: string;
  tenantName: string;
  tenantPhone?: string;
  unpaidBills: ComputedRoomBill[];
  totalUnpaid: number;
}

interface ArrearsPanelProps {
  rooms: ComputedRoomBill[];
  properties: Property[];
  activePropertyId: string;
  onSettleRoomIds: (roomIds: string[]) => void;
}

export const ArrearsPanel: React.FC<ArrearsPanelProps> = ({
  rooms,
  properties,
  activePropertyId,
  onSettleRoomIds,
}) => {
  const [minMonthsFilter, setMinMonthsFilter] = useState<'all' | '2plus'>('2plus');
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  const [selectedBillIds, setSelectedBillIds] = useState<string[]>([]);
  const [settleConfirmGroup, setSettleConfirmGroup] = useState<ArrearsGroup | null>(
    null
  );
  const [savingPdf, setSavingPdf] = useState(false);
  const docRef = useRef<HTMLDivElement | null>(null);

  const propMap = useMemo(
    () => new Map(properties.map((p) => [p.id, p])),
    [properties]
  );

  // Build grouped unpaid history across all months
  const arrearsGroups = useMemo<ArrearsGroup[]>(() => {
    const map = new Map<string, ComputedRoomBill[]>();

    rooms.forEach((r) => {
      if (r.paymentStatus === PaymentStatus.PAID) return;
      if (activePropertyId !== 'ALL' && r.propertyId !== activePropertyId) return;

      const key = `${r.propertyId}::${r.roomNumber.trim().toLowerCase()}`;
      const list = map.get(key) || [];
      list.push(r);
      map.set(key, list);
    });

    const groups: ArrearsGroup[] = [];
    map.forEach((list, key) => {
      const sorted = [...list].sort((a, b) => a.period.localeCompare(b.period));
      const latest = sorted[sorted.length - 1];
      const prop = propMap.get(latest.propertyId);
      const totalUnpaid =
        Math.round(sorted.reduce((s, b) => s + b.grandTotal, 0) * 100) / 100;

      groups.push({
        key,
        propertyId: latest.propertyId,
        propertyName: prop?.name || latest.propertyId,
        roomNumber: latest.roomNumber,
        tenantName: latest.tenantName,
        tenantPhone: latest.tenantPhone,
        unpaidBills: sorted,
        totalUnpaid,
      });
    });

    return groups.sort(
      (a, b) =>
        b.unpaidBills.length - a.unpaidBills.length ||
        b.totalUnpaid - a.totalUnpaid
    );
  }, [rooms, activePropertyId, propMap]);

  const filteredGroups = useMemo(() => {
    if (minMonthsFilter === '2plus') {
      return arrearsGroups.filter((g) => g.unpaidBills.length >= 2);
    }
    return arrearsGroups;
  }, [arrearsGroups, minMonthsFilter]);

  const totalTwoPlusRooms = arrearsGroups.filter(
    (g) => g.unpaidBills.length >= 2
  ).length;
  const totalArrearsAmount = filteredGroups.reduce(
    (s, g) => s + g.totalUnpaid,
    0
  );

  const openConsolidatedModal = (group: ArrearsGroup) => {
    setSelectedGroupKey(group.key);
    setSelectedBillIds(group.unpaidBills.map((b) => b.id));
  };

  const activeModalGroup =
    arrearsGroups.find((g) => g.key === selectedGroupKey) || null;
  const activeModalProperty = activeModalGroup
    ? propMap.get(activeModalGroup.propertyId) || null
    : null;
  const modalSelectedBills = activeModalGroup
    ? activeModalGroup.unpaidBills.filter((b) => selectedBillIds.includes(b.id))
    : [];
  const modalSelectedTotal = modalSelectedBills.reduce(
    (s, b) => s + b.grandTotal,
    0
  );

  const toggleBillId = (id: string) => {
    setSelectedBillIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            ระบบรวมยอดค้างชำระ 2 เดือน / หลายเดือน
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            รวบรวมบิลที่ยังไม่ชำระและค้างชำระข้ามเดือนของแต่ละห้อง เพื่อออกใบแจ้งยอดรวมหรือรับชำระรวบยอดในครั้งเดียว
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setMinMonthsFilter('2plus')}
            className={`flex-1 sm:flex-none rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              minMonthsFilter === '2plus'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            ค้างตั้งแต่ 2 เดือนขึ้นไป ({totalTwoPlusRooms})
          </button>
          <button
            type="button"
            onClick={() => setMinMonthsFilter('all')}
            className={`flex-1 sm:flex-none rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              minMonthsFilter === 'all'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            ยังไม่ชำระทั้งหมด ({arrearsGroups.length})
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 no-print">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            จำนวนห้องในรายการที่แสดง
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-slate-100">
            {filteredGroups.length} ห้อง
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            ค้างสะสม 2 เดือนขึ้นไป
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-red-600 dark:text-red-400">
            {totalTwoPlusRooms} ห้อง
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            ยอดค้างชำระรวมทั้งหมด
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-amber-700 dark:text-amber-400">
            ฿{formatBaht(totalArrearsAmount)}
          </div>
        </div>
      </div>

      {/* Arrears List (Mobile Cards + Desktop Table) */}
      {filteredGroups.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-14 text-center no-print">
          <p className="text-base font-medium text-slate-900 dark:text-slate-100">
            ไม่พบห้องที่มีรายการค้างชำระตามเงื่อนไขนี้
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            ลองสลับตัวกรองเป็น "ยังไม่ชำระทั้งหมด" หรือตรวจสอบงวดบิลในตารางค่าห้อง
          </p>
        </div>
      ) : (
        <>
          <div className="md:hidden space-y-3 no-print">
            {filteredGroups.map((group) => (
              <div
                key={group.key}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-base font-bold text-slate-900 dark:text-slate-100">
                        ห้อง {group.roomNumber}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        · {group.propertyName}
                      </span>
                    </div>
                    <div className="text-xs text-slate-700 dark:text-slate-300 mt-0.5 truncate">
                      {group.tenantName}
                      {group.tenantPhone ? ` · ${group.tenantPhone}` : ''}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                        group.unpaidBills.length >= 2
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {group.unpaidBills.length >= 2 && (
                        <AlertTriangle className="h-3 w-3" />
                      )}
                      <span>ค้าง {group.unpaidBills.length} เดือน</span>
                    </div>
                    <div className="font-mono-num text-base font-bold text-red-600 dark:text-red-400">
                      ฿{formatBaht(group.totalUnpaid)}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 px-3 py-2 space-y-1">
                  {group.unpaidBills.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300"
                    >
                      <span>
                        {formatShortThaiPeriod(b.period)} ({b.paymentStatus})
                      </span>
                      <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                        ฿{formatBaht(b.grandTotal)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openConsolidatedModal(group)}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-3 py-2 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-100"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>ใบแจ้งยอดรวม / PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettleConfirmGroup(group)}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-3 py-2 text-xs font-medium text-white"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>รับชำระรวบยอด</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden no-print">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 text-slate-600 dark:text-slate-300 font-semibold">
                  <th className="px-4 py-3.5 whitespace-nowrap">หอพัก</th>
                  <th className="px-3 py-3.5 whitespace-nowrap">เลขห้อง</th>
                  <th className="px-3 py-3.5 whitespace-nowrap">ชื่อผู้เช่า</th>
                  <th className="px-3 py-3.5 whitespace-nowrap text-center">จำนวนเดือนที่ค้าง</th>
                  <th className="px-3 py-3.5 whitespace-nowrap">รายละเอียดแต่ละเดือน</th>
                  <th className="px-3 py-3.5 whitespace-nowrap text-right">ยอดค้างรวมทั้งสิ้น</th>
                  <th className="px-4 py-3.5 whitespace-nowrap text-right">จัดการรวบยอด</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredGroups.map((group) => (
                  <tr
                    key={group.key}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3.5 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {group.propertyName}
                    </td>
                    <td className="px-3 py-3.5 font-mono-num font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {group.roomNumber}
                    </td>
                    <td className="px-3 py-3.5 text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      <div>{group.tenantName}</div>
                      {group.tenantPhone && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {group.tenantPhone}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3.5 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 font-mono-num font-semibold ${
                          group.unpaidBills.length >= 2
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {group.unpaidBills.length >= 2 && (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        )}
                        <span>{group.unpaidBills.length} เดือน</span>
                      </span>
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="space-y-1">
                        {group.unpaidBills.map((b) => (
                          <div
                            key={b.id}
                            className="flex items-center justify-between gap-4 text-[11px] text-slate-600 dark:text-slate-300"
                          >
                            <span>
                              {formatShortThaiPeriod(b.period)} ({b.paymentStatus})
                            </span>
                            <span className="font-mono-num font-medium text-slate-900 dark:text-slate-100">
                              ฿{formatBaht(b.grandTotal)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono-num text-sm font-bold text-red-600 dark:text-red-400 whitespace-nowrap">
                      ฿{formatBaht(group.totalUnpaid)}
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => openConsolidatedModal(group)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-3 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/60 whitespace-nowrap shrink-0"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>ใบแจ้งยอดรวมหลายเดือน</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSettleConfirmGroup(group)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>รับชำระรวบยอด</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </>
      )}

      {/* Consolidated Multi-Month Receipt / Notice Modal */}
      {activeModalGroup && activeModalProperty && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-black/75 p-2.5 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 shadow-2xl overflow-hidden my-auto">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 sm:px-5 py-3 no-print">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  ใบแจ้งยอดค้างชำระรวมหลายเดือน · ห้อง {activeModalGroup.roomNumber}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  เลือกเดือนที่ต้องการรวมในเอกสารนี้
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={modalSelectedBills.length === 0}
                  onClick={() => {
                    onSettleRoomIds(modalSelectedBills.map((b) => b.id));
                    setSelectedGroupKey(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>รับชำระเดือนที่เลือก ({modalSelectedBills.length})</span>
                </button>
                <button
                  type="button"
                  disabled={modalSelectedBills.length === 0 || savingPdf}
                  onClick={async () => {
                    if (!docRef.current) return;
                    setSavingPdf(true);
                    try {
                      await exportElementsToPdf(
                        [docRef.current],
                        `ใบแจ้งยอดค้าง-${activeModalGroup.roomNumber}.pdf`
                      );
                    } finally {
                      setSavingPdf(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-4 py-2 text-xs font-medium text-white disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{savingPdf ? 'กำลังสร้าง PDF...' : 'บันทึก PDF'}</span>
                </button>
                <button
                  type="button"
                  disabled={modalSelectedBills.length === 0}
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>พิมพ์</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedGroupKey(null)}
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Month Checkboxes (no-print) */}
            <div className="px-6 pt-4 flex flex-wrap gap-2 no-print">
              {activeModalGroup.unpaidBills.map((bill) => {
                const checked = selectedBillIds.includes(bill.id);
                return (
                  <button
                    key={bill.id}
                    type="button"
                    onClick={() => toggleBillId(bill.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      checked
                        ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {checked ? '✓ ' : ''}
                    {formatThaiPeriod(bill.period)} (฿{formatBaht(bill.grandTotal)})
                  </button>
                );
              })}
            </div>

            {/* Printable Consolidated Document */}
            <div className="p-3 sm:p-6 max-h-[75vh] overflow-y-auto print:max-h-none print:overflow-visible print:p-0">
              <div
                ref={docRef}
                className="print-receipt-card rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 sm:p-6 text-slate-900 dark:text-slate-100 print:bg-white print:text-slate-900 print:border-slate-300"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 print:border-slate-200 pb-4">
                  <div>
                    <h3 className="text-lg font-bold">{activeModalProperty.name}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 print:text-slate-600 mt-0.5">
                      {activeModalProperty.address} · โทร. {activeModalProperty.phone}
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <div className="text-base font-bold text-teal-800 dark:text-teal-400 print:text-slate-900">
                      ใบแจ้งยอดค้างชำระรวมหลายเดือน
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700 mt-0.5">
                      ห้อง {activeModalGroup.roomNumber} · ผู้เช่า: {activeModalGroup.tenantName}
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                <table className="mt-4 w-full min-w-[460px] border-collapse text-xs">
                  <thead>
                    <tr className="border-y border-slate-300 dark:border-slate-700 print:border-slate-300 bg-slate-100 dark:bg-slate-800 print:bg-slate-100">
                      <th className="py-2 px-2.5 text-left">งวดเดือน</th>
                      <th className="py-2 px-2.5 text-right">ค่าเช่าห้อง</th>
                      <th className="py-2 px-2.5 text-right">ค่าไฟ (หน่วย)</th>
                      <th className="py-2 px-2.5 text-right">ค่าน้ำ</th>
                      <th className="py-2 px-2.5 text-right">อื่น ๆ</th>
                      <th className="py-2 px-2.5 text-right font-semibold">รวมเดือนนั้น</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 print:divide-slate-200">
                    {modalSelectedBills.map((b) => (
                      <tr key={b.id}>
                        <td className="py-2 px-2.5 font-medium">
                          {formatThaiPeriod(b.period)}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono-num">
                          {formatBaht(b.rent)}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono-num">
                          {formatBaht(b.elecTotal)} ({formatNumber(b.elecUnits)})
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono-num">
                          {formatBaht(b.waterTotal)}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono-num">
                          {formatBaht(b.otherFees)}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono-num font-semibold">
                          {formatBaht(b.grandTotal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-300 dark:border-slate-700 print:border-slate-300 bg-slate-50 dark:bg-slate-950/60 print:bg-slate-50">
                      <td colSpan={5} className="py-3 px-2.5">
                        <span className="font-semibold">ยอดรวมทั้งสิ้น ({modalSelectedBills.length} เดือน): </span>
                        <span>({bahtText(modalSelectedTotal)})</span>
                      </td>
                      <td className="py-3 px-2.5 text-right font-mono-num text-base font-bold text-teal-800 dark:text-teal-400 print:text-slate-900">
                        {formatBaht(modalSelectedTotal)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 print:border-slate-200 text-xs text-slate-600 dark:text-slate-400 print:text-slate-600 flex flex-wrap justify-between gap-4">
                  <div>ช่องทางชำระเงิน: {activeModalProperty.bankInfo}</div>
                  <div>ผู้รับเงิน: {activeModalProperty.receiverName}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Bulk Settlement */}
      <ConfirmModal
        open={Boolean(settleConfirmGroup)}
        title="ยืนยันการรับชำระยอดค้างหลายเดือน"
        description={
          settleConfirmGroup
            ? `ระบบจะเปลี่ยนสถานะบิลค้างชำระทั้งหมด ${settleConfirmGroup.unpaidBills.length} เดือน ของห้อง ${settleConfirmGroup.roomNumber} (${settleConfirmGroup.tenantName}) เป็น "ชำระแล้ว"`
            : ''
        }
        details={
          settleConfirmGroup
            ? [
                ...settleConfirmGroup.unpaidBills.map(
                  (b) => `${formatThaiPeriod(b.period)}: ฿${formatBaht(b.grandTotal)}`
                ),
                `ยอดรวมสุทธิที่รับชำระ: ฿${formatBaht(settleConfirmGroup.totalUnpaid)}`,
              ]
            : []
        }
        confirmLabel="ยืนยันรับชำระทั้งหมด"
        onCancel={() => setSettleConfirmGroup(null)}
        onConfirm={() => {
          if (settleConfirmGroup) {
            onSettleRoomIds(settleConfirmGroup.unpaidBills.map((b) => b.id));
            setSettleConfirmGroup(null);
          }
        }}
      />
    </div>
  );
};
