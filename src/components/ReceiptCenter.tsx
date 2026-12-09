import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckSquare, Download, Printer, Square } from 'lucide-react';
import {
  ComputedRoomBill,
  Property,
  ReceiptLayoutMode,
} from '../types/dorm';
import { formatBaht, formatThaiPeriod } from '../utils/calculations';
import { exportElementsToPdf } from '../utils/pdfExport';
import { ReceiptDocument } from './ReceiptModal';
import { CompactReceiptCard } from './CompactReceiptCard';

interface ReceiptCenterProps {
  rooms: ComputedRoomBill[];
  properties: Property[];
  period: string;
}

export const ReceiptCenter: React.FC<ReceiptCenterProps> = ({
  rooms,
  properties,
  period,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    rooms.map((r) => r.id)
  );
  const knownRoomIdsRef = useRef<Set<string>>(new Set(rooms.map((r) => r.id)));
  const [layoutMode, setLayoutMode] = useState<ReceiptLayoutMode>('compact-5');
  const [includeArrears, setIncludeArrears] = useState(true);
  const [savingPdf, setSavingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const currentIdSet = new Set(rooms.map((r) => r.id));
    const newlyAdded = rooms
      .map((r) => r.id)
      .filter((id) => !knownRoomIdsRef.current.has(id));
    setSelectedIds((prev) => {
      const kept = prev.filter((id) => currentIdSet.has(id));
      return newlyAdded.length > 0 ? [...kept, ...newlyAdded] : kept;
    });
    knownRoomIdsRef.current = currentIdSet;
  }, [rooms]);

  const propMap = useMemo(
    () => new Map(properties.map((p) => [p.id, p])),
    [properties]
  );

  const toggleId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectAll = () => setSelectedIds(rooms.map((r) => r.id));
  const clearAll = () => setSelectedIds([]);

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

  const selectedRooms = sortedRooms.filter((r) => selectedIds.includes(r.id));

  // Chunk into A4 pages of 4 or 5 receipts when using compact layout
  const perPage = layoutMode === 'compact-4' ? 4 : layoutMode === 'compact-5' ? 5 : 2;
  const pages = useMemo(() => {
    const chunks: ComputedRoomBill[][] = [];
    for (let i = 0; i < selectedRooms.length; i += perPage) {
      chunks.push(selectedRooms.slice(i, i + perPage));
    }
    return chunks;
  }, [selectedRooms, perPage]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            ระบบออกใบเสร็จรับเงิน / ใบแจ้งค่าเช่า · {formatThaiPeriod(period)}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            รองรับการพิมพ์แบบประหยัดกระดาษรวม 4–5 ห้องต่อกระดาษ A4 1 แผ่น พร้อมเส้นประตัดใบเสร็จ
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={selectAll}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            เลือกทั้งหมด ({rooms.length})
          </button>
          <button
            type="button"
            onClick={clearAll}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            ล้างการเลือก
          </button>
          <button
            type="button"
            disabled={selectedRooms.length === 0 || savingPdf}
            onClick={async () => {
              const els = pageRefs.current
                .slice(0, pages.length)
                .filter((el): el is HTMLDivElement => el !== null);
              if (els.length === 0) return;
              setSavingPdf(true);
              setPdfError(null);
              try {
                await exportElementsToPdf(els, `ใบเสร็จรวม-${period}.pdf`);
              } catch (err: any) {
                setPdfError(err?.message || 'ไม่สามารถบันทึกไฟล์ PDF ได้');
              } finally {
                setSavingPdf(false);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-4 py-2 text-xs font-medium text-white disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>
              {savingPdf
                ? 'กำลังสร้าง PDF...'
                : `บันทึก PDF (${selectedRooms.length} ห้อง · ${pages.length} แผ่น A4)`}
            </span>
          </button>
          <button
            type="button"
            disabled={selectedRooms.length === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>พิมพ์</span>
          </button>
        </div>
      </div>

      {pdfError && (
        <div className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-4 py-2.5 text-xs text-red-700 dark:text-red-300 no-print">
          {pdfError}
        </div>
      )}

      {/* Print Layout & Arrears Options */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 sm:px-4 py-3 no-print">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
            รูปแบบใบเสร็จ:
          </span>
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1 w-full sm:w-auto">
            {(
              [
                { id: 'compact-5', label: 'แบบรวม 5 ห้อง / 1 A4' },
                { id: 'compact-4', label: 'แบบรวม 4 ห้อง / 1 A4' },
                { id: 'full', label: 'แบบเต็มมาตรฐาน' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLayoutMode(opt.id)}
                className={`flex-1 sm:flex-none rounded-md px-2.5 sm:px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  layoutMode === opt.id
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeArrears}
            onChange={(e) => setIncludeArrears(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
          />
          <span>รวมยอดค้างชำระเดือนก่อนหน้า (กรณีค้าง 2 เดือนขึ้นไป) ในใบเสร็จ</span>
        </label>
      </div>

      {/* Room Selection Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 no-print">
        {rooms.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-4">
            ไม่มีรายการห้องเช่าในงวดเดือนนี้
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {sortedRooms.map((room) => {
              const checked = selectedIds.includes(room.id);
              const prop = propMap.get(room.propertyId);
              const displayTotal =
                includeArrears && room.priorArrearsTotal > 0
                  ? room.totalWithArrears
                  : room.grandTotal;

              return (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => toggleId(room.id)}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-left text-xs transition-colors ${
                    checked
                      ? 'border-teal-600 dark:border-teal-500 bg-teal-50/50 dark:bg-teal-950/40 text-slate-900 dark:text-slate-100'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {checked ? (
                      <CheckSquare className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
                    ) : (
                      <Square className="h-4 w-4 text-slate-400 dark:text-slate-500 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        ห้อง {room.roomNumber} · {room.tenantName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {prop?.name} · {room.paymentStatus}
                        {room.priorArrears.length > 0
                          ? ` · ค้างเก่า ${room.priorArrears.length} ด.`
                          : ''}
                      </div>
                    </div>
                  </div>
                  <div className="font-mono-num font-bold text-slate-900 dark:text-slate-100 ml-2 shrink-0">
                    ฿{formatBaht(displayTotal)}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Printable Preview Stack */}
      {layoutMode === 'full' ? (
        <div className="space-y-6">
          {pages.map((sheetRooms, pageIdx) => (
            <div
              key={pageIdx}
              ref={(el) => {
                pageRefs.current[pageIdx] = el;
              }}
              className="print-a4-sheet space-y-6"
            >
              {sheetRooms.map((room) => {
                const prop = propMap.get(room.propertyId);
                if (!prop) return null;
                return (
                  <ReceiptDocument
                    key={room.id}
                    room={room}
                    property={prop}
                    includeArrears={includeArrears}
                  />
                );
              })}
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-8 print:space-y-0">
          {pages.map((sheetRooms, pageIdx) => (
            <div key={pageIdx} className="print-a4-sheet">
              <div className="mb-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 no-print">
                <span>
                  กระดาษ A4 แผ่นที่ {pageIdx + 1} ({sheetRooms.length} ห้อง / สูงสุด{' '}
                  {perPage} ห้องต่อแผ่น)
                </span>
                <span>เส้นประสำหรับตัดแบ่งใบเสร็จแต่ละห้อง</span>
              </div>
              <div className="overflow-x-auto print:overflow-visible">
                <div
                  ref={(el) => {
                    pageRefs.current[pageIdx] = el;
                  }}
                  className="min-w-[680px] sm:min-w-0 rounded-xl border border-slate-400 dark:border-slate-700 print:border print:border-slate-700 print:rounded-none overflow-hidden bg-white dark:bg-slate-900 print:bg-white"
                >
                  {sheetRooms.map((room, idx) => {
                    const prop = propMap.get(room.propertyId);
                    if (!prop) return null;
                    return (
                      <CompactReceiptCard
                        key={room.id}
                        room={room}
                        property={prop}
                        density={layoutMode === 'compact-4' ? '4' : '5'}
                        includeArrears={includeArrears}
                        isLastInSheet={idx === sheetRooms.length - 1}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
