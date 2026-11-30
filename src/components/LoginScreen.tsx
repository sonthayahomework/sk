import React, { useState } from 'react';
import {
  AlertCircle,
  Building2,
  Eye,
  EyeOff,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';

const REMEMBERED_ID_KEY = 'skledger_remembered_id_v1';
const REMEMBER_PREF_KEY = 'skledger_remember_pref_v1';

interface LoginScreenProps {
  needsSetup: boolean;
  backendUnavailable?: boolean;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onAuthSuccess: (token: string, adminId: string) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  needsSetup,
  backendUnavailable = false,
  theme,
  onToggleTheme,
  onAuthSuccess,
}) => {
  const [adminId, setAdminId] = useState(() => {
    try {
      return localStorage.getItem(REMEMBERED_ID_KEY) || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(() => {
    try {
      const saved = localStorage.getItem(REMEMBER_PREF_KEY);
      return saved === null ? true : saved !== 'false';
    } catch {
      return true;
    }
  });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedId = adminId.trim();
    if (!trimmedId || !password) {
      setError('กรุณากรอกรหัสผู้ใช้ (ID) และรหัสผ่านให้ครบถ้วน');
      return;
    }

    if (needsSetup && password !== confirmPassword) {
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
        body: JSON.stringify({ adminId: trimmedId, password, rememberMe }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setError(
          'ไม่พบบริการยืนยันตัวตนฝั่งเซิร์ฟเวอร์ (กรุณารันด้วย npm start / Cloud Run)'
        );
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'ไม่สามารถเข้าสู่ระบบได้');
        return;
      }

      if (typeof data?.token === 'string' && typeof data?.adminId === 'string') {
        try {
          localStorage.setItem(REMEMBER_PREF_KEY, String(rememberMe));
          if (rememberMe) {
            localStorage.setItem(REMEMBERED_ID_KEY, data.adminId);
          } else {
            localStorage.removeItem(REMEMBERED_ID_KEY);
          }
        } catch {
          // ignore storage errors
        }
        onAuthSuccess(data.token, data.adminId);
      } else {
        setError('การตอบกลับจากเซิร์ฟเวอร์ไม่ถูกต้อง');
      }
    } catch {
      setError('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อตรวจสอบสิทธิ์ได้');
    } finally {
      setLoading(false);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-9 pr-10 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-teal-600 dark:focus:border-teal-500 focus:outline-none';

  return (
    <div className="min-h-screen flex flex-col justify-center items-center bg-slate-50 dark:bg-slate-950 px-4 py-8">
      <div className="fixed top-4 right-4">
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

      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
        <div className="border-b border-slate-200 dark:border-slate-800 px-6 py-5 bg-slate-50/70 dark:bg-slate-950/60">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 dark:bg-teal-600 text-white shrink-0">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                SKLedger
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                ระบบบริหารค่าห้องหอพักหลายแห่ง
              </p>
            </div>
          </div>
        </div>

        <form
          method="post"
          autoComplete="on"
          onSubmit={handleSubmit}
          className="p-6 space-y-4"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <ShieldCheck className="h-4 w-4 text-teal-600 dark:text-teal-400" />
              <span>
                {needsSetup
                  ? 'ตั้งค่า Admin ID และรหัสผ่านใหม่'
                  : 'เข้าสู่ระบบผู้ดูแล (Admin Login)'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {needsSetup
                ? 'กำหนดรหัส Admin ID และรหัสผ่านสำหรับใช้งานระบบ SKLedger พร้อมจดจำการเข้าสู่ระบบอัตโนมัติ'
                : 'กรอก Admin ID และรหัสผ่านเพื่อเข้าจัดการข้อมูลหอพัก'}
            </p>
          </div>

          {backendUnavailable && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                โฮสติ้งปัจจุบันเป็นแบบ Static (ไม่มีเซิร์ฟเวอร์ API) กรุณาเปิดผ่าน Cloud Run หรือรันเซิร์ฟเวอร์ <code className="font-mono">npm start</code> เพื่อเข้าสู่ระบบ
              </span>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="sk-admin-id"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Admin ID
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="sk-admin-id"
                name="username"
                type="text"
                autoComplete="username"
                required
                value={adminId}
                onChange={(e) => setAdminId(e.target.value)}
                placeholder="กรอก Admin ID"
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="sk-admin-password"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              รหัสผ่าน (Password)
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="sk-admin-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={needsSetup ? 'new-password' : 'current-password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="กรอกรหัสผ่าน"
                className={inputCls}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
              >
                {showPassword ? (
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
                htmlFor="sk-admin-confirm"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                ยืนยันรหัสผ่านอีกครั้ง
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="sk-admin-confirm"
                  name="confirmPassword"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="กรอกรหัสผ่านอีกครั้ง"
                  className={inputCls}
                />
              </div>
            </div>
          )}

          <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none pt-0.5">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-teal-600 focus:ring-teal-500"
            />
            <span>จำรหัสและเข้าสู่ระบบอัตโนมัติเสมอ</span>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-60"
          >
            {loading
              ? 'กำลังตรวจสอบ...'
              : needsSetup
              ? 'บันทึก Admin ID / รหัสผ่าน และเข้าสู่ระบบ'
              : 'เข้าสู่ระบบ'}
          </button>
        </form>
      </div>
    </div>
  );
};
