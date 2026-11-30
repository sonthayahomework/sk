interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

interface CloudflareEnv {
  MANAGEMENT_PASSCODE?: string;
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
  SKLEDGER_AUTH?: KVNamespaceLike;
}

interface PagesContext {
  request: Request;
  env: CloudflareEnv;
  params: {
    route?: string | string[];
  };
}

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

const SESSION_COOKIE_NAME = 'skledger_session';
const KV_AUTH_KEY = 'management_auth_v1';
const SHORT_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const REMEMBER_TOKEN_TTL_MS = 180 * 24 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 100_000;

let fallbackSecretBytes: Uint8Array<ArrayBuffer> | null = null;
const revokedTokens = new Set<string>();

function getSessionSecretBytes(env: CloudflareEnv): Uint8Array<ArrayBuffer> {
  const configured = env.SESSION_SECRET || '';
  if (configured.length > 0) {
    return new TextEncoder().encode(configured) as Uint8Array<ArrayBuffer>;
  }
  if (!fallbackSecretBytes) {
    fallbackSecretBytes = crypto.getRandomValues(
      new Uint8Array(new ArrayBuffer(32))
    );
  }
  return fallbackSecretBytes;
}

function getEnvPasscode(env: CloudflareEnv): string | null {
  const passcode = env.MANAGEMENT_PASSCODE || env.ADMIN_PASSWORD || '';
  return passcode.length > 0 ? passcode : null;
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

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str: string): Uint8Array<ArrayBuffer> | null {
  try {
    const padded = str.replace(/-/g, '+').replace(/_/g, '/') +
      '==='.slice((str.length + 3) % 4);
    const bin = atob(padded);
    const out = new Uint8Array(new ArrayBuffer(bin.length));
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function safeEqualText(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  return timingSafeEqualBytes(new Uint8Array(hashA), new Uint8Array(hashB));
}

async function hashPasscodePbkdf2(
  passcode: string,
  saltHex: string
): Promise<string> {
  const saltBytes = fromHex(saltHex);
  if (!saltBytes) throw new Error('Invalid salt');
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passcode),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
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

async function getHmacKey(env: CloudflareEnv): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    getSessionSecretBytes(env),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

async function signSessionToken(
  env: CloudflareEnv,
  ttlMs = REMEMBER_TOKEN_TTL_MS
): Promise<string> {
  const jtiBytes = crypto.getRandomValues(new Uint8Array(12));
  const payload: TokenPayload = {
    role: 'manager',
    exp: Date.now() + ttlMs,
    jti: toHex(jtiBytes),
  };
  const encoded = toBase64Url(
    new TextEncoder().encode(JSON.stringify(payload))
  );
  const key = await getHmacKey(env);
  const sigBuf = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(encoded)
  );
  const sig = toBase64Url(new Uint8Array(sigBuf));
  return `${encoded}.${sig}`;
}

async function verifySessionToken(
  env: CloudflareEnv,
  token: string
): Promise<TokenPayload | null> {
  if (!token || revokedTokens.has(token)) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const sigBytes = fromBase64Url(sig);
  if (!sigBytes) return null;

  const key = await getHmacKey(env);
  const expectedSigBuf = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(encoded)
  );
  if (!timingSafeEqualBytes(sigBytes, new Uint8Array(expectedSigBuf))) {
    return null;
  }

  const decodedBytes = fromBase64Url(encoded);
  if (!decodedBytes) return null;

  try {
    const parsed = JSON.parse(
      new TextDecoder().decode(decodedBytes)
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

function parseCookies(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const pair of cookieHeader.split(';')) {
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
  const header = req.headers.get('authorization');
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

function extractCookieToken(req: Request): string | null {
  const cookies = parseCookies(req.headers.get('cookie'));
  return cookies[SESSION_COOKIE_NAME] || null;
}

function isHttpsRequest(req: Request): boolean {
  const forwardedProto = req.headers.get('x-forwarded-proto');
  if (forwardedProto) {
    return forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
  }
  try {
    return new URL(req.url).protocol === 'https:';
  } catch {
    return false;
  }
}

function buildSessionCookieHeader(
  req: Request,
  token: string,
  maxAgeSec: number
): string {
  const attrs = isHttpsRequest(req)
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(
    token
  )}; Max-Age=${maxAgeSec}; Path=/; ${attrs}`;
}

function verifyMutationOrigin(req: Request): boolean {
  if (req.headers.get('x-requested-with') === 'SKLedger') {
    return true;
  }
  const origin = req.headers.get('origin');
  const expectedHost =
    req.headers.get('x-forwarded-host')?.split(',')[0].trim() ||
    req.headers.get('host');
  if (!origin || !expectedHost) {
    return false;
  }
  try {
    return new URL(origin).host === expectedHost;
  } catch {
    return false;
  }
}

function jsonResponse(
  data: unknown,
  status = 200,
  setCookie?: string
): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  if (setCookie) {
    headers.set('Set-Cookie', setCookie);
  }
  return new Response(JSON.stringify(data), { status, headers });
}

async function readStoredKvAuth(
  env: CloudflareEnv
): Promise<StoredManagementAuth | null> {
  if (!env.SKLEDGER_AUTH) return null;
  try {
    const raw = await env.SKLEDGER_AUTH.get(KV_AUTH_KEY);
    if (!raw) return null;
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

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request, env, params } = context;
  const routeSegs = Array.isArray(params.route)
    ? params.route
    : params.route
    ? [params.route]
    : [];
  const subRoute = routeSegs.join('/');

  if (request.method === 'GET' && subRoute === 'status') {
    const envPasscode = getEnvPasscode(env);
    const stored = await readStoredKvAuth(env);
    const hasKv = Boolean(env.SKLEDGER_AUTH);
    const missingCloudflareConfig = !envPasscode && !hasKv;
    const needsSetup = !envPasscode && hasKv && !stored;

    const bearerToken = extractBearerToken(request);
    const cookieToken = extractCookieToken(request);
    const candidateToken = bearerToken || cookieToken;
    const verified = candidateToken
      ? await verifySessionToken(env, candidateToken)
      : null;

    let responseToken = verified ? candidateToken : null;
    let setCookie: string | undefined;
    if (verified && cookieToken) {
      const remaining = verified.exp - Date.now();
      if (remaining < REMEMBER_TOKEN_TTL_MS / 2) {
        responseToken = await signSessionToken(env, REMEMBER_TOKEN_TTL_MS);
      }
      if (responseToken) {
        setCookie = buildSessionCookieHeader(
          request,
          responseToken,
          Math.floor(REMEMBER_TOKEN_TTL_MS / 1000)
        );
      }
    }

    return jsonResponse(
      {
        needsSetup,
        envManaged: Boolean(envPasscode),
        missingCloudflareConfig,
        authenticated: Boolean(verified),
        token: responseToken,
      },
      200,
      setCookie
    );
  }

  if (request.method === 'POST' && subRoute === 'setup') {
    if (!verifyMutationOrigin(request)) {
      return jsonResponse({ error: 'ไม่อนุญาตให้ส่งคำขอข้ามโดเมน' }, 403);
    }
    const envPasscode = getEnvPasscode(env);
    if (envPasscode) {
      return jsonResponse(
        { error: 'รหัสผ่านระบบจัดการถูกตั้งค่าไว้แล้ว' },
        409
      );
    }
    if (!env.SKLEDGER_AUTH) {
      return jsonResponse(
        {
          error:
            'กรุณาตั้งค่าตัวแปร MANAGEMENT_PASSCODE ใน Cloudflare Pages Settings -> Variables and Secrets',
        },
        503
      );
    }
    const existing = await readStoredKvAuth(env);
    if (existing) {
      return jsonResponse(
        { error: 'รหัสผ่านระบบจัดการถูกตั้งค่าไว้แล้ว' },
        409
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      passcode?: unknown;
      rememberMe?: unknown;
    };
    const passcode = typeof body?.passcode === 'string' ? body.passcode : '';
    const rememberMe = body?.rememberMe !== false;

    if (passcode.length < 4 || passcode.length > 128) {
      return jsonResponse(
        { error: 'กรุณากำหนดรหัสผ่านความยาว 4–128 ตัวอักษร' },
        400
      );
    }

    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const passcodeHash = await hashPasscodePbkdf2(passcode, salt);
    const record: StoredManagementAuth = {
      salt,
      passcodeHash,
      createdAt: new Date().toISOString(),
    };
    await env.SKLEDGER_AUTH.put(KV_AUTH_KEY, JSON.stringify(record));

    const ttl = rememberMe ? REMEMBER_TOKEN_TTL_MS : SHORT_TOKEN_TTL_MS;
    const token = await signSessionToken(env, ttl);
    const cookie = rememberMe
      ? buildSessionCookieHeader(
          request,
          token,
          Math.floor(REMEMBER_TOKEN_TTL_MS / 1000)
        )
      : buildSessionCookieHeader(request, '', 0);
    return jsonResponse({ token }, 201, cookie);
  }

  if (request.method === 'POST' && subRoute === 'login') {
    if (!verifyMutationOrigin(request)) {
      return jsonResponse({ error: 'ไม่อนุญาตให้ส่งคำขอข้ามโดเมน' }, 403);
    }
    const body = (await request.json().catch(() => ({}))) as {
      passcode?: unknown;
      rememberMe?: unknown;
    };
    const passcode = typeof body?.passcode === 'string' ? body.passcode : '';
    const rememberMe = body?.rememberMe !== false;

    if (!passcode) {
      return jsonResponse({ error: 'กรุณากรอกรหัสผ่านระบบจัดการ' }, 400);
    }

    const envPasscode = getEnvPasscode(env);
    if (envPasscode) {
      const ok = await safeEqualText(passcode, envPasscode);
      if (!ok) {
        return jsonResponse({ error: 'รหัสผ่านไม่ถูกต้อง' }, 401);
      }
      const ttl = rememberMe ? REMEMBER_TOKEN_TTL_MS : SHORT_TOKEN_TTL_MS;
      const token = await signSessionToken(env, ttl);
      const cookie = rememberMe
        ? buildSessionCookieHeader(
            request,
            token,
            Math.floor(REMEMBER_TOKEN_TTL_MS / 1000)
          )
        : buildSessionCookieHeader(request, '', 0);
      return jsonResponse({ token }, 200, cookie);
    }

    const stored = await readStoredKvAuth(env);
    if (!stored) {
      return jsonResponse(
        {
          error: env.SKLEDGER_AUTH
            ? 'ยังไม่ได้ตั้งค่ารหัสผ่านระบบจัดการ กรุณากำหนดรหัสผ่านก่อนเข้าใช้งาน'
            : 'ยังไม่ได้ตั้งค่าตัวแปร MANAGEMENT_PASSCODE ใน Cloudflare Pages Settings',
          needsSetup: Boolean(env.SKLEDGER_AUTH),
        },
        403
      );
    }

    const candidateHash = await hashPasscodePbkdf2(passcode, stored.salt);
    const storedBytes = fromHex(stored.passcodeHash);
    const candidateBytes = fromHex(candidateHash);
    const passOk =
      Boolean(storedBytes && candidateBytes) &&
      timingSafeEqualBytes(storedBytes!, candidateBytes!);

    if (!passOk) {
      return jsonResponse({ error: 'รหัสผ่านไม่ถูกต้อง' }, 401);
    }

    const ttl = rememberMe ? REMEMBER_TOKEN_TTL_MS : SHORT_TOKEN_TTL_MS;
    const token = await signSessionToken(env, ttl);
    const cookie = rememberMe
      ? buildSessionCookieHeader(
          request,
          token,
          Math.floor(REMEMBER_TOKEN_TTL_MS / 1000)
        )
      : buildSessionCookieHeader(request, '', 0);
    return jsonResponse({ token }, 200, cookie);
  }

  if (request.method === 'POST' && subRoute === 'credentials') {
    if (!verifyMutationOrigin(request)) {
      return jsonResponse({ error: 'ไม่อนุญาตให้ส่งคำขอข้ามโดเมน' }, 403);
    }
    const currentToken =
      extractBearerToken(request) || extractCookieToken(request);
    const verified = currentToken
      ? await verifySessionToken(env, currentToken)
      : null;
    if (!verified) {
      return jsonResponse({ error: 'ไม่ได้เข้าสู่ระบบหรือเซสชันหมดอายุ' }, 401);
    }

    if (getEnvPasscode(env)) {
      return jsonResponse(
        {
          error:
            'รหัสผ่านถูกกำหนดผ่านค่าแวดล้อม MANAGEMENT_PASSCODE กรุณาแก้ไขใน Cloudflare Settings -> Variables and Secrets',
        },
        409
      );
    }

    const stored = await readStoredKvAuth(env);
    if (!stored || !env.SKLEDGER_AUTH) {
      return jsonResponse({ error: 'ไม่พบข้อมูลรหัสผ่านในระบบ' }, 404);
    }

    const body = (await request.json().catch(() => ({}))) as {
      currentPasscode?: unknown;
      newPasscode?: unknown;
      rememberMe?: unknown;
    };
    const currentPasscode =
      typeof body?.currentPasscode === 'string' ? body.currentPasscode : '';
    const newPasscode =
      typeof body?.newPasscode === 'string' ? body.newPasscode : '';
    const rememberMe = body?.rememberMe !== false;

    const candidateHash = await hashPasscodePbkdf2(currentPasscode, stored.salt);
    const storedBytes = fromHex(stored.passcodeHash);
    const candidateBytes = fromHex(candidateHash);
    const passOk =
      Boolean(storedBytes && candidateBytes) &&
      timingSafeEqualBytes(storedBytes!, candidateBytes!);

    if (!passOk) {
      return jsonResponse({ error: 'รหัสผ่านเดิมไม่ถูกต้อง' }, 401);
    }
    if (newPasscode.length < 4 || newPasscode.length > 128) {
      return jsonResponse(
        { error: 'กรุณาระบุรหัสผ่านใหม่ความยาว 4–128 ตัวอักษร' },
        400
      );
    }

    const newSalt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const newHash = await hashPasscodePbkdf2(newPasscode, newSalt);
    await env.SKLEDGER_AUTH.put(
      KV_AUTH_KEY,
      JSON.stringify({
        salt: newSalt,
        passcodeHash: newHash,
        createdAt: stored.createdAt,
        updatedAt: new Date().toISOString(),
      } satisfies StoredManagementAuth)
    );

    if (currentToken) revokedTokens.add(currentToken);
    const ttl = rememberMe ? REMEMBER_TOKEN_TTL_MS : SHORT_TOKEN_TTL_MS;
    const nextToken = await signSessionToken(env, ttl);
    const cookie = rememberMe
      ? buildSessionCookieHeader(
          request,
          nextToken,
          Math.floor(REMEMBER_TOKEN_TTL_MS / 1000)
        )
      : buildSessionCookieHeader(request, '', 0);
    return jsonResponse({ token: nextToken }, 200, cookie);
  }

  if (request.method === 'GET' && subRoute === 'me') {
    const cookieToken = extractCookieToken(request);
    const token = extractBearerToken(request) || cookieToken;
    const verified = token ? await verifySessionToken(env, token) : null;
    if (!verified) {
      return jsonResponse({ error: 'ไม่ได้เข้าสู่ระบบหรือเซสชันหมดอายุ' }, 401);
    }
    const cookie = cookieToken
      ? buildSessionCookieHeader(
          request,
          cookieToken,
          Math.floor(REMEMBER_TOKEN_TTL_MS / 1000)
        )
      : undefined;
    return jsonResponse({ authenticated: true }, 200, cookie);
  }

  if (request.method === 'POST' && subRoute === 'logout') {
    if (!verifyMutationOrigin(request)) {
      return jsonResponse({ error: 'ไม่อนุญาตให้ส่งคำขอข้ามโดเมน' }, 403);
    }
    const bearer = extractBearerToken(request);
    const cookieToken = extractCookieToken(request);
    if (bearer) revokedTokens.add(bearer);
    if (cookieToken) revokedTokens.add(cookieToken);
    return jsonResponse(
      { ok: true },
      200,
      buildSessionCookieHeader(request, '', 0)
    );
  }

  return jsonResponse({ error: 'Not Found' }, 404);
}
