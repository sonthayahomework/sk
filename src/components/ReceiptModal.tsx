import React, { useRef, useState } from 'react';
import { CheckCircle2, Download, Printer, X } from 'lucide-react';
import {
  ComputedRoomBill,
  ElecBillingType,
  PaymentStatus,
  Property,
  RoomBill,
  WaterBillingType,
} from '../types/dorm';
import {
  bahtText,
  formatBaht,
  formatNumber,
  formatShortThaiPeriod,
  formatThaiPeriod,
} from '../utils/calculations';
import { exportElementsToPdf } from '../utils/pdfExport';
import { CompactReceiptCard } from './CompactReceiptCard';

interface ReceiptCardProps {
  room: ComputedRoomBill;
  property: Property;
  includeArrears?: boolean;
}

export const ReceiptDocument: React.FC<ReceiptCardProps> = ({
  room,
  property,
  includeArrears = true,
}) => {
  const issueDate = new Date().toLocaleDateString('th-TH', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const isPaid = room.paymentStatus === PaymentStatus.PAID;
  const showArrears = includeArrears && room.priorArrearsTotal > 0;
  const finalTotal = showArrears ? room.totalWithArrears : room.grandTotal;

  const elecDescription =
    room.elecType === ElecBillingType.FLAT_RATE
      ? 'ค่าไฟฟ้า (เหมาจ่ายรายเดือน)'
      : `ค่าไฟฟ้า (${formatNumber(room.elecPrev)} → ${formatNumber(
          room.elecCurr
        )} = ${formatNumber(room.elecUnits)} หน่วย × ${formatNumber(
          room.elecRate
        )} บาท/หน่วย)`;

  const waterDescription =
    room.waterType === WaterBillingType.FLAT_RATE
      ? `ค่าน้ำประปา (เหมาจ่ายรายเดือน)`
      : room.waterType === WaterBillingType.MINIMUM
      ? `ค่าน้ำประปา (${formatNumber(room.waterPrev)} → ${formatNumber(
          room.waterCurr
        )} = ${formatNumber(room.waterUnits)} หน่วย × ${formatNumber(
          room.waterRate
        )} บ. · ขั้นต่ำ ${formatNumber(room.waterMinFee ?? 100)} บ.)`
      : `ค่าน้ำประปา (${formatNumber(room.waterPrev)} → ${formatNumber(
          room.waterCurr
        )} = ${formatNumber(room.waterUnits)} หน่วย × ${formatNumber(
          room.waterRate
        )} บาท/หน่วย)`;

  return (
    <div className="print-receipt-card rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 sm:p-6 md:p-8 text-slate-900 dark:text-slate-100 print:bg-white print:text-slate-900 print:border-slate-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 print:border-slate-200 pb-5">
        <div>
          <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100 print:text-slate-900">
            {property.name}
          </h3>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 print:text-slate-600 max-w-md leading-relaxed">
            {property.address}
          </p>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 print:text-slate-600">
            โทร. {property.phone}
            {property.taxId ? ` · เลขประจำตัวผู้เสียภาษี ${property.taxId}` : ''}
          </p>
        </div>
        <div className="sm:text-right">
          <div className="text-lg font-bold text-teal-800 dark:text-teal-400 print:text-teal-800">
            {isPaid ? 'ใบเสร็จรับเงิน' : 'ใบแจ้งค่าเช่าห้องพัก'}
          </div>
          <div className="mt-1 text-xs text-slate-600 dark:text-slate-300 print:text-slate-600 font-mono-num">
            เลขที่: {room.receiptNumber}
          </div>
          <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 print:text-slate-600">
            งวดประจำเดือน: {formatThaiPeriod(room.period)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 print:text-slate-500">
            วันที่ออกเอกสาร: {issueDate}
          </div>
        </div>
      </div>

      {/* Tenant Info */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 print:bg-slate-50 px-4 py-3 text-xs border border-slate-200 dark:border-slate-800 print:border-slate-200">
        <div>
          <span className="text-slate-500 dark:text-slate-400 print:text-slate-500">
            เลขห้อง:{' '}
          </span>
          <span className="font-mono-num font-bold text-slate-900 dark:text-slate-100 print:text-slate-900 text-sm">
            {room.roomNumber}
          </span>
        </div>
        <div>
          <span className="text-slate-500 dark:text-slate-400 print:text-slate-500">
            ชื่อผู้เช่า:{' '}
          </span>
          <span className="font-semibold text-slate-900 dark:text-slate-100 print:text-slate-900">
            {room.tenantName}
          </span>
        </div>
        <div className="sm:text-right">
          <span className="text-slate-500 dark:text-slate-400 print:text-slate-500">
            สถานะ:{' '}
          </span>
          <span
            className={`font-semibold ${
              isPaid
                ? 'text-emerald-700 dark:text-emerald-400 print:text-emerald-700'
                : room.paymentStatus === PaymentStatus.OVERDUE
                ? 'text-red-700 dark:text-red-400 print:text-red-700'
                : 'text-amber-700 dark:text-amber-400 print:text-amber-700'
            }`}
          >
            {room.paymentStatus}
            {isPaid && room.paidAt ? ` (${room.paidAt})` : ''}
          </span>
        </div>
      </div>

      {/* Line Items Table */}
      <table className="mt-5 w-full border-collapse text-xs">
        <thead>
          <tr className="border-y border-slate-300 dark:border-slate-700 print:border-slate-300 bg-slate-100/80 dark:bg-slate-800/70 print:bg-slate-100 text-slate-700 dark:text-slate-200 print:text-slate-700">
            <th className="py-2.5 px-3 text-left font-semibold w-10">ลำดับ</th>
            <th className="py-2.5 px-3 text-left font-semibold">รายการ</th>
            <th className="py-2.5 px-3 text-right font-semibold w-32">จำนวนเงิน (บาท)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 dark:divide-slate-800 print:divide-slate-200">
          <tr>
            <td className="py-2.5 px-3 font-mono-num text-slate-500 dark:text-slate-400 print:text-slate-500">
              1
            </td>
            <td className="py-2.5 px-3 text-slate-900 dark:text-slate-100 print:text-slate-900">
              ค่าเช่าห้องพัก ประจำเดือน {formatThaiPeriod(room.period)}
            </td>
            <td className="py-2.5 px-3 text-right font-mono-num font-medium">
              {formatBaht(room.rent)}
            </td>
          </tr>
          <tr>
            <td className="py-2.5 px-3 font-mono-num text-slate-500 dark:text-slate-400 print:text-slate-500">
              2
            </td>
            <td className="py-2.5 px-3 text-slate-900 dark:text-slate-100 print:text-slate-900">
              {elecDescription}
            </td>
            <td className="py-2.5 px-3 text-right font-mono-num font-medium">
              {formatBaht(room.elecTotal)}
            </td>
          </tr>
          <tr>
            <td className="py-2.5 px-3 font-mono-num text-slate-500 dark:text-slate-400 print:text-slate-500">
              3
            </td>
            <td className="py-2.5 px-3 text-slate-900 dark:text-slate-100 print:text-slate-900">
              {waterDescription}
            </td>
            <td className="py-2.5 px-3 text-right font-mono-num font-medium">
              {formatBaht(room.waterTotal)}
            </td>
          </tr>
          <tr>
            <td className="py-2.5 px-3 font-mono-num text-slate-500 dark:text-slate-400 print:text-slate-500">
              4
            </td>
            <td className="py-2.5 px-3 text-slate-900 dark:text-slate-100 print:text-slate-900">
              {room.otherFeesNote || 'ค่าขยะและบริการส่วนกลาง / ค่าใช้จ่ายอื่น ๆ'}
            </td>
            <td className="py-2.5 px-3 text-right font-mono-num font-medium">
              {formatBaht(room.otherFees)}
            </td>
          </tr>
          {showArrears && (
            <tr className="bg-amber-50/50 dark:bg-amber-950/20 print:bg-slate-50">
              <td className="py-2.5 px-3 font-mono-num text-amber-800 dark:text-amber-300 print:text-slate-900">
                5
              </td>
              <td className="py-2.5 px-3 text-amber-900 dark:text-amber-200 print:text-slate-900 font-medium">
                ยอดค้างชำระยกมาจากเดือนก่อน ({room.priorArrears.length} เดือน:{' '}
                {room.priorArrears
                  .map((a) => `${formatShortThaiPeriod(a.period)} ฿${formatBaht(a.grandTotal)}`)
                  .join(', ')}
                )
              </td>
              <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-amber-800 dark:text-amber-300 print:text-slate-900">
                {formatBaht(room.priorArrearsTotal)}
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-slate-300 dark:border-slate-700 print:border-slate-300 bg-slate-50 dark:bg-slate-950/60 print:bg-slate-50">
            <td colSpan={2} className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300 print:text-slate-700">
              <span className="font-semibold">จำนวนเงินตัวอักษร: </span>
              <span className="font-medium text-slate-900 dark:text-slate-100 print:text-slate-900">
                ({bahtText(finalTotal)})
              </span>
            </td>
            <td className="py-3 px-3 text-right font-mono-num text-base font-bold text-teal-800 dark:text-teal-400 print:text-teal-800 whitespace-nowrap">
              {formatBaht(finalTotal)}
            </td>
          </tr>
        </tfoot>
      </table>

      {/* Payment & Signatures */}
      <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-6 border-t border-slate-200 dark:border-slate-800 print:border-slate-200 pt-4 text-xs">
        <div className="text-slate-600 dark:text-slate-400 print:text-slate-600 leading-relaxed">
          <div className="font-semibold text-slate-800 dark:text-slate-200 print:text-slate-800">
            ช่องทางการชำระเงิน
          </div>
          <p className="mt-1">{property.bankInfo}</p>
          {room.dueDate && (
            <p className="mt-1 text-slate-500 dark:text-slate-400 print:text-slate-500">
              กำหนดชำระเงินภายในวันที่: {room.dueDate}
            </p>
          )}
        </div>
        <div className="flex items-end justify-end gap-8 pt-4 sm:pt-0">
          <div className="text-center min-w-[140px]">
            <div className="border-b border-slate-400 dark:border-slate-600 print:border-slate-400 pb-6" />
            <div className="mt-1.5 text-slate-700 dark:text-slate-300 print:text-slate-700">
              {property.receiverName}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 print:text-slate-500">
              ผู้รับเงิน / ผู้จัดการหอพัก
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface ReceiptModalProps {
  room: ComputedRoomBill | null;
  property: Property | null;
  readOnly?: boolean;
  onClose: () => void;
  onTogglePaid?: (roomId: string, patch: Partial<RoomBill>) => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  room,
  property,
  readOnly = false,
  onClose,
  onTogglePaid,
}) => {
  const [compactView, setCompactView] = useState(false);
  const [includeArrears, setIncludeArrears] = useState(true);
  const [savingPdf, setSavingPdf] = useState(false);
  const docRef = useRef<HTMLDivElement | null>(null);

  if (!room || !property) return null;

  const isPaid = room.paymentStatus === PaymentStatus.PAID;

  const handlePrint = () => {
    window.print();
  };

  const handleSavePdf = async () => {
    if (!docRef.current) return;
    setSavingPdf(true);
    try {
      await exportElementsToPdf([docRef.current], `ใบเสร็จ-${room.receiptNumber}.pdf`);
    } finally {
      setSavingPdf(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-black/75 p-2.5 sm:p-4 overflow-y-auto print:static print:block print:overflow-visible print:p-0 print:bg-transparent"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-3xl rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 shadow-2xl overflow-hidden my-auto print:max-w-none print:rounded-none print:border-0 print:shadow-none print:overflow-visible print:bg-white print:my-0">
        {/* Toolbar (hidden on print) */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 sm:px-5 py-3 no-print">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              ตัวอย่างเอกสารใบแจ้งหนี้ / ใบเสร็จรับเงิน · ห้อง {room.roomNumber}
            </h2>
            <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-500 dark:text-slate-400">
              <span>{property.name}</span>
              <button
                type="button"
                onClick={() => setCompactView((v) => !v)}
                className="text-teal-700 dark:text-teal-400 hover:underline font-medium"
              >
                {compactView ? 'สลับเป็นแบบเต็มมาตรฐาน' : 'สลับเป็นแบบย่อ (สไตล์ 4-5 ห้อง/A4)'}
              </button>
              {room.priorArrearsTotal > 0 && (
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-amber-700 dark:text-amber-300">
                  <input
                    type="checkbox"
                    checked={includeArrears}
                    onChange={(e) => setIncludeArrears(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>รวมยอดค้างเก่า {room.priorArrears.length} เดือน</span>
                </label>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!readOnly && onTogglePaid && (
              <button
                type="button"
                onClick={() =>
                  onTogglePaid(room.id, {
                    paymentStatus: isPaid ? PaymentStatus.UNPAID : PaymentStatus.PAID,
                    paidAt: isPaid ? undefined : new Date().toISOString().slice(0, 10),
                  })
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  isPaid
                    ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{isPaid ? 'ชำระแล้ว (คลิกเพื่อเปลี่ยน)' : 'ทำเครื่องหมายชำระแล้ว'}</span>
              </button>
            )}
            <button
              type="button"
              disabled={savingPdf}
              onClick={handleSavePdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-4 py-2 text-xs font-medium text-white disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{savingPdf ? 'กำลังสร้าง PDF...' : 'บันทึก PDF'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0 transition-colors"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>พิมพ์</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              aria-label="ปิดตัวอย่างใบเสร็จ"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Document */}
        <div className="p-3 sm:p-6 max-h-[80vh] overflow-y-auto print:max-h-none print:overflow-visible print:p-0">
          <div ref={docRef} className="overflow-x-auto print:overflow-visible">
            {compactView ? (
              <div className="min-w-[480px] sm:min-w-0 print:min-w-0 rounded-xl print:rounded-none border border-slate-300 dark:border-slate-700 overflow-hidden print:overflow-visible">
                <CompactReceiptCard
                  room={room}
                  property={property}
                  density="4"
                  includeArrears={includeArrears}
                  isLastInSheet
                />
              </div>
            ) : (
              <ReceiptDocument
                room={room}
                property={property}
                includeArrears={includeArrears}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
