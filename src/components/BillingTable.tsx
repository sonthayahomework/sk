import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Edit3,
  FileText,
  GripVertical,
  History,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import {
  ComputedRoomBill,
  ElecBillingType,
  PaymentStatus,
  Property,
  RoomBill,
  WaterBillingType,
} from '../types/dorm';
import { formatBaht, formatNumber } from '../utils/calculations';

interface BillingTableProps {
  rooms: ComputedRoomBill[];
  properties: Property[];
  showPropertyCol: boolean;
  onUpdateRoom: (roomId: string, patch: Partial<RoomBill>) => void;
  onBulkUpdateStatus: (roomIds: string[], status: PaymentStatus) => void;
  onEditRoomModal: (room: RoomBill) => void;
  onDeleteRoom: (room: RoomBill) => void;
  onOpenReceipt: (room: ComputedRoomBill) => void;
  onOpenArrearsView: () => void;
}

const STATUS_OPTIONS: {
  value: PaymentStatus;
  shortLabel: string;
  fullLabel: string;
  activeClass: string;
}[] = [
  {
    value: PaymentStatus.UNPAID,
    shortLabel: 'รอจ่าย',
    fullLabel: 'ยังไม่ชำระ',
    activeClass:
      'bg-amber-500/20 dark:bg-amber-500/25 text-amber-800 dark:text-amber-200 border-amber-400 dark:border-amber-600 font-semibold',
  },
  {
    value: PaymentStatus.PAID,
    shortLabel: 'จ่ายแล้ว',
    fullLabel: 'ชำระแล้ว',
    activeClass:
      'bg-emerald-500/20 dark:bg-emerald-500/25 text-emerald-800 dark:text-emerald-200 border-emerald-500 dark:border-emerald-600 font-semibold',
  },
  {
    value: PaymentStatus.OVERDUE,
    shortLabel: 'ค้าง',
    fullLabel: 'ค้างชำระ',
    activeClass:
      'bg-red-500/20 dark:bg-red-500/25 text-red-800 dark:text-red-200 border-red-400 dark:border-red-600 font-semibold',
  },
];

