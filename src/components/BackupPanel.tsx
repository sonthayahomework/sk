import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  FileSpreadsheet,
  FolderArchive,
  Link2,
  RefreshCw,
  Upload,
} from 'lucide-react';
import {
  BackupBundle,
  DepositRecord,
  Property,
  RoomBill,
} from '../types/dorm';
import {
  createBackupBundle,
  CsvImportResult,
  csvRowsToSyncResult,
  downloadCsvExport,
  downloadJsonBackup,
  parseBackupJsonText,
  parseCsvText,
} from '../utils/backupExport';
import {
  buildSyncLinks,
  GeneratedSyncLinks,
} from '../utils/syncEngine';
import { formatThaiPeriod } from '../utils/calculations';
import { ConfirmModal } from './ConfirmModal';

interface BackupPanelProps {
  properties: Property[];
  rooms: RoomBill[];
  deposits: DepositRecord[];
  period: string;
  activePropertyId: string;
  onRestoreBackup: (bundle: BackupBundle, mode: 'replace' | 'merge') => void;
  onImportCsvRooms: (result: CsvImportResult, replaceCurrentScope: boolean) => void;
  onImportSyncInput: (rawInput: string) => Promise<{ ok: boolean; summary?: string; error?: string }>;
}

export const BackupPanel: React.FC<BackupPanelProps> = ({
  properties,
  rooms,
  deposits,
  period,
  activePropertyId,
  onRestoreBackup,
  onImportCsvRooms,
  onImportSyncInput,
}) => {
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const [pendingBundle, setPendingBundle] = useState<BackupBundle | null>(null);
  const [restoreMode, setRestoreMode] = useState<'replace' | 'merge'>('replace');
  const [confirmRestoreOpen, setConfirmRestoreOpen] = useState(false);

  const [csvTargetPropId, setCsvTargetPropId] = useState<string>(
    activePropertyId === 'ALL' ? properties[0]?.id || '' : activePropertyId
  );
  const [pendingCsvResult, setPendingCsvResult] = useState<CsvImportResult | null>(null);
  const [csvReplaceScope, setCsvReplaceScope] = useState(true);
  const [confirmCsvOpen, setConfirmCsvOpen] = useState(false);

  const [syncLinks, setSyncLinks] = useState<GeneratedSyncLinks | null>(null);
  const [generatingSync, setGeneratingSync] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'tenant' | 'full' | 'code' | null>(null);
  const [pasteSyncValue, setPasteSyncValue] = useState('');
  const [importingSync, setImportingSync] = useState(false);

  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (activePropertyId !== 'ALL' && properties.some((p) => p.id === activePropertyId)) {
      setCsvTargetPropId(activePropertyId);
      return;
    }
    if (!properties.some((p) => p.id === csvTargetPropId)) {
      setCsvTargetPropId(properties[0]?.id || '');
    }
  }, [properties, activePropertyId, csvTargetPropId]);

  useEffect(() => {
    setSyncLinks(null);
  }, [properties, rooms, deposits, period]);

  const activeProp =
    properties.find((p) => p.id === activePropertyId) || properties[0];

  const periodRooms = rooms.filter((r) => {
    if (r.period !== period) return false;
    if (activePropertyId !== 'ALL') return r.propertyId === activePropertyId;
    return true;
  });

  const handleGenerateSyncLinks = async () => {
    setGeneratingSync(true);
    setNotice(null);
    try {
      const bundle = createBackupBundle(properties, rooms, deposits, period);
      const links = await buildSyncLinks(bundle);
      setSyncLinks(links);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'ไม่สามารถสร้างลิงก์ซิงค์ได้',
      });
    } finally {
      setGeneratingSync(false);
    }
  };

  const handleCopyText = async (
    value: string,
    key: 'tenant' | 'full' | 'code',
    label: string
  ) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setNotice({ type: 'success', text: `คัดลอก${label}เรียบร้อยแล้ว` });
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setNotice({
        type: 'error',
        text: 'เบราว์เซอร์ไม่อนุญาตให้คัดลอกอัตโนมัติ กรุณาเลือกคัดลอกข้อความด้วยตนเอง',
      });
    }
  };

  const handleApplyPastedSync = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteSyncValue.trim()) return;
    setImportingSync(true);
    setNotice(null);
    try {
      const res = await onImportSyncInput(pasteSyncValue);
      if (!res.ok) {
        setNotice({ type: 'error', text: res.error || 'ไม่สามารถซิงค์ข้อมูลได้' });
        return;
      }
      setPasteSyncValue('');
      setNotice({
        type: 'success',
        text: res.summary || 'ซิงค์ข้อมูลเข้าเครื่องนี้เรียบร้อยแล้ว',
      });
    } finally {
      setImportingSync(false);
    }
  };

  const handleExportJson = () => {
    const bundle = createBackupBundle(properties, rooms, deposits, period);
    downloadJsonBackup(bundle);
    setNotice({
      type: 'success',
      text: `ส่งออกไฟล์สำรองข้อมูล SKLedger สำเร็จ (${properties.length} หอพัก · ${rooms.length} รายการบิล · ${deposits.length} รายการมัดจำ)`,
    });
  };

  const handleExportCsvPeriod = () => {
    downloadCsvExport(
      periodRooms,
      properties,
      `SKLedger-billing-${period}.csv`
    );
    setNotice({
      type: 'success',
      text: `ส่งออกไฟล์ CSV งวด ${formatThaiPeriod(period)} (${periodRooms.length} ห้อง) เรียบร้อยแล้ว`,
    });
  };

  const handleExportCsvAll = () => {
    downloadCsvExport(rooms, properties, 'SKLedger-billing-all-periods.csv');
    setNotice({
      type: 'success',
      text: `ส่งออกไฟล์ CSV ข้อมูลบิลทั้งหมด (${rooms.length} รายการ) เรียบร้อยแล้ว`,
    });
  };

  const handleSelectJsonFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setNotice(null);
    try {
      const text = await file.text();
      const bundle = parseBackupJsonText(text);
      setPendingBundle(bundle);
      setConfirmRestoreOpen(true);
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'ไม่สามารถอ่านไฟล์สำรองข้อมูล JSON ได้',
      });
    }
  };

  const handleSelectCsvFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setNotice(null);
    try {
      const fallbackProp =
        properties.find((p) => p.id === csvTargetPropId) || properties[0];
      if (!fallbackProp) {
        throw new Error('กรุณาสร้างหอพักอย่างน้อย 1 แห่งก่อนนำเข้าไฟล์ CSV');
      }
      const text = await file.text();
      const rows = parseCsvText(text);
      const parsedResult = csvRowsToSyncResult(rows, fallbackProp, properties, period);
      if (parsedResult.rooms.length === 0) {
        throw new Error('ไม่พบแถวข้อมูลห้องเช่าในไฟล์ CSV นี้');
      }
      setPendingCsvResult(parsedResult);
      setConfirmCsvOpen(true);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์ CSV ได้',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          สำรองข้อมูลและซิงค์ข้อมูลทุกอุปกรณ์ (Export / Import / Sync)
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          ข้อมูลที่นำเข้าหรือแก้ไขจะซิงค์ไปยังทุกแท็บในเบราว์เซอร์และหน้าผู้เช่าทันที และสามารถสร้างลิงก์ซิงค์เพื่ออัปเดตไปยังมือถือหรือเครื่องอื่นได้
        </p>
      </div>

      {notice && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            notice.type === 'success'
              ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
              : 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-300'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {/* Current Database Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            หอพักทั้งหมดในระบบ
          </div>
          <div className="mt-1.5 font-mono-num text-xl font-bold text-slate-900 dark:text-slate-100">
            {properties.length} แห่ง
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            รายการบิลห้องเช่าทั้งหมด
          </div>
          <div className="mt-1.5 font-mono-num text-xl font-bold text-slate-900 dark:text-slate-100">
            {rooms.length} รายการ
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            ทะเบียนบันทึกมัดจำ
          </div>
          <div className="mt-1.5 font-mono-num text-xl font-bold text-slate-900 dark:text-slate-100">
            {deposits.length} รายการ
          </div>
        </div>
      </div>

      {/* Full JSON Backup Export & Import */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-teal-200 dark:border-teal-800/80 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 border border-teal-200 dark:border-teal-800">
              <FolderArchive className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                1. ส่งออกไฟล์สำรองข้อมูลฉบับสมบูรณ์ (.JSON)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                แนะนำให้กดส่งออกเก็บไว้ก่อน Build ใหม่ทุกครั้ง
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            ไฟล์สำรอง `.json` จะเก็บข้อมูลครบทุกส่วน ได้แก่ รายชื่อหอพักและตั้งค่าอัตราค่าน้ำ-ไฟ บิลค่าห้องทุกเดือน รายการค้างชำระ และทะเบียนมัดจำทั้งหมด
          </p>

          <button
            type="button"
            onClick={handleExportJson}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-4 py-2.5 text-xs font-semibold text-white transition-colors whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>Export ไฟล์สำรองข้อมูล (.JSON)</span>
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              <FileJson className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                2. นำเข้าไฟล์สำรองข้อมูลกลับเข้าเว็บ (.JSON)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                กู้คืนข้อมูลทั้งหมดจากไฟล์ที่เคย Export ไว้
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => setRestoreMode('replace')}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                restoreMode === 'replace'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              แทนที่ข้อมูลทั้งหมดในเว็บ
            </button>
            <button
              type="button"
              onClick={() => setRestoreMode('merge')}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                restoreMode === 'merge'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              ผสานเพิ่มเข้ากับข้อมูลเดิม
            </button>
          </div>

          <input
            ref={jsonInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleSelectJsonFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            <Upload className="h-4 w-4 text-teal-600 dark:text-teal-400" />
            <span>เลือกไฟล์ .JSON เพื่อ Import เข้าเว็บ</span>
          </button>
        </div>
      </div>

      {/* CSV Export / Import Section for Excel */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
            <FileSpreadsheet className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              นำเข้า / ส่งออกตาราง Excel (.CSV)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              รองรับภาษาไทยใน Microsoft Excel (UTF-8 BOM)
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-1">
          <div className="space-y-3">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
              ส่งออกตารางค่าห้องเป็น CSV
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportCsvPeriod}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>
                  Export งวด {formatThaiPeriod(period)} ({periodRooms.length} ห้อง)
                </span>
              </button>
              <button
                type="button"
                onClick={handleExportCsvAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export บิลทุกเดือน ({rooms.length} รายการ)</span>
              </button>
            </div>
          </div>

          <div className="space-y-3 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 pt-4 lg:pt-0 lg:pl-5">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
              นำเข้าข้อมูลห้องเช่าจากไฟล์ CSV
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <select
                value={csvTargetPropId || activeProp?.id || ''}
                onChange={(e) => setCsvTargetPropId(e.target.value)}
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    หอพักเริ่มต้น: {p.name}
                  </option>
                ))}
              </select>

              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleSelectCsvFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => csvInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>นำเข้าไฟล์ .CSV</span>
              </button>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={csvReplaceScope}
                onChange={(e) => setCsvReplaceScope(e.target.checked)}
                className="rounded border-slate-300 text-teal-600"
              />
              <span>แทนที่บิลเดิมของหอพักและงวดเดือนที่ตรงกัน</span>
            </label>
          </div>
        </div>
      </div>

      {/* Cross-Device & Tenant Sync Links */}
      <div className="rounded-xl border border-teal-200 dark:border-teal-800/80 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 border border-teal-200 dark:border-teal-800">
              <Link2 className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                ซิงค์ข้อมูลข้ามอุปกรณ์ และส่งลิงก์ให้ผู้เช่า
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                สร้างลิงก์ข้อมูลล่าสุดเพื่อเปิดซิงค์บนมือถืออีกเครื่อง หรือส่งให้ผู้เช่าเปิดดูบิลล่าสุดได้ทันที
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={generatingSync}
            onClick={handleGenerateSyncLinks}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-3.5 py-2 text-xs font-semibold text-white transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${generatingSync ? 'animate-spin' : ''}`} />
            <span>{generatingSync ? 'กำลังสร้างลิงก์...' : 'สร้างลิงก์ซิงค์ล่าสุด'}</span>
          </button>
        </div>

        {syncLinks && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 space-y-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                ลิงก์สำหรับผู้เช่า (เปิดดูบิลที่อัปโหลดล่าสุดทันที)
              </div>
              <input
                type="text"
                readOnly
                value={syncLinks.tenantUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-mono text-slate-600 dark:text-slate-300 focus:outline-none"
              />
              <button
                type="button"
                onClick={() =>
                  handleCopyText(syncLinks.tenantUrl, 'tenant', 'ลิงก์ผู้เช่า')
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-3 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-100"
              >
                {copiedKey === 'tenant' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>คัดลอกลิงก์สำหรับผู้เช่า</span>
              </button>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 space-y-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                ลิงก์ซิงค์ทั้งระบบ (เปิดบนมือถือ/คอมอีกเครื่อง)
              </div>
              <input
                type="text"
                readOnly
                value={syncLinks.fullUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-mono text-slate-600 dark:text-slate-300 focus:outline-none"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(syncLinks.fullUrl, 'full', 'ลิงก์ซิงค์ทั้งระบบ')
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100"
                >
                  {copiedKey === 'full' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>คัดลอกลิงก์ซิงค์ทั้งระบบ</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(syncLinks.syncCode, 'code', 'รหัสซิงค์')
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100"
                >
                  {copiedKey === 'code' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>คัดลอกรหัสซิงค์</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <form
          onSubmit={handleApplyPastedSync}
          className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={pasteSyncValue}
            onChange={(e) => setPasteSyncValue(e.target.value)}
            placeholder="วางลิงก์ซิงค์ หรือ รหัส SKL-SYNC:... จากเครื่องอื่นเพื่อนำเข้าทันที"
            className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
          />
          <button
            type="submit"
            disabled={importingSync || !pasteSyncValue.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
            <span>{importingSync ? 'กำลังซิงค์...' : 'รับข้อมูลซิงค์'}</span>
          </button>
        </form>
      </div>

      {/* Confirm Restore JSON Modal */}
      <ConfirmModal
        open={confirmRestoreOpen && Boolean(pendingBundle)}
        title="ยืนยันการนำเข้าไฟล์สำรองข้อมูล SKLedger"
        description={
          restoreMode === 'replace'
            ? 'ระบบจะนำข้อมูลหอพัก ค่าห้อง และมัดจำจากไฟล์สำรองนี้มาแทนที่ข้อมูลปัจจุบันทั้งหมดในเว็บและซิงค์ทุกแท็บ'
            : 'ระบบจะผสานข้อมูลหอพัก ค่าห้อง และมัดจำจากไฟล์สำรองเข้ากับข้อมูลเดิมที่มีอยู่และซิงค์ทุกแท็บ'
        }
        details={
          pendingBundle
            ? [
                `วันที่ส่งออกไฟล์: ${new Date(
                  pendingBundle.exportedAt
                ).toLocaleString('th-TH')}`,
                `จำนวนหอพักในไฟล์: ${pendingBundle.properties.length} แห่ง`,
                `จำนวนบิลห้องเช่าในไฟล์: ${pendingBundle.rooms.length} รายการ`,
                `จำนวนรายการมัดจำในไฟล์: ${pendingBundle.deposits.length} รายการ`,
              ]
            : []
        }
        confirmLabel="ยืนยันนำเข้าข้อมูล"
        onCancel={() => {
          setConfirmRestoreOpen(false);
          setPendingBundle(null);
        }}
        onConfirm={() => {
          if (!pendingBundle) return;
          onRestoreBackup(pendingBundle, restoreMode);
          setNotice({
            type: 'success',
            text: `กู้คืนและซิงค์ข้อมูลสำเร็จ: ${pendingBundle.properties.length} หอพัก · ${pendingBundle.rooms.length} บิล · ${pendingBundle.deposits.length} มัดจำ`,
          });
          setConfirmRestoreOpen(false);
          setPendingBundle(null);
        }}
      />

      {/* Confirm Import CSV Modal */}
      <ConfirmModal
        open={confirmCsvOpen && Boolean(pendingCsvResult)}
        title="ยืนยันการนำเข้าข้อมูลห้องเช่าจากไฟล์ CSV"
        description={`พบรายการห้องเช่าทั้งหมด ${
          pendingCsvResult?.rooms.length || 0
        } รายการในไฟล์ CSV ที่เลือก`}
        details={[
          ...(pendingCsvResult?.createdProperties.length
            ? [
                `สร้างหอพักใหม่อัตโนมัติ: ${pendingCsvResult.createdProperties
                  .map((p) => p.name)
                  .join(', ')}`,
              ]
            : []),
          `รูปแบบการนำเข้า: ${
            csvReplaceScope
              ? 'แทนที่ข้อมูลเฉพาะหอพักและงวดเดือนที่ตรงกัน'
              : 'อัปเดตและเพิ่มต่อท้ายรายการเดิม'
          }`,
        ]}
        confirmLabel="ยืนยันนำเข้า CSV"
        onCancel={() => {
          setConfirmCsvOpen(false);
          setPendingCsvResult(null);
        }}
        onConfirm={() => {
          if (!pendingCsvResult) return;
          onImportCsvRooms(pendingCsvResult, csvReplaceScope);
          setNotice({
            type: 'success',
            text: `นำเข้าและซิงค์ข้อมูลจากไฟล์ CSV จำนวน ${pendingCsvResult.rooms.length} ห้องเรียบร้อยแล้ว`,
          });
          setConfirmCsvOpen(false);
          setPendingCsvResult(null);
        }}
      />
    </div>
  );
};
