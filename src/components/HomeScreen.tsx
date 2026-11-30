import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Lock,
  Moon,
  Settings2,
  ShieldCheck,
  Sun,
  Upload,
  Users,
} from 'lucide-react';
import { BackupBundle } from '../types/dorm';
import { parseBackupJsonText } from '../utils/backupExport';
import { setupPasscode, verifyPasscode } from '../utils/passcodeAuth';

const REMEMBER_PREF_KEY = 'skledger_remember_pref_v1';

interface HomeScreenProps {
  needsSetup: boolean;
  isCheckingPasscode?: boolean;
  isUnlocked: boolean;
  propertyCount: number;
  roomCount: number;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onEnterTenant: () => void;
  onEnterManage: () => void;
  onUnlockSuccess: () => void;
  onAlreadyConfigured?: () => void;
  onLockManage: () => void;
  onOpenChangePasscode?: () => void;
  syncNotice?: { type: 'success' | 'error'; text: string } | null;
  onDismissSyncNotice?: () => void;
  onImportSyncInput?: (
    rawInput: string
  ) => Promise<{ ok: boolean; summary?: string; error?: string }>;
  onRestoreBackupFromHome?: (bundle: BackupBundle) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  needsSetup,
  isCheckingPasscode = false,
  isUnlocked,
  propertyCount,
  roomCount,
  theme,
  onToggleTheme,
  onEnterTenant,
  onEnterManage,
  onUnlockSuccess,
  onAlreadyConfigured,
  onLockManage,
  onOpenChangePasscode,
  syncNotice,
  onDismissSyncNotice,
  onImportSyncInput,
  onRestoreBackupFromHome,
}) => {
  const [passcode, setPasscode] = useState('');
  const [rememberMe, setRememberMe] = useState(() => {
    try {
      const saved = localStorage.getItem(REMEMBER_PREF_KEY);
      return saved === null ? true : saved !== 'false';
    } catch {
      return true;
    }
  });
  const [showPasscode, setShowPasscode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncDrawerOpen, setSyncDrawerOpen] = useState(false);
  const [syncInput, setSyncInput] = useState('');
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncLocalMsg, setSyncLocalMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const jsonUploadRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!passcode) {
      setError('กรุณากรอกรหัสผ่านระบบจัดการ');
      return;
    }

    setLoading(true);
    try {
      const result = needsSetup
        ? await setupPasscode(passcode, rememberMe)
        : await verifyPasscode(passcode, rememberMe);

      if (!result.ok) {
        if ('alreadyConfigured' in result && result.alreadyConfigured) {
          onAlreadyConfigured?.();
        }
        setError(result.error || 'รหัสผ่านไม่ถูกต้อง');
        return;
      }

      try {
        localStorage.setItem(REMEMBER_PREF_KEY, String(rememberMe));
      } catch {
        // ignore storage errors
      }
      setPasscode('');
      onUnlockSuccess();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-slate-100 via-slate-50 to-white dark:from-slate-950 dark:via-slate-950 dark:to-slate-900 text-slate-900 dark:text-slate-100">
      {/* Compact Sticky Header */}
      <header className="sticky top-0 z-10 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md">
        <div className="mx-auto max-w-4xl flex items-center justify-between px-4 sm:px-6 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 dark:bg-teal-600 text-white shadow-sm shrink-0">
              <Building2 className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-tight">
                SKLedger
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                ระบบบริหารหอพักและตรวจสอบค่าเช่า
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-2.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors shrink-0"
            aria-label={theme === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'}
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col justify-center px-4 sm:px-6 py-5 sm:py-10">
        <div className="mx-auto w-full max-w-4xl space-y-4 sm:space-y-6">
          {syncNotice && (
            <div
              className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium ${
                syncNotice.type === 'success'
                  ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                  : 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-300'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{syncNotice.text}</span>
              </span>
              {onDismissSyncNotice && (
                <button
                  type="button"
                  onClick={onDismissSyncNotice}
                  className="text-[11px] opacity-75 hover:opacity-100"
                >
                  ปิด
                </button>
              )}
            </div>
          )}

          {/* Hero Intro */}
          <div className="text-center space-y-1">
            <h2 className="font-display text-xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              เลือกโหมดเข้าใช้งาน
            </h2>
            <div className="inline-flex items-center gap-2 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>{propertyCount} หอพัก</span>
              <span aria-hidden="true">•</span>
              <span>{roomCount} รายการบิล</span>
            </div>
          </div>

          {/* Two Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-5 items-stretch">
            {/* Tenant Card - Instant Access */}
            <section className="flex flex-col justify-between rounded-2xl border border-teal-200/80 dark:border-teal-900/70 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 dark:bg-teal-950/70 text-teal-700 dark:text-teal-300 border border-teal-200/70 dark:border-teal-800/70 shrink-0">
                      <Users className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 leading-snug">
                        สำหรับผู้เช่า
                      </h3>
                      <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        เข้าดูได้ทันที ไม่ต้องใช้รหัส
                      </p>
                    </div>
                  </div>
                </div>

                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  ตรวจดูยอดค่าเช่า ค่าไฟ-ค่าน้ำ ยอดค้างชำระ เงินมัดจำ และเปิดใบแจ้งหนี้ / บันทึก PDF ของห้องตัวเอง
                </p>
              </div>

              <button
                type="button"
                onClick={onEnterTenant}
                className="mt-4 sm:mt-6 w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 active:scale-[0.99] dark:bg-teal-600 dark:hover:bg-teal-500 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-all"
              >
                <span>เข้าสู่หน้าผู้เช่า</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </section>

            {/* Management Card - Single Passcode Input */}
            <section className="flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shrink-0">
                      <Settings2 className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 leading-snug">
                        สำหรับจัดการหอพัก
                      </h3>
                      <p
                        className={`text-[11px] font-medium ${
                          isUnlocked
                            ? 'text-teal-700 dark:text-teal-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {isUnlocked
                          ? 'จำรหัสผ่านไว้แล้ว'
                          : isCheckingPasscode
                          ? 'กำลังตรวจสอบรหัสผ่านจากระบบกลาง...'
                          : needsSetup
                          ? 'ตั้งรหัสผ่านครั้งแรก (ตั้งรอบเดียว ใช้ได้ทุกเครื่อง)'
                          : 'ใช้รหัสผ่านที่ตั้งไว้ (ซิงค์ทุกเครื่องอัตโนมัติ)'}
                      </p>
                    </div>
                  </div>
                </div>

                {isUnlocked ? (
                  <div className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 p-3 flex items-center gap-2.5 text-xs text-teal-800 dark:text-teal-200">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
                    <span>ยืนยันรหัสผ่านเรียบร้อยแล้ว เข้าจัดการบิล มิเตอร์ และพิมพ์ A4 ได้ทันที</span>
                  </div>
                ) : (
                  <form
                    id="manage-unlock-form"
                    autoComplete="on"
                    onSubmit={handleSubmit}
                    className="space-y-2.5"
                  >
                    {isCheckingPasscode && (
                      <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                        กำลังตรวจสอบการตั้งค่ารหัสผ่านจากระบบกลาง...
                      </div>
                    )}
                    {error && (
                      <div className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
                        {error}
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="sk-manage-passcode"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                      >
                        {needsSetup && !isCheckingPasscode
                          ? 'กำหนดรหัสผ่านเข้าระบบจัดการ (ตั้งครั้งเดียว)'
                          : 'รหัสผ่านเข้าระบบจัดการ'}
                      </label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          id="sk-manage-passcode"
                          name="password"
                          type={showPasscode ? 'text' : 'password'}
                          inputMode="numeric"
                          autoComplete={
                            needsSetup && !isCheckingPasscode
                              ? 'new-password'
                              : 'current-password'
                          }
                          required
                          disabled={isCheckingPasscode}
                          value={passcode}
                          onChange={(e) => setPasscode(e.target.value)}
                          placeholder="กรอกรหัสผ่าน"
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 pl-9 pr-11 py-2.5 text-base tracking-wider text-slate-900 dark:text-slate-100 placeholder:text-sm placeholder:tracking-normal placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-teal-600 dark:focus:border-teal-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none disabled:opacity-60"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPasscode((prev) => !prev)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          aria-label={showPasscode ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                        >
                          {showPasscode ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none pt-0.5">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-teal-600 focus:ring-teal-500"
                      />
                      <span>จำรหัสผ่านไว้อัตโนมัติเสมอ</span>
                    </label>
                  </form>
                )}
              </div>

              {isUnlocked ? (
                <div className="mt-4 sm:mt-6 space-y-2">
                  <button
                    type="button"
                    onClick={onEnterManage}
                    className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] dark:bg-slate-100 dark:hover:bg-white px-4 py-3 text-sm font-semibold text-white dark:text-slate-900 shadow-sm transition-all"
                  >
                    <span>เข้าสู่ระบบจัดการหอพัก</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <div className="flex items-center justify-center gap-3 pt-0.5">
                    {onOpenChangePasscode && (
                      <button
                        type="button"
                        onClick={onOpenChangePasscode}
                        className="inline-flex items-center gap-1 text-xs text-teal-700 dark:text-teal-400 hover:underline py-1"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>เปลี่ยนรหัสผ่าน</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onLockManage}
                      className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 py-1"
                    >
                      ล็อกโหมดจัดการ
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-4 sm:mt-6 space-y-2">
                  <button
                    type="submit"
                    form="manage-unlock-form"
                    disabled={loading || isCheckingPasscode}
                    className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] dark:bg-slate-100 dark:hover:bg-white px-4 py-3 text-sm font-semibold text-white dark:text-slate-900 shadow-sm transition-all disabled:opacity-60"
                  >
                    <Lock className="h-4 w-4" />
                    <span>
                      {isCheckingPasscode
                        ? 'กำลังเชื่อมต่อระบบกลาง...'
                        : loading
                        ? 'กำลังตรวจสอบ...'
                        : needsSetup
                        ? 'บันทึกรหัสผ่านและเข้าจัดการ'
                        : 'ปลดล็อกเข้าสู่ระบบจัดการ'}
                    </span>
                  </button>
                  {!isCheckingPasscode && !needsSetup && onOpenChangePasscode && (
                    <button
                      type="button"
                      onClick={onOpenChangePasscode}
                      className="w-full inline-flex items-center justify-center gap-1 text-xs text-slate-500 dark:text-slate-400 hover:text-teal-700 dark:hover:text-teal-400 py-1"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>เปลี่ยนรหัสผ่าน</span>
                    </button>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* Compact Cross-Device Sync Bar */}
          {(onImportSyncInput || onRestoreBackupFromHome) && (
            <div className="text-center space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setSyncDrawerOpen((prev) => !prev);
                  setSyncLocalMsg(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 transition-colors"
              >
                <Link2 className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                <span>ซิงค์ข้อมูลจากเครื่องอื่น / อัปโหลดไฟล์ .JSON</span>
              </button>

              {syncDrawerOpen && (
                <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-left space-y-3 shadow-sm">
                  {syncLocalMsg && (
                    <div
                      className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                        syncLocalMsg.type === 'success'
                          ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                          : 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
                      }`}
                    >
                      {syncLocalMsg.text}
                    </div>
                  )}

                  {onImportSyncInput && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!syncInput.trim()) return;
                        setSyncLoading(true);
                        setSyncLocalMsg(null);
                        try {
                          const res = await onImportSyncInput(syncInput);
                          if (!res.ok) {
                            setSyncLocalMsg({
                              type: 'error',
                              text: res.error || 'ไม่สามารถซิงค์ข้อมูลได้',
                            });
                            return;
                          }
                          setSyncInput('');
                          setSyncLocalMsg({
                            type: 'success',
                            text: res.summary || 'ซิงค์ข้อมูลเรียบร้อยแล้ว',
                          });
                        } finally {
                          setSyncLoading(false);
                        }
                      }}
                      className="flex flex-col sm:flex-row gap-2"
                    >
                      <input
                        type="text"
                        value={syncInput}
                        onChange={(e) => setSyncInput(e.target.value)}
                        placeholder="วางลิงก์ซิงค์ หรือ รหัส SKL-SYNC:..."
                        className="flex-1 min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={syncLoading || !syncInput.trim()}
                        className="min-h-[42px] rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap"
                      >
                        {syncLoading ? 'กำลังซิงค์...' : 'ซิงค์ข้อมูล'}
                      </button>
                    </form>
                  )}

                  {onRestoreBackupFromHome && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        หรืออัปโหลดไฟล์สำรองข้อมูล .JSON เพื่อซิงค์ทุกหน้าทันที
                      </span>
                      <input
                        ref={jsonUploadRef}
                        type="file"
                        accept=".json,application/json"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          setSyncLocalMsg(null);
                          try {
                            const text = await file.text();
                            const bundle = parseBackupJsonText(text);
                            onRestoreBackupFromHome(bundle);
                            setSyncLocalMsg({
                              type: 'success',
                              text: `อัปโหลดและซิงค์ข้อมูลสำเร็จ (${bundle.properties.length} หอพัก · ${bundle.rooms.length} บิล)`,
                            });
                          } catch (err) {
                            setSyncLocalMsg({
                              type: 'error',
                              text:
                                err instanceof Error
                                  ? err.message
                                  : 'ไม่สามารถอ่านไฟล์ .JSON ได้',
                            });
                          }
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => jsonUploadRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                      >
                        <Upload className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                        <span>อัปโหลดไฟล์ .JSON</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
