import React from 'react';
import { ArrowRight, Building2, Edit3, Plus, Trash2 } from 'lucide-react';
import { ComputedRoomBill, ElecBillingType, PaymentStatus, Property } from '../types/dorm';
import { formatBaht, formatThaiPeriod } from '../utils/calculations';

interface OverviewPanelProps {
  properties: Property[];
  rooms: ComputedRoomBill[];
  period: string;
  onSelectProperty: (propertyId: string) => void;
  onEditProperty: (property: Property) => void;
  onDeleteProperty: (property: Property) => void;
  onAddProperty: () => void;
}

export const OverviewPanel: React.FC<OverviewPanelProps> = ({
  properties,
  rooms,
  period,
  onSelectProperty,
  onEditProperty,
  onDeleteProperty,
  onAddProperty,
}) => {
  const periodRooms = rooms.filter((r) => r.period === period);
  const totalRevenue = periodRooms.reduce((s, r) => s + r.grandTotal, 0);
  const totalPaid = periodRooms
    .filter((r) => r.paymentStatus === PaymentStatus.PAID)
    .reduce((s, r) => s + r.grandTotal, 0);
  const totalPending = totalRevenue - totalPaid;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            ภาพรวมหอพักทั้งหมด · {formatThaiPeriod(period)}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            เปรียบเทียบรายได้ ค่าเช่า ค่าน้ำ-ค่าไฟ และสถานะการชำระเงินแยกตามหอพัก
          </p>
        </div>
        <button
          type="button"
          onClick={onAddProperty}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-4 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>เพิ่มหอพักใหม่</span>
        </button>
      </div>

      {/* Consolidated Totals Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            จำนวนหอพัก / ห้องเช่า
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-slate-100">
            {properties.length} แห่ง · {periodRooms.length} ห้อง
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            ยอดรวมบิลประจำเดือน
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-slate-900 dark:text-slate-100">
            ฿{formatBaht(totalRevenue)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            รับชำระแล้ว
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-emerald-700 dark:text-emerald-400">
            ฿{formatBaht(totalPaid)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            รอชำระ / ค้างชำระ
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-amber-700 dark:text-amber-400">
            ฿{formatBaht(totalPending)}
          </div>
        </div>
      </div>

      {/* Mobile Property Cards (< md) */}
      <div className="md:hidden space-y-3">
        {properties.map((prop) => {
          const propRooms = periodRooms.filter((r) => r.propertyId === prop.id);
          const rentSum = propRooms.reduce((s, r) => s + r.rent, 0);
          const elecSum = propRooms.reduce((s, r) => s + r.elecTotal, 0);
          const waterSum = propRooms.reduce((s, r) => s + r.waterTotal, 0);
          const grandSum = propRooms.reduce((s, r) => s + r.grandTotal, 0);
          const paidCount = propRooms.filter(
            (r) => r.paymentStatus === PaymentStatus.PAID
          ).length;

          return (
            <div
              key={prop.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <Building2 className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                      {prop.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      ค่าไฟ{' '}
                      {prop.defaultElecType === ElecBillingType.FLAT_RATE
                        ? `เหมา ${prop.defaultElecRate} บ.`
                        : `${prop.defaultElecRate} บ./หน่วย`}{' '}
                      · ค่าน้ำ {prop.defaultWaterType} {prop.defaultWaterRate} บ.
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono-num text-base font-bold text-teal-800 dark:text-teal-300">
                    ฿{formatBaht(grandSum)}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                    จ่ายแล้ว {paidCount}/{propRooms.length} ห้อง
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-2.5 text-xs">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">ค่าเช่า</div>
                  <div className="font-mono-num font-medium">{formatBaht(rentSum)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">ค่าไฟ</div>
                  <div className="font-mono-num font-medium">{formatBaht(elecSum)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">ค่าน้ำ</div>
                  <div className="font-mono-num font-medium">{formatBaht(waterSum)}</div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onEditProperty(prop)}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>ตั้งค่า</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteProperty(prop)}
                  className="min-h-[40px] inline-flex items-center justify-center rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/30 px-2.5 py-2 text-xs font-medium text-red-600 dark:text-red-400"
                  title="ลบหอพักนี้"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onSelectProperty(prop.id)}
                  className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-3 py-2 text-xs font-medium text-white"
                >
                  <span>เปิดตารางค่าห้อง</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop Property Comparison Table (>= md) */}
      <div className="hidden md:block rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 text-slate-600 dark:text-slate-300 font-semibold">
                <th className="px-4 py-3.5 whitespace-nowrap">ชื่อหอพัก</th>
                <th className="px-3 py-3.5 whitespace-nowrap text-right">จำนวนห้อง</th>
                <th className="px-3 py-3.5 whitespace-nowrap text-right">ค่าเช่าห้องรวม</th>
                <th className="px-3 py-3.5 whitespace-nowrap text-right">รวมค่าไฟ</th>
                <th className="px-3 py-3.5 whitespace-nowrap text-right">รวมค่าน้ำ</th>
                <th className="px-3 py-3.5 whitespace-nowrap text-right">ค่าใช้จ่ายอื่น</th>
                <th className="px-3 py-3.5 whitespace-nowrap text-right">ยอดรวมสุทธิ</th>
                <th className="px-3 py-3.5 whitespace-nowrap text-right">ชำระแล้ว</th>
                <th className="px-4 py-3.5 whitespace-nowrap text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {properties.map((prop) => {
                const propRooms = periodRooms.filter((r) => r.propertyId === prop.id);
                const rentSum = propRooms.reduce((s, r) => s + r.rent, 0);
                const elecSum = propRooms.reduce((s, r) => s + r.elecTotal, 0);
                const waterSum = propRooms.reduce((s, r) => s + r.waterTotal, 0);
                const otherSum = propRooms.reduce((s, r) => s + r.otherFees, 0);
                const grandSum = propRooms.reduce((s, r) => s + r.grandTotal, 0);
                const paidCount = propRooms.filter(
                  (r) => r.paymentStatus === PaymentStatus.PAID
                ).length;

                return (
                  <tr
                    key={prop.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <Building2 className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {prop.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            ค่าไฟ{' '}
                            {prop.defaultElecType === ElecBillingType.FLAT_RATE
                              ? `เหมา ${prop.defaultElecRate} บ.`
                              : `${prop.defaultElecRate} บ./หน่วย`}{' '}
                            · ค่าน้ำ {prop.defaultWaterType}{' '}
                            {prop.defaultWaterRate} บ.
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono-num text-slate-700 dark:text-slate-300">
                      {propRooms.length}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono-num text-slate-700 dark:text-slate-300">
                      {formatBaht(rentSum)}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono-num text-slate-700 dark:text-slate-300">
                      {formatBaht(elecSum)}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono-num text-slate-700 dark:text-slate-300">
                      {formatBaht(waterSum)}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono-num text-slate-700 dark:text-slate-300">
                      {formatBaht(otherSum)}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono-num font-bold text-teal-800 dark:text-teal-300">
                      {formatBaht(grandSum)}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono-num text-slate-700 dark:text-slate-300">
                      {paidCount} / {propRooms.length} ห้อง
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEditProperty(prop)}
                          className="rounded-md p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
                          title="ตั้งค่าหอพัก"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProperty(prop)}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-600 dark:hover:text-red-400"
                          title="ลบหอพักนี้"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectProperty(prop.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                        >
                          <span>เปิดตาราง</span>
                          <ArrowRight className="h-3.5 w-3.5" />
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
    </div>
  );
};
