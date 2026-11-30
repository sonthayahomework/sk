import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), '.skledger-data');
const AUTH_FILE = path.join(DATA_DIR, 'admin-auth.json');
const SESSION_COOKIE_NAME = 'skledger_session';

const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SHORT_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const REMEMBER_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const revokedTokens = new Set<string>();

interface StoredAdminAuth {
  adminId: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

interface TokenPayload {
  sub: string;
  exp: number;
  jti: string;
}

function getEnvCredentials(): { adminId: string; password: string } | null {
  const adminId = (process.env.ADMIN_ID || 'Sonthaya').trim();
  const password = process.env.ADMIN_PASSWORD || '580231';
  if (adminId.length > 0 && password.length > 0) {
    return { adminId, password };
  }
  return null;
}

function readStoredAdminAuth(): StoredAdminAuth | null {
  try {
    if (!fs.existsSync(AUTH_FILE)) return null;
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as StoredAdminAuth;
    if (
      typeof parsed?.adminId === 'string' &&
      typeof parsed?.salt === 'string' &&
      typeof parsed?.passwordHash === 'string'
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function safeEqualText(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function hashPasswordScrypt(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function signSessionToken(adminId: string, ttlMs = SHORT_TOKEN_TTL_MS): string {
  const payload: TokenPayload = {
    sub: adminId,
    exp: Date.now() + ttlMs,
    jti: crypto.randomBytes(12).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): TokenPayload | null {
  if (!token || revokedTokens.has(token)) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as TokenPayload;
    if (
      typeof parsed?.sub !== 'string' ||
      typeof parsed?.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

function extractCookieToken(req: Request): string | null {
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

function setPersistentSessionCookie(res: Response, token: string): void {
  const maxAgeSec = Math.floor(REMEMBER_TOKEN_TTL_MS / 1000);
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(
      token
    )}; Max-Age=${maxAgeSec}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function verifyMutationOrigin(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'SKLedger') {
    return true;
  }
  const origin = req.headers.origin;
  const expectedHost =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : undefined) || req.headers.host;
  if (!origin || !expectedHost) {
    return false;
  }
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host === expectedHost;
  } catch {
    return false;
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/auth/status', (req: Request, res: Response) => {
    const envCreds = getEnvCredentials();
    const stored = readStoredAdminAuth();
    const needsSetup = !envCreds && !stored;

    const bearerToken = extractBearerToken(req);
    const cookieToken = extractCookieToken(req);
    const candidateToken = bearerToken || cookieToken;
    const verified = candidateToken ? verifySessionToken(candidateToken) : null;

    res.json({
      needsSetup,
      authenticated: Boolean(verified),
      adminId: verified?.sub || null,
      token: verified ? candidateToken : null,
    });
  });

  app.post('/api/auth/setup', (req: Request, res: Response) => {
    if (!verifyMutationOrigin(req)) {
      res.status(403).json({ error: 'ไม่อนุญาตให้ส่งคำขอข้ามโดเมน' });
      return;
    }

    const envCreds = getEnvCredentials();
    const existing = readStoredAdminAuth();
    if (envCreds || existing) {
      res.status(409).json({
        error: 'บัญชีผู้ดูแลระบบถูกตั้งค่าไว้แล้ว กรุณาเข้าสู่ระบบตามปกติ',
      });
      return;
    }

    const body = req.body as {
      adminId?: unknown;
      password?: unknown;
      rememberMe?: unknown;
    };
    const adminId = typeof body?.adminId === 'string' ? body.adminId.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const rememberMe = Boolean(body?.rememberMe);

    if (adminId.length < 2 || adminId.length > 64) {
      res.status(400).json({
        error: 'กรุณาระบุ Admin ID ความยาว 2–64 ตัวอักษร',
      });
      return;
    }
    if (password.length < 4 || password.length > 128) {
      res.status(400).json({
        error: 'กรุณาระบุรหัสผ่านความยาว 4–128 ตัวอักษร',
      });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPasswordScrypt(password, salt);
    const record: StoredAdminAuth = {
      adminId,
      salt,
      passwordHash,
      createdAt: new Date().toISOString(),
    };

    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(AUTH_FILE, JSON.stringify(record, null, 2), {
        encoding: 'utf8',
        flag: 'wx',
        mode: 0o600,
      });
    } catch {
      res.status(409).json({
        error: 'บัญชีผู้ดูแลระบบถูกตั้งค่าไปแล้ว',
      });
      return;
    }

    const ttl = rememberMe ? REMEMBER_TOKEN_TTL_MS : SHORT_TOKEN_TTL_MS;
    const token = signSessionToken(adminId, ttl);
    if (rememberMe) {
      setPersistentSessionCookie(res, token);
    } else {
      clearSessionCookie(res);
    }
    res.status(201).json({ token, adminId });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    if (!verifyMutationOrigin(req)) {
      res.status(403).json({ error: 'ไม่อนุญาตให้ส่งคำขอข้ามโดเมน' });
      return;
    }

    const body = req.body as {
      adminId?: unknown;
      password?: unknown;
      rememberMe?: unknown;
    };
    const adminId = typeof body?.adminId === 'string' ? body.adminId.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const rememberMe = Boolean(body?.rememberMe);

    if (!adminId || !password) {
      res.status(400).json({ error: 'กรุณากรอก Admin ID และรหัสผ่านให้ครบถ้วน' });
      return;
    }

    const envCreds = getEnvCredentials();
    if (envCreds) {
      const idOk = safeEqualText(adminId, envCreds.adminId);
      const passOk = safeEqualText(password, envCreds.password);
      if (!idOk || !passOk) {
        res.status(401).json({ error: 'Admin ID หรือรหัสผ่านไม่ถูกต้อง' });
        return;
      }
      const ttl = rememberMe ? REMEMBER_TOKEN_TTL_MS : SHORT_TOKEN_TTL_MS;
      const token = signSessionToken(envCreds.adminId, ttl);
      if (rememberMe) {
        setPersistentSessionCookie(res, token);
      } else {
        clearSessionCookie(res);
      }
      res.json({ token, adminId: envCreds.adminId });
      return;
    }

    const stored = readStoredAdminAuth();
    if (!stored) {
      res.status(403).json({
        error: 'ยังไม่ได้ตั้งค่าบัญชีผู้ดูแลระบบ กรุณาตั้งค่าผู้ดูแลระบบก่อนเข้าใช้งาน',
        needsSetup: true,
      });
      return;
    }

    const idOk = safeEqualText(adminId, stored.adminId);
    const candidateHashHex = hashPasswordScrypt(password, stored.salt);
    const storedHashBuf = Buffer.from(stored.passwordHash, 'hex');
    const candidateBuf = Buffer.from(candidateHashHex, 'hex');
    const passOk =
      storedHashBuf.length === candidateBuf.length &&
      crypto.timingSafeEqual(storedHashBuf, candidateBuf);

    if (!idOk || !passOk) {
      res.status(401).json({ error: 'Admin ID หรือรหัสผ่านไม่ถูกต้อง' });
      return;
    }

    const ttl = rememberMe ? REMEMBER_TOKEN_TTL_MS : SHORT_TOKEN_TTL_MS;
    const token = signSessionToken(stored.adminId, ttl);
    if (rememberMe) {
      setPersistentSessionCookie(res, token);
    } else {
      clearSessionCookie(res);
    }
    res.json({ token, adminId: stored.adminId });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const token = extractBearerToken(req) || extractCookieToken(req);
    const verified = token ? verifySessionToken(token) : null;
    if (!verified) {
      res.status(401).json({ error: 'ไม่ได้เข้าสู่ระบบหรือเซสชันหมดอายุ' });
      return;
    }
    res.json({ adminId: verified.sub });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    if (!verifyMutationOrigin(req)) {
      res.status(403).json({ error: 'ไม่อนุญาตให้ส่งคำขอข้ามโดเมน' });
      return;
    }
    const bearer = extractBearerToken(req);
    const cookieToken = extractCookieToken(req);
    if (bearer) revokedTokens.add(bearer);
    if (cookieToken) revokedTokens.add(cookieToken);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SKLedger server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SKLedger server:', err);
  process.exit(1);
});
