import { StoredPasscodeLock } from '../types/dorm';
import {
  cloudFetchPasscodeLock,
  cloudSetupPasscodeLock,
  cloudUpdatePasscodeLock,
} from './firestoreSync';
import { broadcastSyncMessage } from './syncEngine';

const LOCK_STORAGE_KEY = 'skledger_manage_lock_v1';
const REMEMBER_STORAGE_KEY = 'skledger_manage_remember_v1';
const REMEMBER_TTL_MS = 180 * 24 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 100_000;

interface StoredRememberState {
  unlocked: true;
  unlockedAt: number;
  expiresAt: number;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function hashPasscodePbkdf2(
  passcode: string,
  saltHex: string
): Promise<string> {
  if (!window.crypto?.subtle) {
    throw new Error('เบราว์เซอร์ไม่รองรับ Web Crypto (ต้องใช้งานผ่าน HTTPS หรือ localhost)');
  }
  const saltBytes = fromHex(saltHex);
  if (!saltBytes) throw new Error('Invalid salt');

  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passcode),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const derived = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return toHex(new Uint8Array(derived));
}

export function readStoredLock(): StoredPasscodeLock | null {
  try {
    const raw = localStorage.getItem(LOCK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredPasscodeLock;
    if (
      typeof parsed?.salt === 'string' &&
      typeof parsed?.passcodeHash === 'string' &&
      parsed.salt.length > 0 &&
      parsed.passcodeHash.length > 0
    ) {
      return {
        salt: parsed.salt,
        passcodeHash: parsed.passcodeHash,
        createdAt:
          typeof parsed.createdAt === 'string' && parsed.createdAt
            ? parsed.createdAt
            : new Date().toISOString(),
        ...(typeof parsed.updatedAt === 'string' && parsed.updatedAt
          ? { updatedAt: parsed.updatedAt }
          : {}),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function syncCloudPasscodeLock(cloudLock: StoredPasscodeLock | null): void {
  if (!cloudLock) return;
  try {
    const existing = readStoredLock();
    if (
      existing &&
      existing.salt === cloudLock.salt &&
      existing.passcodeHash === cloudLock.passcodeHash &&
      existing.createdAt === cloudLock.createdAt &&
      existing.updatedAt === cloudLock.updatedAt
    ) {
      return;
    }
    localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(cloudLock));
  } catch {
    // ignore storage errors
  }
}

function persistRememberState(rememberMe: boolean): void {
  try {
    if (!rememberMe) {
      localStorage.removeItem(REMEMBER_STORAGE_KEY);
      return;
    }
    const now = Date.now();
    const state: StoredRememberState = {
      unlocked: true,
      unlockedAt: now,
      expiresAt: now + REMEMBER_TTL_MS,
    };
    localStorage.setItem(REMEMBER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function hasConfiguredPasscode(): boolean {
  return readStoredLock() !== null;
}

export function isRememberedUnlocked(): boolean {
  try {
    const raw = localStorage.getItem(REMEMBER_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as StoredRememberState;
    if (
      parsed?.unlocked === true &&
      typeof parsed?.expiresAt === 'number' &&
      parsed.expiresAt > Date.now()
    ) {
      // Slide expiration window forward on active visit
      persistRememberState(true);
      return true;
    }
    localStorage.removeItem(REMEMBER_STORAGE_KEY);
    return false;
  } catch {
    return false;
  }
}

export async function setupPasscode(
  passcode: string,
  rememberMe: boolean,
  fallbackPeriod = '2026-11'
): Promise<{ ok: boolean; alreadyConfigured?: boolean; error?: string }> {
  if (readStoredLock()) {
    return {
      ok: false,
      alreadyConfigured: true,
      error: 'รหัสผ่านระบบจัดการถูกตั้งค่าไว้แล้ว กรุณากรอกรหัสผ่านเพื่อเข้าใช้งาน',
    };
  }
  if (passcode.length < 4 || passcode.length > 128) {
    return {
      ok: false,
      error: 'กรุณากำหนดรหัสผ่านความยาว 4–128 ตัวอักษร',
    };
  }

  try {
    const salt = toHex(
      window.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)))
    );
    const passcodeHash = await hashPasscodePbkdf2(passcode, salt);
    const nowIso = new Date().toISOString();
    const record: StoredPasscodeLock = {
      salt,
      passcodeHash,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const cloudRes = await cloudSetupPasscodeLock(record, fallbackPeriod);
    if (!cloudRes.created) {
      syncCloudPasscodeLock(cloudRes.lock);
      broadcastSyncMessage('AUTH_UPDATED');
      return {
        ok: false,
        alreadyConfigured: true,
        error:
          'รหัสผ่านระบบจัดการถูกตั้งค่าไว้แล้วจากอุปกรณ์อื่น กรุณากรอกรหัสผ่านเพื่อเข้าใช้งาน',
      };
    }

    syncCloudPasscodeLock(cloudRes.lock);
    persistRememberState(rememberMe);
    broadcastSyncMessage('AUTH_UPDATED');
    return { ok: true };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    const isWebCrypto = rawMsg.includes('Web Crypto');
    return {
      ok: false,
      error: isWebCrypto
        ? rawMsg
        : 'ไม่สามารถบันทึกรหัสผ่านขึ้นระบบกลางได้ กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง',
    };
  }
}

export async function verifyPasscode(
  passcode: string,
  rememberMe: boolean
): Promise<{ ok: boolean; error?: string }> {
  if (!passcode) {
    return { ok: false, error: 'กรุณากรอกรหัสผ่านระบบจัดการ' };
  }

  let stored = readStoredLock();
  try {
    const cloudLock = await cloudFetchPasscodeLock();
    if (cloudLock) {
      syncCloudPasscodeLock(cloudLock);
      stored = cloudLock;
    }
  } catch {
    // Fall back to locally cached lock when offline
  }

  if (!stored) {
    return {
      ok: false,
      error: 'ยังไม่ได้ตั้งค่ารหัสผ่านระบบจัดการ กรุณาตั้งรหัสผ่านครั้งแรกก่อน',
    };
  }

  try {
    const candidateHash = await hashPasscodePbkdf2(passcode, stored.salt);
    const storedBytes = fromHex(stored.passcodeHash);
    const candidateBytes = fromHex(candidateHash);
    const match =
      Boolean(storedBytes && candidateBytes) &&
      timingSafeEqualBytes(storedBytes!, candidateBytes!);

    if (!match) {
      return { ok: false, error: 'รหัสผ่านไม่ถูกต้อง' };
    }

    persistRememberState(rememberMe);
    broadcastSyncMessage('AUTH_UPDATED');
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'ไม่สามารถตรวจสอบรหัสผ่านได้',
    };
  }
}

export async function changePasscode(
  currentPasscode: string,
  newPasscode: string,
  rememberMe: boolean,
  fallbackPeriod = '2026-11'
): Promise<{ ok: boolean; error?: string }> {
  if (!currentPasscode) {
    return { ok: false, error: 'กรุณากรอกรหัสผ่านเดิมเพื่อยืนยัน' };
  }
  if (newPasscode.length < 4 || newPasscode.length > 128) {
    return {
      ok: false,
      error: 'กรุณาระบุรหัสผ่านใหม่ความยาว 4–128 ตัวอักษร',
    };
  }

  let stored = readStoredLock();
  try {
    const cloudLock = await cloudFetchPasscodeLock();
    if (cloudLock) {
      syncCloudPasscodeLock(cloudLock);
      stored = cloudLock;
    }
  } catch {
    // Fall back to cached lock check; cloud update below still enforces online write
  }

  if (!stored) {
    return {
      ok: false,
      error: 'ยังไม่ได้ตั้งค่ารหัสผ่านระบบจัดการ',
    };
  }

  try {
    const currentHash = await hashPasscodePbkdf2(currentPasscode, stored.salt);
    const storedBytes = fromHex(stored.passcodeHash);
    const currentBytes = fromHex(currentHash);
    const match =
      Boolean(storedBytes && currentBytes) &&
      timingSafeEqualBytes(storedBytes!, currentBytes!);

    if (!match) {
      return { ok: false, error: 'รหัสผ่านเดิมไม่ถูกต้อง' };
    }

    const newSalt = toHex(
      window.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)))
    );
    const newHash = await hashPasscodePbkdf2(newPasscode, newSalt);
    const updated: StoredPasscodeLock = {
      salt: newSalt,
      passcodeHash: newHash,
      createdAt: stored.createdAt,
      updatedAt: new Date().toISOString(),
    };

    try {
      await cloudUpdatePasscodeLock(updated, fallbackPeriod);
    } catch {
      return {
        ok: false,
        error:
          'ไม่สามารถบันทึกรหัสผ่านใหม่ขึ้นระบบกลางได้ กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต',
      };
    }

    syncCloudPasscodeLock(updated);
    persistRememberState(rememberMe);
    broadcastSyncMessage('AUTH_UPDATED');
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'ไม่สามารถบันทึกรหัสผ่านใหม่ได้',
    };
  }
}

export function lockManagement(): void {
  try {
    localStorage.removeItem(REMEMBER_STORAGE_KEY);
    broadcastSyncMessage('AUTH_UPDATED');
  } catch {
    // ignore storage errors
  }
}
