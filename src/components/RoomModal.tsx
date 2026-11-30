import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  ElecBillingType,
  PaymentStatus,
  Property,
  RoomBill,
  WaterBillingType,
} from '../types/dorm';
import {
  computeRoomBill,
  formatBaht,
  formatNumber,
  generateReceiptNumber,
} from '../utils/calculations';

interface RoomModalProps {
  open: boolean;
  editingRoom: RoomBill | null;
  properties: Property[];
  defaultPropertyId: string;
  period: string;
  onSave: (room: RoomBill) => void;
  onClose: () => void;
}

export const RoomModal: React.FC<RoomModalProps> = ({
  open,
  editingRoom,
  properties,
  defaultPropertyId,
  period,
  onSave,
  onClose,
}) => {
  const [propertyId, setPropertyId] = useState(defaultPropertyId);
  const [roomNumber, setRoomNumber] = useState('');
  const [tenantName, setTenantName] = useState('');
  const [tenantPhone, setTenantPhone] = useState('');
  const [rent, setRent] = useState(4000);
  const [elecPrev, setElecPrev] = useState(0);
  const [elecCurr, setElecCurr] = useState(0);
  const [elecRate, setElecRate] = useState(7);
  const [elecType, setElecType] = useState<ElecBillingType>(
    ElecBillingType.PER_UNIT
  );
  const [waterPrev, setWaterPrev] = useState(0);
  const [waterCurr, setWaterCurr] = useState(0);
  const [waterRate, setWaterRate] = useState(18);
  const [waterType, setWaterType] = useState<WaterBillingType>(
    WaterBillingType.PER_UNIT
  );
  const [waterMinFee, setWaterMinFee] = useState(100);
  const [otherFees, setOtherFees] = useState(0);
  const [otherFeesNote, setOtherFeesNote] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>(
    PaymentStatus.UNPAID
  );
  const [dueDate, setDueDate] = useState(`${period}-05`);

  useEffect(() => {
    if (!open) return;
    if (editingRoom) {
      setPropertyId(editingRoom.propertyId);
      setRoomNumber(editingRoom.roomNumber);
      setTenantName(editingRoom.tenantName);
      setTenantPhone(editingRoom.tenantPhone || '');
      setRent(editingRoom.rent);
      setElecPrev(editingRoom.elecPrev);
      setElecCurr(editingRoom.elecCurr);
      setElecRate(editingRoom.elecRate);
      setElecType(editingRoom.elecType || ElecBillingType.PER_UNIT);
      setWaterPrev(editingRoom.waterPrev);
      setWaterCurr(editingRoom.waterCurr);
      setWaterRate(editingRoom.waterRate);
      setWaterType(editingRoom.waterType);
      setWaterMinFee(editingRoom.waterMinFee ?? 100);
      setOtherFees(editingRoom.otherFees);
      setOtherFeesNote(editingRoom.otherFeesNote || '');
      setPaymentStatus(editingRoom.paymentStatus);
      setDueDate(editingRoom.dueDate || `${editingRoom.period}-05`);
    } else {
      const targetProp =
        properties.find((p) => p.id === defaultPropertyId) || properties[0];
      setPropertyId(targetProp?.id || '');
      setRoomNumber('');
      setTenantName('');
      setTenantPhone('');
      setRent(4000);
      setElecPrev(0);
      setElecCurr(0);
      setElecRate(targetProp?.defaultElecRate ?? 7);
      setElecType(targetProp?.defaultElecType || ElecBillingType.PER_UNIT);
      setWaterPrev(0);
      setWaterCurr(0);
      setWaterRate(targetProp?.defaultWaterRate ?? 18);
      setWaterType(targetProp?.defaultWaterType ?? WaterBillingType.PER_UNIT);
      setWaterMinFee(targetProp?.defaultWaterMinFee ?? 100);
      setOtherFees(0);
      setOtherFeesNote('');
      setPaymentStatus(PaymentStatus.UNPAID);
      setDueDate(`${period}-05`);
    }
  }, [open, editingRoom, defaultPropertyId, period, properties]);

  if (!open) return null;

  const selectedProp =
    properties.find((p) => p.id === propertyId) || properties[0];

  const preview = computeRoomBill({
    id: editingRoom?.id || 'preview',
    propertyId,
    period: editingRoom?.period || period,
    roomNumber: roomNumber || '101',
    tenantName: tenantName || '-',
    rent: Number(rent) || 0,
    elecPrev: Number(elecPrev) || 0,
    elecCurr: Number(elecCurr) || 0,
    elecRate: Number(elecRate) || 0,
    elecType,
    waterPrev: Number(waterPrev) || 0,
    waterCurr: Number(waterCurr) || 0,
    waterRate: Number(waterRate) || 0,
    waterType,
    waterMinFee: Number(waterMinFee) || 0,
    otherFees: Number(otherFees) || 0,
    otherFeesNote,
    paymentStatus,
    receiptNumber: '',
  });

  const handlePropertyChange = (newPropId: string) => {
    setPropertyId(newPropId);
    if (!editingRoom) {
      const prop = properties.find((p) => p.id === newPropId);
      if (prop) {
        setElecRate(prop.defaultElecRate);
        setElecType(prop.defaultElecType || ElecBillingType.PER_UNIT);
        setWaterRate(prop.defaultWaterRate);
        setWaterType(prop.defaultWaterType);
        setWaterMinFee(prop.defaultWaterMinFee);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomNumber.trim() || !propertyId) return;

    const targetPeriod = editingRoom?.period || period;
    const prefix = selectedProp?.receiptPrefix || 'DRM';
    const receiptNumber =
      editingRoom?.receiptNumber ||
      generateReceiptNumber(prefix, targetPeriod, roomNumber.trim());

    onSave({
      id: editingRoom?.id || `room-${Date.now()}`,
      propertyId,
      period: targetPeriod,
      roomNumber: roomNumber.trim(),
      tenantName: tenantName.trim() || 'ไม่ระบุชื่อผู้เช่า',
      tenantPhone: tenantPhone.trim() || undefined,
      rent: Number(rent) || 0,
      elecPrev: Number(elecPrev) || 0,
      elecCurr: Number(elecCurr) || 0,
      elecRate: Number(elecRate) || 0,
      elecType,
      waterPrev: Number(waterPrev) || 0,
      waterCurr: Number(waterCurr) || 0,
      waterRate: Number(waterRate) || 0,
      waterType,
      waterMinFee: Number(waterMinFee) || 0,
      otherFees: Number(otherFees) || 0,
      otherFeesNote: otherFeesNote.trim() || undefined,
      paymentStatus,
      paidAt:
        paymentStatus === PaymentStatus.PAID
          ? editingRoom?.paidAt || new Date().toISOString().slice(0, 10)
          : undefined,
      receiptNumber,
      dueDate,
    });
  };

  const inputCls =
    'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-teal-600 dark:focus:border-teal-500 focus:outline-none';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-black/70 p-2.5 sm:p-4 overflow-y-auto no-print"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl my-auto max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3.5 sm:py-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {editingRoom
              ? `แก้ไขข้อมูลห้อง ${editingRoom.roomNumber}`
              : 'เพิ่มห้องเช่าใหม่'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 text-sm">
          {/* Basic room & tenant */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                หอพัก
              </label>
              <select
                value={propertyId}
                onChange={(e) => handlePropertyChange(e.target.value)}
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
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                ค่าเช่าห้อง (บาท)
              </label>
              <input
                type="number"
                min={0}
                value={rent === 0 ? '' : rent}
                onChange={(e) =>
                  setRent(e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0))
                }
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
                placeholder="ชื่อ-นามสกุลผู้เช่า"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                เบอร์โทรผู้เช่า
              </label>
              <input
                type="text"
                value={tenantPhone}
                onChange={(e) => setTenantPhone(e.target.value)}
                placeholder="08x-xxx-xxxx"
                className={inputCls}
              />
            </div>
          </div>

          {/* Electricity */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-amber-50/30 dark:bg-amber-950/20 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <span className="text-xs font-semibold text-slate-800 dark:text-amber-200">
                ค่าไฟฟ้า (
                {elecType === ElecBillingType.FLAT_RATE
                  ? 'เหมาจ่ายรายเดือน'
                  : `หน่วยที่ใช้: ${formatNumber(preview.elecUnits)} หน่วย`}
                )
              </span>
              <span className="font-mono-num text-xs font-bold text-slate-900 dark:text-slate-100">
                รวมค่าไฟ: {formatBaht(preview.elecTotal)} บาท
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  ประเภทค่าไฟ
                </label>
                <select
                  value={elecType}
                  onChange={(e) =>
                    setElecType(e.target.value as ElecBillingType)
                  }
                  className={inputCls}
                >
                  <option value={ElecBillingType.PER_UNIT}>รายหน่วย</option>
                  <option value={ElecBillingType.FLAT_RATE}>เหมาจ่าย</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  มิเตอร์ไฟยกมา
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={elecType === ElecBillingType.FLAT_RATE}
                  value={elecPrev === 0 ? '' : elecPrev}
                  onChange={(e) =>
                    setElecPrev(
                      e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0)
                    )
                  }
                  className={`${inputCls} font-mono-num disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-400`}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  มิเตอร์ไฟปัจจุบัน
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={elecType === ElecBillingType.FLAT_RATE}
                  value={elecCurr === 0 ? '' : elecCurr}
                  onChange={(e) =>
                    setElecCurr(
                      e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0)
                    )
                  }
                  className={`${inputCls} font-mono-num disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-400`}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  {elecType === ElecBillingType.FLAT_RATE
                    ? 'ราคาเหมาจ่าย (บ.)'
                    : 'อัตราค่าไฟ/หน่วย'}
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={elecRate === 0 ? '' : elecRate}
                  onChange={(e) =>
                    setElecRate(
                      e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0)
                    )
                  }
                  className={`${inputCls} font-mono-num`}
                />
              </div>
            </div>
          </div>

          {/* Water */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-sky-50/30 dark:bg-sky-950/20 p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-slate-800 dark:text-sky-200">
                ค่าน้ำประปา (หน่วยที่ใช้:{' '}
                {waterType === WaterBillingType.FLAT_RATE
                  ? 'เหมาจ่าย'
                  : `${formatNumber(preview.waterUnits)} หน่วย`}
                )
              </span>
              <span className="font-mono-num text-xs font-bold text-slate-900 dark:text-slate-100">
                รวมค่าน้ำ: {formatBaht(preview.waterTotal)} บาท
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  ประเภทค่าน้ำ
                </label>
                <select
                  value={waterType}
                  onChange={(e) =>
                    setWaterType(e.target.value as WaterBillingType)
                  }
                  className={inputCls}
                >
                  <option value={WaterBillingType.PER_UNIT}>รายหน่วย</option>
                  <option value={WaterBillingType.FLAT_RATE}>เหมาจ่าย</option>
                  <option value={WaterBillingType.MINIMUM}>ขั้นต่ำ</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  มิเตอร์น้ำยกมา
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={waterType === WaterBillingType.FLAT_RATE}
                  value={waterPrev === 0 ? '' : waterPrev}
                  onChange={(e) =>
                    setWaterPrev(
                      e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0)
                    )
                  }
                  className={`${inputCls} font-mono-num disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-400`}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  มิเตอร์น้ำปัจจุบัน
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={waterType === WaterBillingType.FLAT_RATE}
                  value={waterCurr === 0 ? '' : waterCurr}
                  onChange={(e) =>
                    setWaterCurr(
                      e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0)
                    )
                  }
                  className={`${inputCls} font-mono-num disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-400`}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  {waterType === WaterBillingType.FLAT_RATE
                    ? 'ราคาเหมาจ่าย'
                    : 'อัตรา/หน่วย'}
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={waterRate === 0 ? '' : waterRate}
                  onChange={(e) =>
                    setWaterRate(
                      e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0)
                    )
                  }
                  className={`${inputCls} font-mono-num`}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  ขั้นต่ำ (บ.)
                </label>
                <input
                  type="number"
                  min={0}
                  step="10"
                  disabled={waterType !== WaterBillingType.MINIMUM}
                  value={waterMinFee === 0 ? '' : waterMinFee}
                  onChange={(e) =>
                    setWaterMinFee(
                      e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0)
                    )
                  }
                  className={`${inputCls} font-mono-num disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-400`}
                />
              </div>
            </div>
          </div>

          {/* Other fees & status */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                ค่าใช้จ่ายอื่น ๆ (บาท)
              </label>
              <input
                type="number"
                min={0}
                value={otherFees === 0 ? '' : otherFees}
                onChange={(e) =>
                  setOtherFees(
                    e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0)
                  )
                }
                className={`${inputCls} font-mono-num`}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                รายละเอียดค่าใช้จ่ายอื่น ๆ (แสดงในใบเสร็จ)
              </label>
              <input
                type="text"
                value={otherFeesNote}
                onChange={(e) => setOtherFeesNote(e.target.value)}
                placeholder="เช่น ค่าขยะ 50 + ที่จอดรถ 300 + อินเทอร์เน็ต 100"
                className={inputCls}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 px-3.5 py-3">
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                สถานะ:
              </span>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-900 p-1 flex-1 sm:flex-none">
                {[
                  { value: PaymentStatus.UNPAID, label: 'ยังไม่ชำระ' },
                  { value: PaymentStatus.PAID, label: 'ชำระแล้ว' },
                  { value: PaymentStatus.OVERDUE, label: 'ค้างชำระ' },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPaymentStatus(opt.value)}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      paymentStatus === opt.value
                        ? opt.value === PaymentStatus.PAID
                          ? 'bg-emerald-600 text-white'
                          : opt.value === PaymentStatus.OVERDUE
                          ? 'bg-red-600 text-white'
                          : 'bg-amber-500 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="text-right">
              <span className="text-xs text-slate-500 dark:text-slate-400 mr-2">
                ยอดรวมสุทธิ
              </span>
              <span className="font-mono-num text-lg font-bold text-teal-800 dark:text-teal-400">
                {formatBaht(preview.grandTotal)} บาท
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 dark:border-slate-800 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            className="rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-4 py-2 text-sm font-medium text-white whitespace-nowrap shrink-0"
          >
            {editingRoom ? 'บันทึกการแก้ไข' : 'เพิ่มห้องเช่า'}
          </button>
        </div>
      </form>
    </div>
  );
};
