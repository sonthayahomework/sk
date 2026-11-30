import { BackupBundle } from '../types/dorm';
import { parseBackupJsonText } from './backupExport';

export const SYNC_CHANNEL_NAME = 'skledger_sync_v1';

export const STORAGE_KEYS = {
  PROPERTIES: 'skledger_properties_v1',
  ROOMS: 'skledger_rooms_v1',
  DEPOSITS: 'skledger_deposits_v1',
  PERIOD: 'skledger_period_v1',
  THEME: 'skledger_theme_v1',
  SYNC_META: 'skledger_sync_meta_v1',
} as const;

export const LEGACY_STORAGE_KEYS: Record<string, string> = {
  [STORAGE_KEYS.PROPERTIES]: 'dormledger_properties_v1',
  [STORAGE_KEYS.ROOMS]: 'dormledger_rooms_v1',
  [STORAGE_KEYS.DEPOSITS]: 'dormledger_deposits_v1',
  [STORAGE_KEYS.PERIOD]: 'dormledger_period_v1',
  [STORAGE_KEYS.THEME]: 'dormledger_theme_v1',
};

const MAX_ENCODED_SYNC_CHARS = 1_500_000;
const MAX_DECODED_SYNC_BYTES = 4_000_000;

export type SyncMessage =
  | { type: 'DATA_UPDATED'; sourceId: string; updatedAt: string }
  | { type: 'AUTH_UPDATED'; sourceId: string; updatedAt: string };

export const TAB_CLIENT_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  try {
    return new BroadcastChannel(SYNC_CHANNEL_NAME);
  } catch {
    return null;
  }
}

export function broadcastSyncMessage(type: SyncMessage['type']): void {
  const updatedAt = new Date().toISOString();
  if (type === 'DATA_UPDATED') {
    try {
      localStorage.setItem(
        STORAGE_KEYS.SYNC_META,
        JSON.stringify({ updatedAt, sourceId: TAB_CLIENT_ID })
      );
    } catch {
      // ignore storage quota errors
    }
  }

  const ch = getChannel();
  if (!ch) return;
  try {
    const msg: SyncMessage = { type, sourceId: TAB_CLIENT_ID, updatedAt };
    ch.postMessage(msg);
  } catch {
    // ignore broadcast errors
  } finally {
    ch.close();
  }
}

export function subscribeSyncEvents(
  onDataUpdated: () => void,
  onAuthUpdated: () => void
): () => void {
  const ch = getChannel();
  const handleChannelMessage = (event: MessageEvent<SyncMessage>) => {
    const data = event.data;
    if (!data || data.sourceId === TAB_CLIENT_ID) return;
    if (data.type === 'DATA_UPDATED') {
      onDataUpdated();
    } else if (data.type === 'AUTH_UPDATED') {
      onAuthUpdated();
    }
  };

  if (ch) {
    ch.addEventListener('message', handleChannelMessage);
  }

  const dataKeys = new Set<string>([
    STORAGE_KEYS.PROPERTIES,
    STORAGE_KEYS.ROOMS,
    STORAGE_KEYS.DEPOSITS,
    STORAGE_KEYS.PERIOD,
    STORAGE_KEYS.THEME,
    STORAGE_KEYS.SYNC_META,
  ]);
  const authKeys = new Set<string>([
    'skledger_manage_lock_v1',
    'skledger_manage_remember_v1',
  ]);

  const handleStorage = (e: StorageEvent) => {
    if (!e.key) {
      onDataUpdated();
      onAuthUpdated();
      return;
    }
    if (dataKeys.has(e.key)) {
      onDataUpdated();
    } else if (authKeys.has(e.key)) {
      onAuthUpdated();
    }
  };

  window.addEventListener('storage', handleStorage);

  return () => {
    if (ch) {
      ch.removeEventListener('message', handleChannelMessage);
      ch.close();
    }
    window.removeEventListener('storage', handleStorage);
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  const CHUNK_SIZE = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const slice = bytes.subarray(i, i + CHUNK_SIZE);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const normalized = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function gzipBytes(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

async function gunzipBytes(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > MAX_DECODED_SYNC_BYTES) {
        await reader.cancel();
        throw new Error('ข้อมูลซิงค์มีขนาดใหญ่เกินกำหนด');
      }
      chunks.push(value);
    }
  }
  const merged = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export async function encodeSyncToken(bundle: BackupBundle): Promise<string> {
  const json = JSON.stringify(bundle);
  const encoded = new TextEncoder().encode(json);
  const rawBytes = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  rawBytes.set(encoded);

  if (typeof CompressionStream !== 'undefined') {
    try {
      const compressed = await gzipBytes(rawBytes);
      return `gz1.${bytesToBase64Url(compressed)}`;
    } catch {
      // fallback to plain encoding
    }
  }

  return `u1.${bytesToBase64Url(rawBytes)}`;
}

export async function decodeSyncToken(tokenInput: string): Promise<BackupBundle> {
  const trimmed = tokenInput.trim();
  if (!trimmed || trimmed.length > MAX_ENCODED_SYNC_CHARS) {
    throw new Error('รหัสหรือลิงก์ซิงค์ไม่ถูกต้องหรือมีขนาดเกินกำหนด');
  }

  const clean = trimmed.startsWith('SKL-SYNC:')
    ? trimmed.slice('SKL-SYNC:'.length).trim()
    : trimmed;

  let jsonText: string;

  if (clean.startsWith('gz1.')) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('เบราว์เซอร์นี้ไม่รองรับการถอดรหัสข้อมูลบีบอัด (กรุณาใช้ไฟล์ .JSON)');
    }
    const payload = clean.slice(4);
    const compressed = base64UrlToBytes(payload);
    const decompressed = await gunzipBytes(compressed);
    jsonText = new TextDecoder().decode(decompressed);
  } else if (clean.startsWith('u1.')) {
    const payload = clean.slice(3);
    const raw = base64UrlToBytes(payload);
    if (raw.byteLength > MAX_DECODED_SYNC_BYTES) {
      throw new Error('ข้อมูลซิงค์มีขนาดใหญ่เกินกำหนด');
    }
    jsonText = new TextDecoder().decode(raw);
  } else {
    throw new Error('รูปแบบรหัสซิงค์ไม่ถูกต้อง');
  }

  return parseBackupJsonText(jsonText);
}