export const BillingTable: React.FC<BillingTableProps> = ({
  rooms,
  properties,
  showPropertyCol,
  onUpdateRoom,
  onBulkUpdateStatus,
  onEditRoomModal,
  onDeleteRoom,
  onOpenReceipt,
  onOpenArrearsView,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isReorderMode, setIsReorderMode] = useState(false);
  const [draggedRoomId, setDraggedRoomId] = useState<string | null>(null);
  const [dragOverRoomId, setDragOverRoomId] = useState<string | null>(null);
  const propMap = useMemo(
    () => new Map(properties.map((p) => [p.id, p])),
    [properties]
  );

  const sortedRooms = useMemo(() => {
    const floorRank = (s: string) => {
      if (s.includes('ชั้นล่าง')) return 0;
      if (s.includes('ชั้นบน')) return 1;
      return 2;
    };
    return [...rooms].sort((a, b) => {
      const aOrder = a.sortOrder;
      const bOrder = b.sortOrder;
      if (aOrder !== undefined && bOrder !== undefined && aOrder !== bOrder) {
        return aOrder - bOrder;
      }
      if (aOrder !== undefined && bOrder === undefined) return -1;
      if (aOrder === undefined && bOrder !== undefined) return 1;
      const rankDiff = floorRank(a.roomNumber) - floorRank(b.roomNumber);
      if (rankDiff !== 0) return rankDiff;
      return a.roomNumber.localeCompare(b.roomNumber, 'th', { numeric: true });
    });
  }, [rooms]);

  const commitOrder = (nextList: ComputedRoomBill[]) => {
    nextList.forEach((room, idx) => {
      if (room.sortOrder !== idx) {
        onUpdateRoom(room.id, { sortOrder: idx });
      }
    });
  };

  const moveRoomByOffset = (roomId: string, offset: number) => {
    const idx = sortedRooms.findIndex((r) => r.id === roomId);
    if (idx === -1) return;
    const targetIdx = idx + offset;
    if (targetIdx < 0 || targetIdx >= sortedRooms.length) return;
    const next = [...sortedRooms];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    commitOrder(next);
  };

  const handleDropOnRoom = (targetRoomId: string, sourceIdOverride?: string) => {
    const sourceId = sourceIdOverride || draggedRoomId;
    if (!sourceId || sourceId === targetRoomId) {
      setDraggedRoomId(null);
      setDragOverRoomId(null);
      return;
    }
    const fromIdx = sortedRooms.findIndex((r) => r.id === sourceId);
    const toIdx = sortedRooms.findIndex((r) => r.id === targetRoomId);
    if (fromIdx !== -1 && toIdx !== -1) {
      const next = [...sortedRooms];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      commitOrder(next);
    }
    setDraggedRoomId(null);
    setDragOverRoomId(null);
  };

  const resetRoomOrder = () => {
    rooms.forEach((room) => {
      if (room.sortOrder !== undefined) {
        onUpdateRoom(room.id, { sortOrder: undefined });
      }
    });
  };

  const visibleIdSet = useMemo(() => new Set(rooms.map((r) => r.id)), [rooms]);
  const activeSelectedIds = useMemo(
    () => selectedIds.filter((id) => visibleIdSet.has(id)),
    [selectedIds, visibleIdSet]
  );
  const allSelected =
    rooms.length > 0 && activeSelectedIds.length === rooms.length;

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(rooms.map((r) => r.id));
    }
  };

  const toggleSelectOne = (roomId: string) => {
    setSelectedIds((prev) =>
      prev.includes(roomId)
        ? prev.filter((id) => id !== roomId)
        : [...prev, roomId]
    );
  };

  const handleStatusChange = (roomId: string, status: PaymentStatus) => {
    onUpdateRoom(roomId, {
      paymentStatus: status,
      paidAt:
        status === PaymentStatus.PAID
          ? new Date().toISOString().slice(0, 10)
          : undefined,
    });
  };

  const numInputVal = (val: number): number | '' => (val === 0 ? '' : val);

  const handleNumChange = (
    roomId: string,
    field: keyof RoomBill,
    raw: string
  ) => {
    const val = raw === '' ? 0 : Number(raw);
    if (!Number.isNaN(val) && val >= 0) {
      onUpdateRoom(roomId, { [field]: val } as Partial<RoomBill>);
    }
  };

  const handleBulkStatus = (status: PaymentStatus) => {
    if (activeSelectedIds.length === 0) return;
    onBulkUpdateStatus(activeSelectedIds, status);
    setSelectedIds([]);
  };

  if (rooms.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-14 text-center">
        <p className="text-base font-medium text-slate-900 dark:text-slate-100">
          ยังไม่มีรายการห้องเช่าในงวดเดือนที่เลือก
        </p>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          คลิกปุ่ม "เพิ่มห้องเช่า" ด้านบน หรือใช้ "ยกยอดมิเตอร์จากเดือนก่อน" เพื่อเริ่มต้นคำนวณค่าห้อง
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Room Position Reorder Bar */}
      {rooms.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            {isReorderMode ? (
              <span className="font-medium text-teal-700 dark:text-teal-300">
                โหมดจัดลำดับห้อง: ลากแถวเพื่อเลื่อนตำแหน่ง หรือกดปุ่ม ▲/▼
              </span>
            ) : (
              <span>แสดง {sortedRooms.length} ห้อง</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isReorderMode && (
              <button
                type="button"
                onClick={resetRoomOrder}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                รีเซ็ตลำดับ
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setIsReorderMode((v) => !v);
                setDraggedRoomId(null);
                setDragOverRoomId(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                isReorderMode
                  ? 'border-teal-600 bg-teal-600 text-white hover:bg-teal-700'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              {isReorderMode ? 'เสร็จสิ้น' : 'จัดลำดับห้อง'}
            </button>
          </div>
        </div>
      )}

      {/* Contextual Bulk Status Action Bar */}
      {activeSelectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-teal-300 dark:border-teal-800 bg-teal-50/90 dark:bg-teal-950/60 px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-teal-900 dark:text-teal-200">
            <CheckSquare className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
            <span>เลือกอยู่ {activeSelectedIds.length} ห้อง — ปรับสถานะเป็น:</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleBulkStatus(PaymentStatus.PAID)}
              className="rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0"
            >
              ชำระแล้ว
            </button>
            <button
              type="button"
              onClick={() => handleBulkStatus(PaymentStatus.UNPAID)}
              className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-500 hover:bg-amber-600 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0"
            >
              ยังไม่ชำระ
            </button>
            <button
              type="button"
              onClick={() => handleBulkStatus(PaymentStatus.OVERDUE)}
              className="rounded-lg border border-red-300 dark:border-red-700 bg-red-600 hover:bg-red-700 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0"
            >
              ค้างชำระ
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              ยกเลิก
            </button>
          </div>
        </div>
      )}

      {/* Mobile / Small Screen Card View (< md) */}
      <div className="md:hidden space-y-3">
        <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5">
          <button
            type="button"
            onClick={toggleSelectAll}
            className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            {allSelected ? (
              <CheckSquare className="h-4 w-4 text-teal-600 dark:text-teal-400" />
            ) : (
              <Square className="h-4 w-4 text-slate-400" />
            )}
            <span>{allSelected ? 'ยกเลิกเลือกทั้งหมด' : `เลือกทั้งหมด (${rooms.length} ห้อง)`}</span>
          </button>
          <span className="font-mono-num text-xs font-bold text-teal-800 dark:text-teal-300">
            รวม ฿{formatBaht(rooms.reduce((s, r) => s + r.totalWithArrears, 0))}
          </span>
        </div>

        {sortedRooms.map((room, roomIdx) => {
          const prop = propMap.get(room.propertyId);
          const elecType = room.elecType || ElecBillingType.PER_UNIT;
          const isFlatElec = elecType === ElecBillingType.FLAT_RATE;
          const isFlatWater = room.waterType === WaterBillingType.FLAT_RATE;
          const isSelected = activeSelectedIds.includes(room.id);
          const isDragOver = isReorderMode && dragOverRoomId === room.id;

          return (
            <div
              key={room.id}
              draggable={isReorderMode}
              onDragStart={(e) => {
                if (!isReorderMode) return;
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', room.id);
                setDraggedRoomId(room.id);
              }}
              onDragOver={(e) => {
                if (!isReorderMode) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverRoomId !== room.id) setDragOverRoomId(room.id);
              }}
              onDrop={(e) => {
                if (!isReorderMode) return;
                e.preventDefault();
                const sourceId = e.dataTransfer.getData('text/plain');
                handleDropOnRoom(room.id, sourceId);
              }}
              onDragEnd={() => {
                setDraggedRoomId(null);
                setDragOverRoomId(null);
              }}
              className={`rounded-xl border bg-white dark:bg-slate-900 p-3.5 space-y-3 transition-colors ${
                isDragOver
                  ? 'border-teal-500 ring-2 ring-teal-500/40 bg-teal-50/40 dark:bg-teal-950/30'
                  : isSelected
                  ? 'border-teal-500 dark:border-teal-500 ring-1 ring-teal-500/30'
                  : 'border-slate-200 dark:border-slate-800'
              } ${isReorderMode ? 'cursor-grab active:cursor-grabbing' : ''}`}
            >
              {/* Card Header: Checkbox, Room Number, Property, Total */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  {isReorderMode ? (
                    <div className="flex items-center gap-1 mt-0.5">
                      <GripVertical className="h-4 w-4 text-slate-400 shrink-0" />
                      <button
                        type="button"
                        onClick={() => moveRoomByOffset(room.id, -1)}
                        disabled={roomIdx === 0}
                        className="rounded p-0.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                        aria-label={`เลื่อนห้อง ${room.roomNumber} ขึ้น`}
                      >
                        <ChevronUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveRoomByOffset(room.id, 1)}
                        disabled={roomIdx === sortedRooms.length - 1}
                        className="rounded p-0.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                        aria-label={`เลื่อนห้อง ${room.roomNumber} ลง`}
                      >
                        <ChevronDown className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleSelectOne(room.id)}
                      className="mt-0.5 rounded p-0.5 text-slate-400 hover:text-teal-600"
                      aria-label={`เลือกห้อง ${room.roomNumber}`}
                    >
                      {isSelected ? (
                        <CheckSquare className="h-5 w-5 text-teal-600 dark:text-teal-400" />
                      ) : (
                        <Square className="h-5 w-5" />
                      )}
                    </button>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-base font-bold text-slate-900 dark:text-slate-100">
                        ห้อง {room.roomNumber}
                      </span>
                      {showPropertyCol && prop && (
                        <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          · {prop.name}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    รวมทั้งสิ้น
                  </div>
                  <div className="font-mono-num text-base font-bold text-teal-700 dark:text-teal-300">
                    ฿{formatBaht(room.totalWithArrears)}
                  </div>
                </div>
              </div>

              {/* 1-Tap Payment Status Segmented Control */}
              <div
                className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 dark:bg-slate-950 p-1"
                role="group"
                aria-label={`ปรับสถานะห้อง ${room.roomNumber}`}
              >
                {STATUS_OPTIONS.map((opt) => {
                  const isActive = room.paymentStatus === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => handleStatusChange(room.id, opt.value)}
                      className={`min-h-[38px] rounded-md border px-1.5 py-1.5 text-xs transition-all whitespace-nowrap ${
                        isActive
                          ? opt.activeClass
                          : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {opt.fullLabel}
                    </button>
                  );
                })}
              </div>

              {/* Tenant Name & Room Rent */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    ชื่อผู้เช่า
                  </label>
                  <input
                    type="text"
                    value={room.tenantName}
                    onChange={(e) =>
                      onUpdateRoom(room.id, { tenantName: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    ค่าเช่าห้อง (บ.)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={numInputVal(room.rent)}
                    onChange={(e) => handleNumChange(room.id, 'rent', e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-right font-mono-num text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Electricity Section */}
              <div className="rounded-lg border border-amber-200/70 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20 p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                      ค่าไฟ
                    </span>
                    <select
                      value={elecType}
                      onChange={(e) =>
                        onUpdateRoom(room.id, {
                          elecType: e.target.value as ElecBillingType,
                        })
                      }
                      aria-label={`ประเภทค่าไฟห้อง ${room.roomNumber}`}
                      className="rounded border border-amber-300/80 dark:border-amber-800 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] text-slate-800 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                    >
                      <option value={ElecBillingType.PER_UNIT}>รายหน่วย</option>
                      <option value={ElecBillingType.FLAT_RATE}>เหมาจ่าย</option>
                    </select>
                    {room.hasElecAnomaly && (
                      <span
                        title="มิเตอร์ไฟปัจจุบันน้อยกว่ามิเตอร์ยกมา"
                        className="text-red-600 dark:text-red-400"
                      >
                        <AlertCircle className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>
                  <span className="font-mono-num text-xs font-bold text-slate-900 dark:text-amber-200">
                    {isFlatElec
                      ? `เหมา ${formatBaht(room.elecTotal)} บ.`
                      : `${formatNumber(room.elecUnits)} หน่วย = ฿${formatBaht(room.elecTotal)}`}
                  </span>
                </div>

                {isFlatElec ? (
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      ค่าไฟเหมาจ่ายรายเดือน (บาท)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={numInputVal(room.elecRate)}
                      onChange={(e) =>
                        handleNumChange(room.id, 'elecRate', e.target.value)
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right font-mono-num text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        ไฟเดิม
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={numInputVal(room.elecPrev)}
                        onChange={(e) =>
                          handleNumChange(room.id, 'elecPrev', e.target.value)
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-2 text-right font-mono-num text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        ไฟใหม่
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={numInputVal(room.elecCurr)}
                        onChange={(e) =>
                          handleNumChange(room.id, 'elecCurr', e.target.value)
                        }
                        className={`w-full rounded-lg border px-2 py-2 text-right font-mono-num text-xs focus:outline-none ${
                          room.hasElecAnomaly
                            ? 'border-red-400 dark:border-red-700 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-teal-600'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        บ./หน่วย
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        value={numInputVal(room.elecRate)}
                        onChange={(e) =>
                          handleNumChange(room.id, 'elecRate', e.target.value)
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-2 text-right font-mono-num text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Water Section */}
              <div className="rounded-lg border border-sky-200/70 dark:border-sky-900/50 bg-sky-50/40 dark:bg-sky-950/20 p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-sky-900 dark:text-sky-200">
                      ค่าน้ำ
                    </span>
                    <select
                      value={room.waterType}
                      onChange={(e) =>
                        onUpdateRoom(room.id, {
                          waterType: e.target.value as WaterBillingType,
                        })
                      }
                      aria-label={`ประเภทค่าน้ำห้อง ${room.roomNumber}`}
                      className="rounded border border-sky-300/80 dark:border-sky-800 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] text-slate-800 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                    >
                      <option value={WaterBillingType.PER_UNIT}>รายหน่วย</option>
                      <option value={WaterBillingType.FLAT_RATE}>เหมาจ่าย</option>
                      <option value={WaterBillingType.MINIMUM}>ขั้นต่ำ</option>
                    </select>
                    {room.hasWaterAnomaly && (
                      <span
                        title="มิเตอร์น้ำปัจจุบันน้อยกว่ามิเตอร์ยกมา"
                        className="text-red-600 dark:text-red-400"
                      >
                        <AlertCircle className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>
                  <span className="font-mono-num text-xs font-bold text-slate-900 dark:text-sky-200">
                    {isFlatWater
                      ? `เหมา ${formatBaht(room.waterTotal)} บ.`
                      : `${formatNumber(room.waterUnits)} หน่วย = ฿${formatBaht(room.waterTotal)}`}
                  </span>
                </div>

                {isFlatWater ? (
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      ค่าน้ำเหมาจ่ายรายเดือน (บาท)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={numInputVal(room.waterRate)}
                      onChange={(e) =>
                        handleNumChange(room.id, 'waterRate', e.target.value)
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right font-mono-num text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        น้ำเดิม
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={numInputVal(room.waterPrev)}
                        onChange={(e) =>
                          handleNumChange(room.id, 'waterPrev', e.target.value)
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-2 text-right font-mono-num text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        น้ำใหม่
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={numInputVal(room.waterCurr)}
                        onChange={(e) =>
                          handleNumChange(room.id, 'waterCurr', e.target.value)
                        }
                        className={`w-full rounded-lg border px-2 py-2 text-right font-mono-num text-xs focus:outline-none ${
                          room.hasWaterAnomaly
                            ? 'border-red-400 dark:border-red-700 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-teal-600'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        บ./หน่วย
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="1"
                        value={numInputVal(room.waterRate)}
                        onChange={(e) =>
                          handleNumChange(room.id, 'waterRate', e.target.value)
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-2 text-right font-mono-num text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Other Fees & Arrears Summary */}
              <div className="grid grid-cols-2 gap-2.5 items-end">
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    ค่าใช้จ่ายอื่น ๆ (บ.)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={numInputVal(room.otherFees)}
                    onChange={(e) =>
                      handleNumChange(room.id, 'otherFees', e.target.value)
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-right font-mono-num text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    ยอดเดือนนี้: ฿{formatBaht(room.grandTotal)}
                  </div>
                  {room.priorArrearsTotal > 0 ? (
                    <button
                      type="button"
                      onClick={onOpenArrearsView}
                      className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400 hover:underline"
                    >
                      <History className="h-3.5 w-3.5" />
                      <span>
                        ค้างเก่า ฿{formatBaht(room.priorArrearsTotal)} (
                        {room.priorArrears.length} ด.)
                      </span>
                    </button>
                  ) : (
                    <div className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                      ไม่มีค้างเก่า
                    </div>
                  )}
                </div>
              </div>

              {/* Touch-Friendly Actions */}
              <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onOpenReceipt(room)}
                  className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-3 py-2 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/60 whitespace-nowrap"
                >
                  <FileText className="h-4 w-4" />
                  <span>ใบเสร็จ / PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => onEditRoomModal(room)}
                  className="min-h-[40px] min-w-[44px] inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  <Edit3 className="h-4 w-4" />
                  <span>แก้ไข</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteRoom(room)}
                  className="min-h-[40px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-600 dark:hover:text-red-400"
                  aria-label={`ลบห้อง ${room.roomNumber}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop Spreadsheet Table (>= md) */}
      <div className="hidden md:block rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 text-slate-600 dark:text-slate-300 font-semibold">
                <th className="px-3 py-3 text-center w-10">
                  <button
                    type="button"
                    onClick={toggleSelectAll}
                    className="inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-teal-600 dark:hover:text-teal-400"
                    title={allSelected ? 'ยกเลิกเลือกทั้งหมด' : 'เลือกทั้งหมด'}
                    aria-label="เลือกห้องทั้งหมด"
                  >
                    {allSelected ? (
                      <CheckSquare className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                    ) : (
                      <Square className="h-4 w-4" />
                    )}
                  </button>
                </th>
                {showPropertyCol && (
                  <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-950 px-3 py-3 whitespace-nowrap border-r border-slate-200 dark:border-slate-800">
                    หอพัก
                  </th>
                )}
                <th className="px-3 py-3 whitespace-nowrap">เลขห้อง</th>
                <th className="px-3 py-3 whitespace-nowrap min-w-[140px]">ชื่อผู้เช่า</th>
                <th className="px-3 py-3 whitespace-nowrap text-right">ค่าเช่าห้อง</th>
                {/* Electricity group */}
                <th className="px-2.5 py-3 whitespace-nowrap text-right bg-amber-50/50 dark:bg-amber-950/25 border-l border-slate-200 dark:border-slate-800">
                  มิเตอร์ไฟยกมา
                </th>
                <th className="px-2.5 py-3 whitespace-nowrap text-right bg-amber-50/50 dark:bg-amber-950/25">
                  มิเตอร์ไฟปัจจุบัน
                </th>
                <th className="px-2.5 py-3 whitespace-nowrap text-right bg-amber-50/50 dark:bg-amber-950/25">
                  หน่วยไฟที่ใช้
                </th>
                <th className="px-2.5 py-3 whitespace-nowrap text-right bg-amber-50/50 dark:bg-amber-950/25">
                  อัตราค่าไฟ/หน่วย
                </th>
                <th className="px-2.5 py-3 whitespace-nowrap bg-amber-50/50 dark:bg-amber-950/25">
                  ประเภทค่าไฟ
                </th>
                <th className="px-3 py-3 whitespace-nowrap text-right bg-amber-50/70 dark:bg-amber-950/40 font-semibold text-slate-800 dark:text-amber-200 border-r border-slate-200 dark:border-slate-800">
                  รวมค่าไฟ
                </th>
                {/* Water group */}
                <th className="px-2.5 py-3 whitespace-nowrap text-right bg-sky-50/50 dark:bg-sky-950/25">
                  มิเตอร์น้ำยกมา
                </th>
                <th className="px-2.5 py-3 whitespace-nowrap text-right bg-sky-50/50 dark:bg-sky-950/25">
                  มิเตอร์น้ำปัจจุบัน
                </th>
                <th className="px-2.5 py-3 whitespace-nowrap text-right bg-sky-50/50 dark:bg-sky-950/25">
                  หน่วยน้ำที่ใช้
                </th>
                <th className="px-2.5 py-3 whitespace-nowrap text-right bg-sky-50/50 dark:bg-sky-950/25">
                  อัตราค่าน้ำ/หน่วย
                </th>
                <th className="px-2.5 py-3 whitespace-nowrap bg-sky-50/50 dark:bg-sky-950/25">
                  ประเภทค่าน้ำ
                </th>
                <th className="px-3 py-3 whitespace-nowrap text-right bg-sky-50/70 dark:bg-sky-950/40 font-semibold text-slate-800 dark:text-sky-200 border-r border-slate-200 dark:border-slate-800">
                  รวมค่าน้ำ
                </th>
                {/* Other & Totals */}
                <th className="px-3 py-3 whitespace-nowrap text-right">ค่าใช้จ่ายอื่น ๆ</th>
                <th className="px-3 py-3 whitespace-nowrap text-right font-semibold text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-950/60">
                  ยอดเดือนนี้
                </th>
                <th className="px-3 py-3 whitespace-nowrap text-right text-amber-800 dark:text-amber-300 bg-amber-50/40 dark:bg-amber-950/20">
                  ค้างยกมา (หลายเดือน)
                </th>
                <th className="px-3 py-3 whitespace-nowrap text-right font-semibold text-teal-800 dark:text-teal-300 bg-slate-50 dark:bg-slate-950/60">
                  รวมทั้งสิ้น
                </th>
                <th className="px-3 py-3 whitespace-nowrap text-center">ปรับสถานะ (คลิกเดียว)</th>
                <th className="px-3 py-3 whitespace-nowrap text-center">ระบบใบเสร็จ / จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {sortedRooms.map((room, roomIdx) => {
                const prop = propMap.get(room.propertyId);
                const elecType = room.elecType || ElecBillingType.PER_UNIT;
                const isFlatElec = elecType === ElecBillingType.FLAT_RATE;
                const isFlatWater = room.waterType === WaterBillingType.FLAT_RATE;
                const isSelected = activeSelectedIds.includes(room.id);
                const isDragOver = isReorderMode && dragOverRoomId === room.id;

                return (
                  <tr
                    key={room.id}
                    draggable={isReorderMode}
                    onDragStart={(e) => {
                      if (!isReorderMode) return;
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', room.id);
                      setDraggedRoomId(room.id);
                    }}
                    onDragOver={(e) => {
                      if (!isReorderMode) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverRoomId !== room.id) setDragOverRoomId(room.id);
                    }}
                    onDrop={(e) => {
                      if (!isReorderMode) return;
                      e.preventDefault();
                      const sourceId = e.dataTransfer.getData('text/plain');
                      handleDropOnRoom(room.id, sourceId);
                    }}
                    onDragEnd={() => {
                      setDraggedRoomId(null);
                      setDragOverRoomId(null);
                    }}
                    className={`transition-colors ${
                      isDragOver
                        ? 'bg-teal-100/70 dark:bg-teal-900/40 ring-2 ring-inset ring-teal-500'
                        : isSelected
                        ? 'bg-teal-50/50 dark:bg-teal-950/25'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                    } ${isReorderMode ? 'cursor-grab active:cursor-grabbing' : ''}`}
                  >
                    <td className="px-3 py-2.5 text-center">
                      {isReorderMode ? (
                        <div className="inline-flex items-center gap-0.5">
                          <GripVertical className="h-4 w-4 text-slate-400 shrink-0" />
                          <button
                            type="button"
                            onClick={() => moveRoomByOffset(room.id, -1)}
                            disabled={roomIdx === 0}
                            className="rounded p-0.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30"
                            aria-label={`เลื่อนห้อง ${room.roomNumber} ขึ้น`}
                          >
                            <ChevronUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveRoomByOffset(room.id, 1)}
                            disabled={roomIdx === sortedRooms.length - 1}
                            className="rounded p-0.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30"
                            aria-label={`เลื่อนห้อง ${room.roomNumber} ลง`}
                          >
                            <ChevronDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => toggleSelectOne(room.id)}
                          className="inline-flex items-center justify-center text-slate-400 hover:text-teal-600 dark:hover:text-teal-400"
                          aria-label={`เลือกห้อง ${room.roomNumber}`}
                        >
                          {isSelected ? (
                            <CheckSquare className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                          ) : (
                            <Square className="h-4 w-4" />
                          )}
                        </button>
                      )}
                    </td>
                    {showPropertyCol && (
                      <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-3 py-2.5 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap border-r border-slate-200 dark:border-slate-800">
                        <span className="block max-w-[140px] truncate" title={prop?.name}>
                          {prop?.name || '-'}
                        </span>
                      </td>
                    )}
                    <td className="px-3 py-2.5 font-mono-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {room.roomNumber}
                    </td>
                    <td className="px-3 py-2.5 text-slate-800 dark:text-slate-200">
                      <input
                        type="text"
                        value={room.tenantName}
                        onChange={(e) =>
                          onUpdateRoom(room.id, { tenantName: e.target.value })
                        }
                        aria-label={`ชื่อผู้เช่าห้อง ${room.roomNumber}`}
                        className="w-full min-w-[120px] rounded border border-transparent bg-transparent px-1.5 py-1 text-xs text-slate-900 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700 focus:border-teal-600 dark:focus:border-teal-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
                      />
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      <input
                        type="number"
                        min={0}
                        step="1"
                        value={numInputVal(room.rent)}
                        onChange={(e) => handleNumChange(room.id, 'rent', e.target.value)}
                        aria-label={`ค่าเช่าห้อง ${room.roomNumber}`}
                        className="w-20 rounded border border-transparent bg-transparent px-1.5 py-1 text-right font-mono-num text-xs text-slate-900 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700 focus:border-teal-600 dark:focus:border-teal-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
                      />
                    </td>

                    {/* Electricity */}
                    <td className="px-1.5 py-2.5 text-right bg-amber-50/20 dark:bg-amber-950/10 border-l border-slate-200 dark:border-slate-800">
                      <input
                        type="number"
                        min={0}
                        disabled={isFlatElec}
                        value={numInputVal(room.elecPrev)}
                        onChange={(e) => handleNumChange(room.id, 'elecPrev', e.target.value)}
                        aria-label={`มิเตอร์ไฟยกมาห้อง ${room.roomNumber}`}
                        className="w-20 rounded border border-transparent bg-transparent px-1.5 py-1 text-right font-mono-num text-xs text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700 focus:border-teal-600 dark:focus:border-teal-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none disabled:opacity-40"
                      />
                    </td>
                    <td className="px-1.5 py-2.5 text-right bg-amber-50/20 dark:bg-amber-950/10">
                      <div className="flex items-center justify-end gap-1">
                        {room.hasElecAnomaly && (
                          <span
                            title="มิเตอร์ปัจจุบันน้อยกว่ามิเตอร์ยกมา"
                            className="text-red-600 dark:text-red-400"
                          >
                            <AlertCircle className="h-3.5 w-3.5" />
                          </span>
                        )}
                        <input
                          type="number"
                          min={0}
                          disabled={isFlatElec}
                          value={numInputVal(room.elecCurr)}
                          onChange={(e) => handleNumChange(room.id, 'elecCurr', e.target.value)}
                          aria-label={`มิเตอร์ไฟปัจจุบันห้อง ${room.roomNumber}`}
                          className={`w-20 rounded border px-1.5 py-1 text-right font-mono-num text-xs focus:bg-white dark:focus:bg-slate-800 focus:outline-none disabled:opacity-40 ${
                            room.hasElecAnomaly
                              ? 'border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                              : 'border-transparent bg-transparent text-slate-900 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700 focus:border-teal-600 dark:focus:border-teal-500'
                          }`}
                        />
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5 text-right font-mono-num text-slate-700 dark:text-slate-300 bg-amber-50/20 dark:bg-amber-950/10 whitespace-nowrap">
                      {isFlatElec ? '-' : room.elecUnits === 0 ? '' : formatNumber(room.elecUnits)}
                    </td>
                    <td className="px-1.5 py-2.5 text-right bg-amber-50/20 dark:bg-amber-950/10">
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        value={numInputVal(room.elecRate)}
                        onChange={(e) => handleNumChange(room.id, 'elecRate', e.target.value)}
                        aria-label={`อัตราค่าไฟห้อง ${room.roomNumber}`}
                        className="w-16 rounded border border-transparent bg-transparent px-1.5 py-1 text-right font-mono-num text-xs text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700 focus:border-teal-600 dark:focus:border-teal-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
                      />
                    </td>
                    <td className="px-1.5 py-2.5 bg-amber-50/20 dark:bg-amber-950/10">
                      <select
                        value={elecType}
                        onChange={(e) =>
                          onUpdateRoom(room.id, {
                            elecType: e.target.value as ElecBillingType,
                          })
                        }
                        aria-label={`ประเภทค่าไฟห้อง ${room.roomNumber}`}
                        className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs text-slate-700 dark:text-slate-200 focus:border-teal-600 dark:focus:border-teal-500 focus:outline-none"
                      >
                        <option value={ElecBillingType.PER_UNIT}>รายหน่วย</option>
                        <option value={ElecBillingType.FLAT_RATE}>เหมาจ่าย</option>
                      </select>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num font-semibold text-slate-900 dark:text-amber-200 bg-amber-50/40 dark:bg-amber-950/20 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap">
                      {formatBaht(room.elecTotal)}
                    </td>

                    {/* Water */}
                    <td className="px-1.5 py-2.5 text-right bg-sky-50/20 dark:bg-sky-950/10">
                      <input
                        type="number"
                        min={0}
                        value={numInputVal(room.waterPrev)}
                        disabled={isFlatWater}
                        onChange={(e) => handleNumChange(room.id, 'waterPrev', e.target.value)}
                        aria-label={`มิเตอร์น้ำยกมาห้อง ${room.roomNumber}`}
                        className="w-18 rounded border border-transparent bg-transparent px-1.5 py-1 text-right font-mono-num text-xs text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700 focus:border-teal-600 dark:focus:border-teal-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none disabled:opacity-40"
                      />
                    </td>
                    <td className="px-1.5 py-2.5 text-right bg-sky-50/20 dark:bg-sky-950/10">
                      <div className="flex items-center justify-end gap-1">
                        {room.hasWaterAnomaly && (
                          <span
                            title="มิเตอร์น้ำปัจจุบันน้อยกว่ามิเตอร์ยกมา"
                            className="text-red-600 dark:text-red-400"
                          >
                            <AlertCircle className="h-3.5 w-3.5" />
                          </span>
                        )}
                        <input
                          type="number"
                          min={0}
                          value={numInputVal(room.waterCurr)}
                          disabled={isFlatWater}
                          onChange={(e) => handleNumChange(room.id, 'waterCurr', e.target.value)}
                          aria-label={`มิเตอร์น้ำปัจจุบันห้อง ${room.roomNumber}`}
                          className={`w-18 rounded border px-1.5 py-1 text-right font-mono-num text-xs focus:bg-white dark:focus:bg-slate-800 focus:outline-none disabled:opacity-40 ${
                            room.hasWaterAnomaly
                              ? 'border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                              : 'border-transparent bg-transparent text-slate-900 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700 focus:border-teal-600 dark:focus:border-teal-500'
                          }`}
                        />
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5 text-right font-mono-num text-slate-700 dark:text-slate-300 bg-sky-50/20 dark:bg-sky-950/10 whitespace-nowrap">
                      {isFlatWater ? '-' : room.waterUnits === 0 ? '' : formatNumber(room.waterUnits)}
                    </td>
                    <td className="px-1.5 py-2.5 text-right bg-sky-50/20 dark:bg-sky-950/10">
                      <input
                        type="number"
                        min={0}
                        step="1"
                        value={numInputVal(room.waterRate)}
                        onChange={(e) => handleNumChange(room.id, 'waterRate', e.target.value)}
                        aria-label={`อัตราค่าน้ำห้อง ${room.roomNumber}`}
                        className="w-16 rounded border border-transparent bg-transparent px-1.5 py-1 text-right font-mono-num text-xs text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700 focus:border-teal-600 dark:focus:border-teal-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
                      />
                    </td>
                    <td className="px-1.5 py-2.5 bg-sky-50/20 dark:bg-sky-950/10">
                      <select
                        value={room.waterType}
                        onChange={(e) =>
                          onUpdateRoom(room.id, {
                            waterType: e.target.value as WaterBillingType,
                          })
                        }
                        aria-label={`ประเภทค่าน้ำห้อง ${room.roomNumber}`}
                        className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs text-slate-700 dark:text-slate-200 focus:border-teal-600 dark:focus:border-teal-500 focus:outline-none"
                      >
                        <option value={WaterBillingType.PER_UNIT}>รายหน่วย</option>
                        <option value={WaterBillingType.FLAT_RATE}>เหมาจ่าย</option>
                        <option value={WaterBillingType.MINIMUM}>ขั้นต่ำ</option>
                      </select>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num font-semibold text-slate-900 dark:text-sky-200 bg-sky-50/40 dark:bg-sky-950/20 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap">
                      {formatBaht(room.waterTotal)}
                    </td>

                    {/* Other fees */}
                    <td className="px-2 py-2.5 text-right">
                      <div className="flex flex-col items-end">
                        <input
                          type="number"
                          min={0}
                          value={numInputVal(room.otherFees)}
                          onChange={(e) => handleNumChange(room.id, 'otherFees', e.target.value)}
                          aria-label={`ค่าใช้จ่ายอื่น ๆ ห้อง ${room.roomNumber}`}
                          className="w-20 rounded border border-transparent bg-transparent px-1.5 py-1 text-right font-mono-num text-xs text-slate-900 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700 focus:border-teal-600 dark:focus:border-teal-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
                        />
                        {room.otherFeesNote && (
                          <span
                            className="max-w-[110px] truncate text-[11px] text-slate-400 dark:text-slate-500"
                            title={room.otherFeesNote}
                          >
                            {room.otherFeesNote}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* This Month Grand Total */}
                    <td className="px-3 py-2.5 text-right font-mono-num font-semibold text-slate-900 dark:text-slate-100 bg-slate-50/70 dark:bg-slate-950/40 whitespace-nowrap">
                      {formatBaht(room.grandTotal)}
                    </td>

                    {/* Carried-forward Multi-month Arrears */}
                    <td className="px-3 py-2.5 text-right font-mono-num bg-amber-50/20 dark:bg-amber-950/15 whitespace-nowrap">
                      {room.priorArrearsTotal > 0 ? (
                        <button
                          type="button"
                          onClick={onOpenArrearsView}
                          className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 hover:underline font-semibold"
                          title={`คลิกเพื่อดูรายละเอียดค้างชำระ ${room.priorArrears.length} เดือน`}
                        >
                          <History className="h-3 w-3" />
                          <span>
                            {formatBaht(room.priorArrearsTotal)} ({room.priorArrears.length} ด.)
                          </span>
                        </button>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-600">-</span>
                      )}
                    </td>

                    {/* Total Payable Including Arrears */}
                    <td className="px-3 py-2.5 text-right font-mono-num text-sm font-bold text-teal-800 dark:text-teal-300 bg-slate-50/70 dark:bg-slate-950/40 whitespace-nowrap">
                      {formatBaht(room.totalWithArrears)}
                    </td>

                    {/* 1-Click Payment Status Segmented Buttons */}
                    <td className="px-2.5 py-2.5 whitespace-nowrap">
                      <div
                        className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 dark:bg-slate-950 p-0.5 border border-slate-200 dark:border-slate-800"
                        role="group"
                        aria-label={`สถานะชำระเงินห้อง ${room.roomNumber}`}
                      >
                        {STATUS_OPTIONS.map((opt) => {
                          const isActive = room.paymentStatus === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              title={opt.fullLabel}
                              onClick={() => handleStatusChange(room.id, opt.value)}
                              className={`rounded-md border px-2 py-1 text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                                isActive
                                  ? opt.activeClass
                                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                              }`}
                            >
                              {opt.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                    </td>

                    {/* Receipt & Actions */}
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(room)}
                          className="inline-flex items-center gap-1 rounded-md border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-2.5 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/60 whitespace-nowrap shrink-0 transition-colors"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          <span>ใบเสร็จ</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditRoomModal(room)}
                          className="rounded-md p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                          title="แก้ไขรายละเอียดห้องและหมายเหตุ"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRoom(room)}
                          className="rounded-md p-1.5 text-slate-400 dark:text-slate-500 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                          title="ลบห้อง"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 font-semibold text-slate-900 dark:text-slate-100">
                <td
                  colSpan={showPropertyCol ? 4 : 3}
                  className="px-3 py-3 text-xs text-slate-600 dark:text-slate-300"
                >
                  รวมทั้งหมด ({rooms.length} ห้อง)
                </td>
                <td className="px-3 py-3 text-right font-mono-num">
                  {formatBaht(rooms.reduce((s, r) => s + r.rent, 0))}
                </td>
                <td colSpan={2} className="bg-amber-50/30 dark:bg-amber-950/15 border-l border-slate-200 dark:border-slate-800" />
                <td className="px-2.5 py-3 text-right font-mono-num bg-amber-50/30 dark:bg-amber-950/15">
                  {(() => {
                    const total = rooms.reduce((s, r) => s + r.elecUnits, 0);
                    return total === 0 ? '' : formatNumber(total);
                  })()}
                </td>
                <td colSpan={2} className="bg-amber-50/30 dark:bg-amber-950/15" />
                <td className="px-3 py-3 text-right font-mono-num bg-amber-50/50 dark:bg-amber-950/25 border-r border-slate-200 dark:border-slate-800">
                  {formatBaht(rooms.reduce((s, r) => s + r.elecTotal, 0))}
                </td>
                <td colSpan={2} className="bg-sky-50/30 dark:bg-sky-950/15" />
                <td className="px-2.5 py-3 text-right font-mono-num bg-sky-50/30 dark:bg-sky-950/15">
                  {(() => {
                    const total = rooms.reduce((s, r) => s + r.waterUnits, 0);
                    return total === 0 ? '' : formatNumber(total);
                  })()}
                </td>
                <td colSpan={2} className="bg-sky-50/30 dark:bg-sky-950/15" />
                <td className="px-3 py-3 text-right font-mono-num bg-sky-50/50 dark:bg-sky-950/25 border-r border-slate-200 dark:border-slate-800">
                  {formatBaht(rooms.reduce((s, r) => s + r.waterTotal, 0))}
                </td>
                <td className="px-3 py-3 text-right font-mono-num">
                  {formatBaht(rooms.reduce((s, r) => s + r.otherFees, 0))}
                </td>
                <td className="px-3 py-3 text-right font-mono-num">
                  {formatBaht(rooms.reduce((s, r) => s + r.grandTotal, 0))}
                </td>
                <td className="px-3 py-3 text-right font-mono-num text-red-600 dark:text-red-400 bg-amber-50/20 dark:bg-amber-950/15">
                  {formatBaht(rooms.reduce((s, r) => s + r.priorArrearsTotal, 0))}
                </td>
                <td className="px-3 py-3 text-right font-mono-num text-sm text-teal-800 dark:text-teal-300">
                  {formatBaht(rooms.reduce((s, r) => s + r.totalWithArrears, 0))}
                </td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
