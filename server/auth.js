import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SECRET_PATH = path.join(__dirname, 'data', '.session-secret');
const COOKIE_NAME = 'raw1_session';
const TOKEN_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

let cachedSecret = null;

function getSessionSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 16) {
    return process.env.JWT_SECRET;
  }
  if (cachedSecret) return cachedSecret;
  try {
    if (fs.existsSync(SECRET_PATH)) {
      cachedSecret = fs.readFileSync(SECRET_PATH, 'utf8').trim();
      if (cachedSecret.length >= 32) return cachedSecret;
    }
    fs.mkdirSync(path.dirname(SECRET_PATH), { recursive: true });
    cachedSecret = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SECRET_PATH, cachedSecret, { mode: 0o600 });
    return cachedSecret;
  } catch {
    cachedSecret = crypto.randomBytes(32).toString('hex');
    return cachedSecret;
  }
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(str) {
  return Buffer.from(str, 'base64url').toString('utf8');
}

export function signSessionToken(user) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      paddle: user.paddle,
      exp: Date.now() + TOKEN_TTL_MS,
    })
  );
  const data = `${header}.${payload}`;
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;
  const data = `${header}.${payload}`;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(data)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(payload));
    if (!parsed.sub || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader = '') {
  const map = {};
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) map[key] = decodeURIComponent(val);
  }
  return map;
}

export function extractTokenFromRequest(req) {
  const auth = req.headers?.authorization || '';
  if (auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  const cookies = parseCookies(req.headers?.cookie || '');
  return cookies[COOKIE_NAME] || null;
}

export function setSessionCookie(res, token) {
  const maxAgeSec = Math.floor(TOKEN_TTL_MS / 1000);
  const secure = process.env.NODE_ENV === 'production' && process.env.HTTPS === 'true' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`
  );
}

export function clearSessionCookie(res) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

export function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, ...safe } = user;
  return safe;
}

export function createSeedUsers() {
  const now = Date.now();
  return [
    {
      id: 'collector-you',
      email: 'okeke@oction.club',
      passwordHash: hashPassword('octiondemo'),
      name: '@okeke.raw',
      paddle: '#408',
      city: 'East London',
      role: 'admin',
      createdAt: now - 7 * 86400 * 1000,
    },
    {
      id: 'collector-alt',
      email: 'zara@oction.club',
      passwordHash: hashPassword('octiondemo'),
      name: '@zara.lagos',
      paddle: '#719',
      city: 'Lagos',
      role: 'creator',
      createdAt: now - 5 * 86400 * 1000,
    },
  ];
}

export function generateUniquePaddle(users) {
  const used = new Set(users.map((u) => u.paddle));
  for (let i = 0; i < 100; i++) {
    const num = 100 + Math.floor(Math.random() * 899);
    const tag = `#${num}`;
    if (!used.has(tag)) return tag;
  }
  return `#${1000 + users.length}`;
}
