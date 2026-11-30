import React, { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { ElecBillingType, Property, WaterBillingType } from '../types/dorm';

interface PropertyModalProps {
  open: boolean;
  editingProperty: Property | null;
  onSave: (property: Property) => void;
  onDelete?: (property: Property) => void;
  onClose: () => void;
}

export const PropertyModal: React.FC<PropertyModalProps> = ({
  open,
  editingProperty,
  onSave,
  onDelete,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [taxId, setTaxId] = useState('');
  const [bankInfo, setBankInfo] = useState('');
  const [receiverName, setReceiverName] = useState('');
  const [defaultElecRate, setDefaultElecRate] = useState(7);
  const [defaultElecType, setDefaultElecType] = useState<ElecBillingType>(
    ElecBillingType.PER_UNIT
  );
  const [defaultWaterRate, setDefaultWaterRate] = useState(18);
  const [defaultWaterType, setDefaultWaterType] = useState<WaterBillingType>(
    WaterBillingType.PER_UNIT
  );
  const [defaultWaterMinFee, setDefaultWaterMinFee] = useState(100);
  const [receiptPrefix, setReceiptPrefix] = useState('DRM');

  useEffect(() => {
    if (!open) return;
    if (editingProperty) {
      setName(editingProperty.name);
      setAddress(editingProperty.address);
      setPhone(editingProperty.phone);
      setTaxId(editingProperty.taxId || '');
      setBankInfo(editingProperty.bankInfo);
      setReceiverName(editingProperty.receiverName);
      setDefaultElecRate(editingProperty.defaultElecRate);
      setDefaultElecType(
        editingProperty.defaultElecType || ElecBillingType.PER_UNIT
      );
      setDefaultWaterRate(editingProperty.defaultWaterRate);
      setDefaultWaterType(editingProperty.defaultWaterType);
      setDefaultWaterMinFee(editingProperty.defaultWaterMinFee);
      setReceiptPrefix(editingProperty.receiptPrefix);
    } else {
      setName('');
      setAddress('');
      setPhone('');
      setTaxId('');
      setBankInfo('');
      setReceiverName('');
      setDefaultElecRate(7);
      setDefaultElecType(ElecBillingType.PER_UNIT);
      setDefaultWaterRate(18);
      setDefaultWaterType(WaterBillingType.PER_UNIT);
      setDefaultWaterMinFee(100);
      setReceiptPrefix('DRM');
    }
  }, [open, editingProperty]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    onSave({
      id: editingProperty?.id || `prop-${Date.now()}`,
      name: name.trim(),
      address: address.trim() || '-',
      phone: phone.trim() || '-',
      taxId: taxId.trim() || undefined,
      bankInfo: bankInfo.trim() || 'ติดต่อสำนักงานหอพักเพื่อชำระเงิน',
      receiverName: receiverName.trim() || 'ผู้จัดการหอพัก',
      defaultElecRate: Number(defaultElecRate) || 0,
      defaultElecType,
      defaultWaterRate: Number(defaultWaterRate) || 0,
      defaultWaterType,
      defaultWaterMinFee: Number(defaultWaterMinFee) || 0,
      receiptPrefix: (receiptPrefix.trim() || 'DRM').toUpperCase(),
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
        className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl my-auto max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3.5 sm:py-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {editingProperty ? 'แก้ไขข้อมูลหอพัก' : 'เพิ่มหอพักใหม่'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                ชื่อหอพัก / อาคาร *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="เช่น หอพักสุขสบาย (ตึก B)"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                อักษรย่อเลขใบเสร็จ
              </label>
              <input
                type="text"
                maxLength={6}
                value={receiptPrefix}
                onChange={(e) => setReceiptPrefix(e.target.value)}
                placeholder="SKA"
                className={`${inputCls} font-mono-num uppercase`}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              ที่อยู่ (แสดงบนหัวใบเสร็จ)
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="บ้านเลขที่ ถนน แขวง/ตำบล เขต/อำเภอ จังหวัด"
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                เบอร์โทรติดต่อ
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="081-xxx-xxxx"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                ชื่อผู้รับเงินบนใบเสร็จ
              </label>
              <input
                type="text"
                value={receiverName}
                onChange={(e) => setReceiverName(e.target.value)}
                placeholder="ชื่อ-นามสกุล ผู้ดูแล"
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                เลขประจำตัวผู้เสียภาษี (ถ้ามี)
              </label>
              <input
                type="text"
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
                className={`${inputCls} font-mono-num`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                ช่องทางโอนเงิน / พร้อมเพย์
              </label>
              <input
                type="text"
                value={bankInfo}
                onChange={(e) => setBankInfo(e.target.value)}
                placeholder="ธนาคาร เลขบัญชี ชื่อบัญชี"
                className={inputCls}
              />
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-3">
              ค่าเริ่มต้นอัตราค่าสาธารณูปโภค (สำหรับห้องที่เพิ่มใหม่)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  ประเภทค่าไฟ
                </label>
                <select
                  value={defaultElecType}
                  onChange={(e) =>
                    setDefaultElecType(e.target.value as ElecBillingType)
                  }
                  className={inputCls}
                >
                  <option value={ElecBillingType.PER_UNIT}>รายหน่วย</option>
                  <option value={ElecBillingType.FLAT_RATE}>เหมาจ่าย</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  {defaultElecType === ElecBillingType.FLAT_RATE
                    ? 'เหมาจ่ายค่าไฟ (บ.)'
                    : 'ค่าไฟ/หน่วย (บ.)'}
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={defaultElecRate === 0 ? '' : defaultElecRate}
                  onChange={(e) =>
                    setDefaultElecRate(
                      e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0)
                    )
                  }
                  className={`${inputCls} font-mono-num`}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  ประเภทค่าน้ำ
                </label>
                <select
                  value={defaultWaterType}
                  onChange={(e) =>
                    setDefaultWaterType(e.target.value as WaterBillingType)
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
                  {defaultWaterType === WaterBillingType.FLAT_RATE
                    ? 'เหมาจ่ายค่าน้ำ (บ.)'
                    : 'ค่าน้ำ/หน่วย (บ.)'}
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={defaultWaterRate === 0 ? '' : defaultWaterRate}
                  onChange={(e) =>
                    setDefaultWaterRate(
                      e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0)
                    )
                  }
                  className={`${inputCls} font-mono-num`}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  ค่าน้ำขั้นต่ำ (บ.)
                </label>
                <input
                  type="number"
                  min={0}
                  step="10"
                  disabled={defaultWaterType !== WaterBillingType.MINIMUM}
                  value={defaultWaterMinFee === 0 ? '' : defaultWaterMinFee}
                  onChange={(e) =>
                    setDefaultWaterMinFee(
                      e.target.value === '' ? 0 : Math.max(0, Number(e.target.value) || 0)
                    )
                  }
                  className={`${inputCls} font-mono-num disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-400 dark:disabled:text-slate-600`}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-4">
          {editingProperty && onDelete ? (
            <button
              type="button"
              onClick={() => onDelete(editingProperty)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/80 bg-red-50 dark:bg-red-950/40 px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/50 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>ลบหอพักนี้</span>
            </button>
          ) : (
            <div />
          )}
          <div className="flex items-center gap-2.5 ml-auto">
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
              {editingProperty ? 'บันทึกการแก้ไข' : 'สร้างหอพัก'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
