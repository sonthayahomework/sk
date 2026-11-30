import React from 'react';
import {
  ComputedRoomBill,
  ElecBillingType,
  Property,
  WaterBillingType,
} from '../types/dorm';
import {
  formatBaht,
  formatNumber,
  formatShortThaiPeriod,
  formatThaiPeriod,
} from '../utils/calculations';

interface CompactReceiptCardProps {
  room: ComputedRoomBill;
  property: Property;
  density: '4' | '5';
  includeArrears: boolean;
  isLastInSheet?: boolean;
}

export const CompactReceiptCard: React.FC<CompactReceiptCardProps> = ({
  room,
  property,
  density,
  includeArrears,
  isLastInSheet = false,
}) => {
  const showArrears = includeArrears && room.priorArrearsTotal > 0;
  const finalTotal = showArrears ? room.totalWithArrears : room.grandTotal;
  const isDense = density === '5';

  const isFlatElec = room.elecType === ElecBillingType.FLAT_RATE;
  const elecLabel = isFlatElec ? 'ค่ากระแสไฟฟ้า (เหมาจ่าย)' : 'ค่ากระแสไฟฟ้า';
  const isFlatWater = room.waterType === WaterBillingType.FLAT_RATE;
  const waterLabel =
    room.waterType === WaterBillingType.FLAT_RATE
      ? 'ค่าน้ำประปา (เหมาจ่าย)'
      : room.waterType === WaterBillingType.MINIMUM
      ? `ค่าน้ำประปา (ขั้นต่ำ ${formatNumber(room.waterMinFee ?? 100)} บ.)`
      : 'ค่าน้ำประปา';

  const arrearsText = showArrears
    ? room.priorArrears
        .map((a) => `${formatShortThaiPeriod(a.period)}`)
        .join(', ')
    : '';

  return (
    <div
      className={`print-compact-slip bg-white dark:bg-slate-900 text-slate-950 dark:text-slate-100 print:bg-white print:text-black ${
        isDense ? 'px-3.5 py-2 text-[13px]' : 'px-4 py-3 text-[14px]'
      } ${
        !isLastInSheet
          ? 'border-b-2 border-dashed border-slate-400 dark:border-slate-700 print:border-slate-600'
          : ''
      }`}
    >
      {/* Top Line: Property + Room */}
      <div className="flex items-baseline justify-between gap-2">
        <div
          className={`font-bold text-slate-950 dark:text-slate-100 print:text-black truncate ${
            isDense ? 'text-[14px] leading-snug' : 'text-[15px] leading-snug'
          }`}
        >
          ใบเสร็จรับเงิน / ใบแจ้งค่าเช่า — {property.name}
        </div>
        <div
          className={`font-bold text-teal-800 dark:text-teal-300 print:text-black whitespace-nowrap shrink-0 ${
            isDense ? 'text-[14px]' : 'text-[15px]'
          }`}
        >
          ห้องพัก {room.roomNumber}
        </div>
      </div>

      {/* Subheader: Tenant | Period | Receipt No */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 text-slate-800 dark:text-slate-200 print:text-black ${
          isDense ? 'mt-0.5 mb-1 text-[12px]' : 'mt-1 mb-1.5 text-[13px]'
        }`}
      >
        <div>
          ผู้เช่า:{' '}
          <span className="font-semibold text-slate-950 dark:text-white print:text-black">
            {room.tenantName}
          </span>
          <span className="mx-1.5">|</span>
          รอบ:{' '}
          <span className="font-semibold text-slate-950 dark:text-white print:text-black">
            {formatThaiPeriod(room.period)}
          </span>
        </div>
        <div className="font-mono-num text-[11px] font-medium text-slate-700 dark:text-slate-300 print:text-black">
          {room.receiptNumber} · {property.phone}
        </div>
      </div>

      {/* 6-Column Compact Table matching requested format */}
      <table className="w-full border-collapse border border-slate-400 dark:border-slate-700 print:border-slate-700">
        <thead>
          <tr
            className={`bg-slate-100 dark:bg-slate-800 print:bg-slate-100 text-slate-950 dark:text-slate-100 print:text-black font-bold ${
              isDense ? 'text-[12px]' : 'text-[13px]'
            }`}
          >
            <th className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-2 py-1 text-left">
              รายการ
            </th>
            <th className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-1 text-right w-18">
              มิเตอร์เดิม
            </th>
            <th className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-1 text-right w-18">
              มิเตอร์ใหม่
            </th>
            <th className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-1 text-right w-20">
              จำนวนหน่วย
            </th>
            <th className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-1 text-right w-20">
              ราคา/หน่วย
            </th>
            <th className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-2 py-1 text-right w-26">
              รวมเงิน (บาท)
            </th>
          </tr>
        </thead>
        <tbody
          className={`font-medium text-slate-950 dark:text-slate-100 print:text-black ${
            isDense ? 'text-[12px] leading-tight' : 'text-[13px] leading-snug'
          }`}
        >
          <tr>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-2 py-0.5">
              ค่าเช่าห้องพัก
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-0.5 text-right font-mono-num text-slate-600 dark:text-slate-400 print:text-slate-700">
              -
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-0.5 text-right font-mono-num text-slate-600 dark:text-slate-400 print:text-slate-700">
              -
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-0.5 text-right font-mono-num text-slate-600 dark:text-slate-400 print:text-slate-700">
              -
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-0.5 text-right font-mono-num text-slate-600 dark:text-slate-400 print:text-slate-700">
              -
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-2 py-0.5 text-right font-mono-num font-semibold">
              {formatBaht(room.rent)}
            </td>
          </tr>
          <tr>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-2 py-0.5">
              {elecLabel}
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-0.5 text-right font-mono-num text-slate-800 dark:text-slate-200 print:text-black">
              {isFlatElec ? '-' : formatNumber(room.elecPrev)}
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-0.5 text-right font-mono-num text-slate-800 dark:text-slate-200 print:text-black">
              {isFlatElec ? '-' : formatNumber(room.elecCurr)}
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-0.5 text-right font-mono-num text-slate-800 dark:text-slate-200 print:text-black">
              {isFlatElec ? '-' : formatNumber(room.elecUnits)}
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-0.5 text-right font-mono-num text-slate-800 dark:text-slate-200 print:text-black">
              {isFlatElec ? '-' : formatBaht(room.elecRate)}
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-2 py-0.5 text-right font-mono-num font-semibold">
              {formatBaht(room.elecTotal)}
            </td>
          </tr>
          <tr>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-2 py-0.5">
              {waterLabel}
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-0.5 text-right font-mono-num text-slate-800 dark:text-slate-200 print:text-black">
              {isFlatWater ? '-' : formatNumber(room.waterPrev)}
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-0.5 text-right font-mono-num text-slate-800 dark:text-slate-200 print:text-black">
              {isFlatWater ? '-' : formatNumber(room.waterCurr)}
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-0.5 text-right font-mono-num text-slate-800 dark:text-slate-200 print:text-black">
              {isFlatWater ? '-' : formatNumber(room.waterUnits)}
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-0.5 text-right font-mono-num text-slate-800 dark:text-slate-200 print:text-black">
              {isFlatWater ? '-' : formatBaht(room.waterRate)}
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-2 py-0.5 text-right font-mono-num font-semibold">
              {formatBaht(room.waterTotal)}
            </td>
          </tr>
          <tr>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-2 py-0.5 truncate max-w-[200px]">
              {room.otherFeesNote || 'ค่าขยะและบริการส่วนกลาง'}
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-0.5 text-right font-mono-num text-slate-600 dark:text-slate-400 print:text-slate-700">
              -
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-0.5 text-right font-mono-num text-slate-600 dark:text-slate-400 print:text-slate-700">
              -
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-0.5 text-right font-mono-num text-slate-600 dark:text-slate-400 print:text-slate-700">
              -
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-1.5 py-0.5 text-right font-mono-num text-slate-600 dark:text-slate-400 print:text-slate-700">
              -
            </td>
            <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-2 py-0.5 text-right font-mono-num font-semibold">
              {formatBaht(room.otherFees)}
            </td>
          </tr>
          {showArrears && (
            <tr className="bg-amber-50/70 dark:bg-amber-950/30 print:bg-slate-50">
              <td
                colSpan={5}
                className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-2 py-0.5 text-amber-900 dark:text-amber-300 print:text-black font-semibold"
              >
                ยอดค้างชำระยกมา ({room.priorArrears.length} เดือน: {arrearsText})
              </td>
              <td className="border border-slate-400 dark:border-slate-700 print:border-slate-700 px-2 py-0.5 text-right font-mono-num font-bold text-amber-900 dark:text-amber-300 print:text-black">
                {formatBaht(room.priorArrearsTotal)}
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className="bg-slate-100 dark:bg-slate-800/80 print:bg-slate-100 font-bold">
            <td
              colSpan={5}
              className={`border border-slate-400 dark:border-slate-700 print:border-slate-700 px-2 py-1 text-slate-950 dark:text-white print:text-black ${
                isDense ? 'text-[12px]' : 'text-[13px]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span>ยอดรวมทั้งสิ้น</span>
                <span className="font-medium text-[11px] text-slate-700 dark:text-slate-300 print:text-black truncate max-w-[300px]">
                  {property.bankInfo}
                </span>
              </div>
            </td>
            <td
              className={`border border-slate-400 dark:border-slate-700 print:border-slate-700 px-2 py-1 text-right font-mono-num font-extrabold text-teal-800 dark:text-teal-300 print:text-black ${
                isDense ? 'text-[15px]' : 'text-[16px]'
              }`}
            >
              {formatBaht(finalTotal)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
};
