import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), '.skledger-data');
const AUTH_FILE = path.join(DATA_DIR, 'management-auth.json');
const SESSION_COOKIE_NAME = 'skledger_session';

const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SHORT_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const REMEMBER_TOKEN_TTL_MS = 180 * 24 * 60 * 60 * 1000;
const revokedTokens = new Set<string>();

interface StoredManagementAuth {
  salt: string;
  passcodeHash: string;
  createdAt: string;
  updatedAt?: string;
}

interface TokenPayload {
  role: 'manager';
  exp: number;
  jti: string;
}

function getEnvPasscode(): string | null {
  const passcode =
    process.env.MANAGEMENT_PASSCODE || process.env.ADMIN_PASSWORD || '';
  return passcode.length > 0 ? passcode : null;
}

function readStoredManagementAuth(): StoredManagementAuth | null {
  try {
    if (!fs.existsSync(AUTH_FILE)) return null;
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as StoredManagementAuth;
    if (
      typeof parsed?.salt === 'string' &&
      typeof parsed?.passcodeHash === 'string'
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

function hashPasscodeScrypt(passcode: string, salt: string): string {
  return crypto.scryptSync(passcode, salt, 64).toString('hex');
}

function signSessionToken(ttlMs = REMEMBER_TOKEN_TTL_MS): string {
  const payload: TokenPayload = {
    role: 'manager',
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
      parsed?.role !== 'manager' ||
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

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const forwardedProto = req.headers['x-forwarded-proto'];
  if (typeof forwardedProto === 'string') {
    return forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return false;
}

function setPersistentSessionCookie(
  req: Request,
  res: Response,
  token: string
): void {
  const maxAgeSec = Math.floor(REMEMBER_TOKEN_TTL_MS / 1000);
  const attrs = isHttpsRequest(req)
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(
      token
    )}; Max-Age=${maxAgeSec}; Path=/; ${attrs}`
  );
}

function clearSessionCookie(req: Request, res: Response): void {
  const attrs = isHttpsRequest(req)
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Max-Age=0; Path=/; ${attrs}`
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
    const envPasscode = getEnvPasscode();
    const stored = readStoredManagementAuth();
    const needsSetup = !envPasscode && !stored;

    const bearerToken = extractBearerToken(req);
    const cookieToken = extractCookieToken(req);
    const candidateToken = bearerToken || cookieToken;
    const verified = candidateToken ? verifySessionToken(candidateToken) : null;

    let responseToken = verified ? candidateToken : null;
    if (verified && cookieToken) {
      const remaining = verified.exp - Date.now();
      if (remaining < REMEMBER_TOKEN_TTL_MS / 2) {
        responseToken = signSessionToken(REMEMBER_TOKEN_TTL_MS);
      }
      if (responseToken) {
        setPersistentSessionCookie(req, res, responseToken);
      }
    }

    res.json({
      needsSetup,
      envManaged: Boolean(envPasscode),
      authenticated: Boolean(verified),
      token: responseToken,
    });
  });

  app.post('/api/auth/setup', (req: Request, res: Response) => {
    if (!verifyMutationOrigin(req)) {
      res.status(403).json({ error: 'ไม่อนุญาตให้ส่งคำขอข้ามโดเมน' });
      return;
    }

    const envPasscode = getEnvPasscode();
    const existing = readStoredManagementAuth();
    if (envPasscode || existing) {
      res.status(409).json({
        error: 'รหัสผ่านระบบจัดการถูกตั้งค่าไว้แล้ว กรุณากรอกรหัสผ่านเพื่อเข้าใช้งาน',
      });
      return;
    }

    const body = req.body as {
      passcode?: unknown;
      rememberMe?: unknown;
    };
    const passcode = typeof body?.passcode === 'string' ? body.passcode : '';
    const rememberMe = body?.rememberMe !== false;

    if (passcode.length < 4 || passcode.length > 128) {
      res.status(400).json({
        error: 'กรุณากำหนดรหัสผ่านความยาว 4–128 ตัวอักษร',
      });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const passcodeHash = hashPasscodeScrypt(passcode, salt);
    const record: StoredManagementAuth = {
      salt,
      passcodeHash,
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
        error: 'รหัสผ่านระบบจัดการถูกตั้งค่าไปแล้ว',
      });
      return;
    }

    const ttl = rememberMe ? REMEMBER_TOKEN_TTL_MS : SHORT_TOKEN_TTL_MS;
    const token = signSessionToken(ttl);
    if (rememberMe) {
      setPersistentSessionCookie(req, res, token);
    } else {
      clearSessionCookie(req, res);
    }
    res.status(201).json({ token });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    if (!verifyMutationOrigin(req)) {
      res.status(403).json({ error: 'ไม่อนุญาตให้ส่งคำขอข้ามโดเมน' });
      return;
    }

    const body = req.body as {
      passcode?: unknown;
      rememberMe?: unknown;
    };
    const passcode = typeof body?.passcode === 'string' ? body.passcode : '';
    const rememberMe = body?.rememberMe !== false;

    if (!passcode) {
      res.status(400).json({ error: 'กรุณากรอกรหัสผ่านระบบจัดการ' });
      return;
    }

    const envPasscode = getEnvPasscode();
    if (envPasscode) {
      if (!safeEqualText(passcode, envPasscode)) {
        res.status(401).json({ error: 'รหัสผ่านไม่ถูกต้อง' });
        return;
      }
      const ttl = rememberMe ? REMEMBER_TOKEN_TTL_MS : SHORT_TOKEN_TTL_MS;
      const token = signSessionToken(ttl);
      if (rememberMe) {
        setPersistentSessionCookie(req, res, token);
      } else {
        clearSessionCookie(req, res);
      }
      res.json({ token });
      return;
    }

    const stored = readStoredManagementAuth();
    if (!stored) {
      res.status(403).json({
        error: 'ยังไม่ได้ตั้งค่ารหัสผ่านระบบจัดการ กรุณากำหนดรหัสผ่านก่อนเข้าใช้งาน',
        needsSetup: true,
      });
      return;
    }

    const candidateHashHex = hashPasscodeScrypt(passcode, stored.salt);
    const storedHashBuf = Buffer.from(stored.passcodeHash, 'hex');
    const candidateBuf = Buffer.from(candidateHashHex, 'hex');
    const passOk =
      storedHashBuf.length === candidateBuf.length &&
      crypto.timingSafeEqual(storedHashBuf, candidateBuf);

    if (!passOk) {
      res.status(401).json({ error: 'รหัสผ่านไม่ถูกต้อง' });
      return;
    }

    const ttl = rememberMe ? REMEMBER_TOKEN_TTL_MS : SHORT_TOKEN_TTL_MS;
    const token = signSessionToken(ttl);
    if (rememberMe) {
      setPersistentSessionCookie(req, res, token);
    } else {
      clearSessionCookie(req, res);
    }
    res.json({ token });
  });

  app.post('/api/auth/credentials', (req: Request, res: Response) => {
    if (!verifyMutationOrigin(req)) {
      res.status(403).json({ error: 'ไม่อนุญาตให้ส่งคำขอข้ามโดเมน' });
      return;
    }

    const currentToken = extractBearerToken(req) || extractCookieToken(req);
    const verified = currentToken ? verifySessionToken(currentToken) : null;
    if (!verified) {
      res.status(401).json({ error: 'ไม่ได้เข้าสู่ระบบหรือเซสชันหมดอายุ' });
      return;
    }

    const envPasscode = getEnvPasscode();
    if (envPasscode) {
      res.status(409).json({
        error:
          'รหัสผ่านถูกกำหนดผ่านค่าแวดล้อมเซิร์ฟเวอร์ (MANAGEMENT_PASSCODE) กรุณาแก้ไขในการตั้งค่า Secrets',
      });
      return;
    }

    const stored = readStoredManagementAuth();
    if (!stored) {
      res.status(404).json({
        error: 'ไม่พบข้อมูลรหัสผ่านระบบจัดการ กรุณาตั้งรหัสใหม่',
      });
      return;
    }

    const body = req.body as {
      currentPasscode?: unknown;
      newPasscode?: unknown;
      rememberMe?: unknown;
    };
    const currentPasscode =
      typeof body?.currentPasscode === 'string' ? body.currentPasscode : '';
    const newPasscode =
      typeof body?.newPasscode === 'string' ? body.newPasscode : '';
    const rememberMe = body?.rememberMe !== false;

    if (!currentPasscode) {
      res.status(400).json({ error: 'กรุณากรอกรหัสผ่านเดิมเพื่อยืนยัน' });
      return;
    }

    const candidateHashHex = hashPasscodeScrypt(currentPasscode, stored.salt);
    const storedHashBuf = Buffer.from(stored.passcodeHash, 'hex');
    const candidateBuf = Buffer.from(candidateHashHex, 'hex');
    const passOk =
      storedHashBuf.length === candidateBuf.length &&
      crypto.timingSafeEqual(storedHashBuf, candidateBuf);

    if (!passOk) {
      res.status(401).json({ error: 'รหัสผ่านเดิมไม่ถูกต้อง' });
      return;
    }

    if (newPasscode.length < 4 || newPasscode.length > 128) {
      res.status(400).json({
        error: 'กรุณาระบุรหัสผ่านใหม่ความยาว 4–128 ตัวอักษร',
      });
      return;
    }

    const newSalt = crypto.randomBytes(16).toString('hex');
    const newHash = hashPasscodeScrypt(newPasscode, newSalt);
    const updatedRecord: StoredManagementAuth = {
      salt: newSalt,
      passcodeHash: newHash,
      createdAt: stored.createdAt,
      updatedAt: new Date().toISOString(),
    };

    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(AUTH_FILE, JSON.stringify(updatedRecord, null, 2), {
        encoding: 'utf8',
        mode: 0o600,
      });
    } catch {
      res.status(500).json({ error: 'ไม่สามารถบันทึกรหัสผ่านใหม่ได้' });
      return;
    }

    if (currentToken) revokedTokens.add(currentToken);
    const ttl = rememberMe ? REMEMBER_TOKEN_TTL_MS : SHORT_TOKEN_TTL_MS;
    const nextToken = signSessionToken(ttl);
    if (rememberMe) {
      setPersistentSessionCookie(req, res, nextToken);
    } else {
      clearSessionCookie(req, res);
    }
    res.json({ token: nextToken });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const cookieToken = extractCookieToken(req);
    const token = extractBearerToken(req) || cookieToken;
    const verified = token ? verifySessionToken(token) : null;
    if (!verified) {
      res.status(401).json({ error: 'ไม่ได้เข้าสู่ระบบหรือเซสชันหมดอายุ' });
      return;
    }
    if (cookieToken) {
      setPersistentSessionCookie(req, res, cookieToken);
    }
    res.json({ authenticated: true });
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
    clearSessionCookie(req, res);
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