export interface GeneratedSyncLinks {
  fullUrl: string;
  tenantUrl: string;
  syncCode: string;
}

export async function buildSyncLinks(
  bundle: BackupBundle
): Promise<GeneratedSyncLinks> {
  const token = await encodeSyncToken(bundle);
  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  return {
    fullUrl: `${baseUrl}#sync=${token}`,
    tenantUrl: `${baseUrl}#view=tenant&sync=${token}`,
    syncCode: `SKL-SYNC:${token}`,
  };
}

export function extractSyncFromInput(
  raw: string
): { token: string; viewMode?: 'tenant' | 'manage' } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('SKL-SYNC:')) {
    const token = trimmed.slice('SKL-SYNC:'.length).trim();
    return token ? { token } : null;
  }

  if (trimmed.startsWith('gz1.') || trimmed.startsWith('u1.')) {
    return { token: trimmed };
  }

  try {
    const parsed = new URL(trimmed, window.location.origin);
    const hashRaw = parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash;
    const hashParams = new URLSearchParams(hashRaw);
    const searchParams = parsed.searchParams;

    const token = hashParams.get('sync') || searchParams.get('sync');
    if (!token) return null;

    const viewRaw = hashParams.get('view') || searchParams.get('view');
    const viewMode =
      viewRaw === 'tenant' ? 'tenant' : viewRaw === 'manage' ? 'manage' : undefined;
    return { token, viewMode };
  } catch {
    return null;
  }
}

export function parseCurrentUrlSyncState(): {
  token: string | null;
  viewMode: 'tenant' | 'manage' | null;
} {
  try {
    const hashRaw = window.location.hash.startsWith('#')
      ? window.location.hash.slice(1)
      : window.location.hash;
    const hashParams = new URLSearchParams(hashRaw);
    const searchParams = new URLSearchParams(window.location.search);

    const token = hashParams.get('sync') || searchParams.get('sync');
    const viewRaw = hashParams.get('view') || searchParams.get('view');
    const viewMode =
      viewRaw === 'tenant' ? 'tenant' : viewRaw === 'manage' ? 'manage' : null;
    return { token, viewMode };
  } catch {
    return { token: null, viewMode: null };
  }
}

export function clearSyncParamFromUrl(preserveView?: 'tenant' | 'manage' | null): void {
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('sync');
    const hashRaw = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
    const hashParams = new URLSearchParams(hashRaw);
    hashParams.delete('sync');
    if (preserveView === 'tenant') {
      hashParams.set('view', 'tenant');
    } else {
      hashParams.delete('view');
    }
    const nextHash = hashParams.toString();
    url.hash = nextHash ? `#${nextHash}` : '';
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // ignore history API errors
  }
}
