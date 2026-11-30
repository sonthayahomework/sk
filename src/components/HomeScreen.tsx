import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Moon,
  Receipt,
  Settings2,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';

const REMEMBER_PREF_KEY = 'skledger_remember_pref_v1';

interface HomeScreenProps {
  needsSetup: boolean;
  isAuthenticated: boolean;
  backendUnavailable?: boolean;
  missingCloudflareConfig?: boolean;
  propertyCount: number;
  roomCount: number;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onEnterTenant: () => void;
  onEnterManage: () => void;
  onAuthSuccess: (token: string) => void;
  onLogout: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  needsSetup,
  isAuthenticated,
  backendUnavailable = false,
  missingCloudflareConfig = false,
  propertyCount,
  roomCount,
  theme,
  onToggleTheme,
  onEnterTenant,
  onEnterManage,
  onAuthSuccess,
  onLogout,
}) => {
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!passcode) {
      setError('กรุณากรอกรหัสผ่านระบบจัดการ');
      return;
    }

    if (needsSetup && passcode !== confirmPasscode) {
      setError('รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน');
      return;
    }

    setLoading(true);
    try {
      const endpoint = needsSetup ? '/api/auth/setup' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'SKLedger',
        },
        body: JSON.stringify({ passcode, rememberMe }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setError(
          'ไม่พบบริการยืนยันตัวตนฝั่งเซิร์ฟเวอร์ (กรุณาเปิดผ่าน Cloud Run หรือรัน npm start)'
        );
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'รหัสผ่านไม่ถูกต้อง');
        return;
      }

      if (typeof data?.token === 'string') {
        try {
          localStorage.setItem(REMEMBER_PREF_KEY, String(rememberMe));
        } catch {
          // ignore storage errors
        }
        onAuthSuccess(data.token);
      } else {
        setError('การตอบกลับจากเซิร์ฟเวอร์ไม่ถูกต้อง');
      }
    } catch {
      setError('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อตรวจสอบรหัสได้');
    } finally {
      setLoading(false);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-9 pr-10 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-teal-600 dark:focus:border-teal-500 focus:outline-none';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Header */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto max-w-5xl flex items-center justify-between px-4 sm:px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 dark:bg-teal-600 text-white shrink-0">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                SKLedger
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                ระบบบริหารหอพักและตรวจสอบค่าเช่าออนไลน์
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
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

      {/* Main Two-Column Entry */}
      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-8 sm:py-12">
        <div className="w-full max-w-4xl space-y-6">
          <div className="text-center space-y-1.5">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              เลือกโหมดเข้าใช้งาน
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              ดูแลทั้งหมด {propertyCount} หอพัก · {roomCount} รายการบิลในระบบ
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
            {/* Tenant Card - No Passcode */}
            <section className="flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm hover:border-teal-500/60 dark:hover:border-teal-500/60 transition-colors">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 dark:bg-teal-950/70 text-teal-700 dark:text-teal-300 border border-teal-200/70 dark:border-teal-800/70">
                    <Users className="h-5 w-5" />
                  </div>
                  <span className="rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    ไม่ต้องใส่รหัสผ่าน
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    สำหรับผู้เช่า
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    ตรวจสอบค่าเช่าห้อง ค่าไฟ-ค่าน้ำ ยอดค้างชำระ ข้อมูลเงินมัดจำ และเปิดดูหรือบันทึกใบแจ้งหนี้ PDF ได้ทันที
                  </p>
                </div>

                <ul className="space-y-2 pt-1 text-xs text-slate-600 dark:text-slate-300">
                  <li className="flex items-center gap-2">
                    <Receipt className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                    <span>เลือกดูบิลแยกตามหอพักและเลขห้องได้ทันที</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                    <span>เช็กสถานะการชำระและช่องทางโอนเงินของหอพัก</span>
                  </li>
                </ul>
              </div>

              <button
                type="button"
                onClick={onEnterTenant}
                className="mt-6 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-4 py-3 text-sm font-semibold text-white transition-colors"
              >
                <span>เข้าสู่หน้าผู้เช่า</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </section>

            {/* Management Card - Passcode Only */}
            <section className="flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                    <Settings2 className="h-5 w-5" />
                  </div>
                  <span
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                      isAuthenticated
                        ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300'
                        : 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {isAuthenticated ? 'จำรหัสผ่านไว้แล้ว' : 'ใช้รหัสผ่านระบบจัดการ'}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    สำหรับจัดการหอพัก
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {isAuthenticated
                      ? 'ระบบจดจำรหัสผ่านของคุณไว้แล้ว สามารถกดเข้าสู่หน้าจัดการบิล มิเตอร์ มัดจำ และพิมพ์ใบเสร็จรวม A4 ได้ทันที'
                      : needsSetup
                      ? 'ตั้งรหัสผ่านสำหรับเข้าใช้งานโหมดจัดการครั้งแรก (ไม่ต้องใช้ชื่อผู้ใช้)'
                      : 'กรอกรหัสผ่านระบบจัดการเพื่อแก้ไขบิล จดมิเตอร์ รับชำระ และสำรองข้อมูล'}
                  </p>
                </div>

                {backendUnavailable && !isAuthenticated && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      ไม่พบบริการ API สำหรับตรวจรหัส กรุณา Deploy ด้วย Cloudflare Pages (พร้อมโฟลเดอร์ <code className="font-mono">functions/</code>) หรือรัน <code className="font-mono">npm start</code>
                    </span>
                  </div>
                )}

                {missingCloudflareConfig && !isAuthenticated && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      รันบน Cloudflare Pages แล้ว! กรุณาตั้งค่าตัวแปร <code className="font-mono font-semibold">MANAGEMENT_PASSCODE</code> และ <code className="font-mono font-semibold">SESSION_SECRET</code> ใน Cloudflare Pages → Settings → Variables and Secrets แล้ว Deploy ใหม่
                    </span>
                  </div>
                )}

                {isAuthenticated ? (
                  <div className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 p-3.5 flex items-center gap-2.5 text-xs text-teal-800 dark:text-teal-200">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
                    <span>ยืนยันสิทธิ์ผู้ดูแลเรียบร้อยแล้ว ไม่ต้องกรอกรหัสซ้ำ</span>
                  </div>
                ) : (
                  <form
                    id="manage-unlock-form"
                    method="post"
                    autoComplete="on"
                    onSubmit={handleSubmit}
                    className="space-y-3"
                  >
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
                        {needsSetup
                          ? 'ตั้งรหัสผ่านระบบจัดการ'
                          : 'รหัสผ่านระบบจัดการ'}
                      </label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          id="sk-manage-passcode"
                          name="password"
                          type={showPasscode ? 'text' : 'password'}
                          inputMode="numeric"
                          autoComplete={needsSetup ? 'new-password' : 'current-password'}
                          required
                          value={passcode}
                          onChange={(e) => setPasscode(e.target.value)}
                          placeholder="กรอกรหัสผ่าน"
                          className={inputCls}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPasscode((prev) => !prev)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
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

                    {needsSetup && (
                      <div>
                        <label
                          htmlFor="sk-manage-confirm"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                        >
                          ยืนยันรหัสผ่านอีกครั้ง
                        </label>
                        <div className="relative">
                          <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                          <input
                            id="sk-manage-confirm"
                            name="confirmPasscode"
                            type={showPasscode ? 'text' : 'password'}
                            inputMode="numeric"
                            autoComplete="new-password"
                            required
                            value={confirmPasscode}
                            onChange={(e) => setConfirmPasscode(e.target.value)}
                            placeholder="กรอกรหัสผ่านอีกครั้ง"
                            className={inputCls}
                          />
                        </div>
                      </div>
                    )}

                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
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

              {isAuthenticated ? (
                <div className="mt-6 space-y-2">
                  <button
                    type="button"
                    onClick={onEnterManage}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white px-4 py-3 text-sm font-semibold text-white dark:text-slate-900 transition-colors"
                  >
                    <span>เข้าสู่ระบบจัดการหอพัก</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onLogout}
                    className="w-full text-center text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 py-1"
                  >
                    ล็อกโหมดจัดการ (ล้างการจำรหัสบนเครื่องนี้)
                  </button>
                </div>
              ) : (
                <button
                  type="submit"
                  form="manage-unlock-form"
                  disabled={loading}
                  className="mt-6 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white px-4 py-3 text-sm font-semibold text-white dark:text-slate-900 transition-colors disabled:opacity-60"
                >
                  <Lock className="h-4 w-4" />
                  <span>
                    {loading
                      ? 'กำลังตรวจสอบ...'
                      : needsSetup
                      ? 'บันทึกรหัสผ่านและเข้าจัดการ'
                      : 'ปลดล็อกเข้าสู่ระบบจัดการ'}
                  </span>
                </button>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
};
