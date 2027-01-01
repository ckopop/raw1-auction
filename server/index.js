import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { getDb, saveDb, resetDb, pushActivity } from './store.js';
import { CATEGORIES, CROWD_HYPE_LINES, RIVAL_COLLECTORS } from './seed.js';
import {
  executeBid,
  getMinIncrement,
  getNextMinimumBid,
  sanitizeLotForClient,
} from './biddingEngine.js';
import {
  clearSessionCookie,
  extractTokenFromRequest,
  generateUniquePaddle,
  hashPassword,
  sanitizeUser,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './auth.js';
import {
  calculateOrderTotals,
  DELIVERY_STAGES,
  getPaymentConfig,
  initPaystackCheckout,
  initStripeCheckout,
  PLATFORM_HUB_ADDRESS,
  validateAndNormalizeShippingAddress,
  verifyPaystackTransaction,
  verifyPaystackWebhookSignature,
  verifyStripeSession,
} from './payments.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT_DIR, '.env');
if (fs.existsSync(ENV_PATH) && typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile(ENV_PATH);
  } catch {
    // ignore malformed .env
  }
}

const UPLOADS_DIR = path.join(__dirname, 'uploads');
const PUBLIC_LOTS_DIR = path.join(ROOT_DIR, 'client', 'public');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const app = express();
const PORT = Number(process.env.PORT || 4000);
const HOST = process.env.HOST || '0.0.0.0';

app.set('trust proxy', 1);
app.use(cors({ origin: true, credentials: true }));
app.use(
  express.json({
    limit: '5mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf.toString('utf8');
    },
  })
);
app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    },
  })
);
if (fs.existsSync(PUBLIC_LOTS_DIR)) {
  app.use(express.static(PUBLIC_LOTS_DIR));
}

// ---- Auth Session Middleware ----
function attachUser(req, _res, next) {
  const token = extractTokenFromRequest(req);
  if (token) {
    const claims = verifySessionToken(token);
    if (claims?.sub) {
      const db = getDb();
      const user = db.users.find((u) => u.id === claims.sub);
      if (user) {
        req.user = user;
      }
    }
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Sign in or create an Oction account to continue.' });
  }
  if (req.user.suspended) {
    return res.status(403).json({ error: 'This account has been suspended by Oction Admin.' });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  next();
}

app.use(attachUser);

// Configure multer for real image uploads during piece drop
// Identify an upload by its contents; the client's file name and type are not trusted.
function detectImageType(b) {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (b.length > 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return { ext: 'png', mime: 'image/png' };
  const tag = (from) => String.fromCharCode(...b.slice(from, from + 4));
  if (b.length > 12 && tag(0) === 'RIFF' && tag(8) === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  return null;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files (PNG, JPG, WebP) are supported.'));
    }
  },
});

// ---- Server-Sent Events (SSE) for real-time bidding & chat ----
const sseClients = new Set();

function broadcast(eventName, payload) {
  // Order records hold private details and this stream is public, so send only the id.
  if (eventName === 'order_updated') {
    eventName = 'orders_changed';
    payload = { orderId: payload.order.id };
  }
  const data = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(data);
    } catch {
      sseClients.delete(res);
    }
  }
}

app.get('/api/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, time: Date.now() })}\n\n`);
  sseClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(`: ping\n\n`);
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
});

function escapeHtmlSafe(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripHtmlPlain(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function formatNairaDualServer(usdAmount, ngnRate = 1600) {
  const usd = Math.round(Number(usdAmount || 0));
  const ngn = Math.round(usd * Number(ngnRate || 1600));
  return `₦${ngn.toLocaleString()} ($${usd.toLocaleString()})`;
}

// ---- Transactional Email Engine (Resend-ready + Retries + Idempotency + Admin Outbox) ----
async function sendOctionEmail(
  db,
  { to, subject, type, headline, lines = [], ctaLabel, ctaUrl, idempotencyKey, replyTo, unsubscribeUrl, rawHtmlLines = false }
) {
  if (!to || !String(to).includes('@')) return { status: 'skipped' };
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || 'OCTION™ <onboarding@resend.dev>';
  const entry = {
    id: `em-${crypto.randomUUID().slice(0, 8)}`,
    to: String(to).trim().toLowerCase(),
    subject: String(subject || '').slice(0, 140),
    type: type || 'notice',
    status: apiKey ? 'sending' : 'logged',
    resendId: null,
    error: null,
    idempotencyKey: idempotencyKey ? String(idempotencyKey).slice(0, 128) : null,
    timestamp: Date.now(),
  };
  if (!Array.isArray(db.emailLog)) db.emailLog = [];
  db.emailLog.unshift(entry);
  if (db.emailLog.length > 60) db.emailLog.length = 60;

  if (!apiKey) {
    saveDb();
    return entry;
  }

  const htmlLines = lines
    .map((l) => {
      const body = rawHtmlLines ? String(l) : escapeHtmlSafe(String(l)).replace(/\n/g, '<br/>');
      return `<p style="margin:0 0 12px;color:#d4d4d8;font-size:14px;line-height:1.6;">${body}</p>`;
    })
    .join('');
  const ctaHtml = ctaUrl
    ? `<p style="margin:22px 0 0;"><a href="${escapeHtmlSafe(ctaUrl)}" style="display:inline-block;background:#f4f4f5;color:#0c0c0e;text-decoration:none;font-weight:700;font-size:13px;padding:11px 20px;border-radius:6px;letter-spacing:0.04em;text-transform:uppercase;">${escapeHtmlSafe(ctaLabel || 'Open OCTION™')}</a></p>`
    : '';
  const unsubHtml = unsubscribeUrl
    ? `<p style="margin:10px 0 0;color:#71717a;font-size:11px;">You received this drop alert because you opted in on OCTION™. <a href="${escapeHtmlSafe(unsubscribeUrl)}" style="color:#a1a1aa;text-decoration:underline;">Unsubscribe in 1 click</a>.</p>`
    : '';
  const html = `<div style="background:#0c0c0e;padding:28px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#f4f4f5;"><div style="max-width:520px;margin:0 auto;background:#141417;border:1px solid #27272a;border-radius:8px;padding:26px;"><div style="font-size:11px;letter-spacing:0.14em;color:#a1a1aa;text-transform:uppercase;margin-bottom:10px;">OCTION™ · 1-OF-1 AUCTION HOUSE</div><h1 style="margin:0 0 14px;font-size:20px;line-height:1.25;color:#f4f4f5;">${escapeHtmlSafe(headline || subject)}</h1>${htmlLines}${ctaHtml}<hr style="border:none;border-top:1px solid #27272a;margin:24px 0 14px;" /><p style="margin:0;color:#71717a;font-size:11px;">Platform-Controlled Hub Delivery · 10% Commission · Verified 1-of-1 Provenance</p>${unsubHtml}</div></div>`;

  const payload = { from, to: [entry.to], subject: entry.subject, html };
  if (replyTo) payload.reply_to = replyTo;
  if (unsubscribeUrl) {
    payload.headers = {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    };
  }
  const reqHeaders = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
  if (entry.idempotencyKey) reqHeaders['Idempotency-Key'] = entry.idempotencyKey;

  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        entry.status = 'sent';
        entry.resendId = data?.id || null;
        entry.error = null;
        saveDb();
        return entry;
      }
      lastError = data?.message || `HTTP ${res.status}`;
      if ((res.status === 429 || res.status >= 500) && attempt < 2) {
        const retryAfterSec = Number(res.headers.get('retry-after') || 0);
        const waitMs = retryAfterSec > 0 ? Math.min(retryAfterSec * 1000, 4000) : 400 * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
      break;
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Network error';
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
        continue;
      }
    }
  }
  entry.status = 'failed';
  entry.error = String(lastError || 'Send failed').slice(0, 160);
  saveDb();
  return entry;
}

// ---- Order Helper (Oction 10% commission + Platform-Controlled Delivery) ----
function ensurePendingOrderForWonLot(db, lot, buyerId) {
  const existing = db.orders.find(
    (o) => o.lotId === lot.id && o.buyerId === buyerId && o.status !== 'cancelled'
  );
  if (existing) return existing;

  const buyer = db.users.find((u) => u.id === buyerId);
  const seller = db.users.find((u) => u.id === lot.consignorId);
  const winHours = Number(db.settings?.paymentWindowHours || 24);
  const commRate = db.settings?.commissionPercent ? db.settings.commissionPercent / 100 : undefined;
  const ngnRate = db.settings?.ngnRate;
  const totals = calculateOrderTotals(lot.currentBid, { commissionRate: commRate, ngnRate });
  const now = Date.now();
  const order = {
    id: `ord-${crypto.randomUUID().slice(0, 8)}`,
    lotId: lot.id,
    lotNumber: lot.lotNumber,
    lotTitle: lot.title,
    lotImageUrl: lot.imageUrl,
    certificateId: lot.certificateId,
    buyerId,
    buyerName: buyer?.name || lot.bids[lot.bids.length - 1]?.bidderName || 'Collector',
    buyerEmail: buyer?.email || '',
    buyerPaddle: buyer?.paddle || lot.bids[lot.bids.length - 1]?.paddle || '#000',
    sellerId: lot.consignorId || 'studio-raw',
    sellerName: lot.consignorName || lot.creator,
    sellerPayoutDetails: seller?.payoutDetails || null,
    ...totals,
    status: 'pending_payment',
    deliveryStage: 'pending_payment',
    hubAddress: db.settings?.hubAddress || PLATFORM_HUB_ADDRESS,
    sellerInboundTracking: null,
    buyerOutboundTracking: null,
    carrier: 'Oction Verified Express',
    payoutStatus: 'held',
    payoutReleasedAt: null,
    provider: null,
    mode: null,
    reference: null,
    shippingAddress: null,
    messages: [],
    createdAt: now,
    paymentDeadlineAt: now + winHours * 60 * 60 * 1000,
    paidAt: null,
  };
  db.orders.unshift(order);
  lot.paymentStatus = 'pending_payment';
  return order;
}

// ---- Live Floor Room Simulation (toggleable) ----
let liveFloorEnabled = false;
let liveFloorTimer = null;

function simulateRivalBidOnLot(lot) {
  const currentLeaderId =
    lot.bids.length > 0 ? lot.bids[lot.bids.length - 1].bidderId : null;
  const eligible = RIVAL_COLLECTORS.filter((c) => c.id !== currentLeaderId);
  const rival = eligible[Math.floor(Math.random() * eligible.length)];
  const nextMin = getNextMinimumBid(lot);
  const inc = getMinIncrement(nextMin);
  const jump = Math.random() < 0.28 ? inc : 0;
  const amount = nextMin + jump;

  const result = executeBid(lot, {
    bidderId: rival.id,
    bidderName: rival.name,
    paddle: rival.paddle,
    amount,
    mode: 'manual',
  });

  if (!result.ok) return null;

  const lastBid = result.newBids[result.newBids.length - 1];
  const activityEntry = {
    id: `act-${crypto.randomUUID().slice(0, 8)}`,
    type: result.extended ? 'extended' : 'bid',
    lotId: lot.id,
    lotNumber: lot.lotNumber,
    lotTitle: lot.title,
    paddle: lastBid.paddle,
    bidderName: lastBid.bidderName,
    amount: lastBid.amount,
    message: `TAG ${lastBid.paddle} (${lastBid.bidderName}) bid $${lastBid.amount.toLocaleString()} on ${lot.lotNumber} · ${lot.title}`,
    timestamp: Date.now(),
  };

  pushActivity(activityEntry);
  saveDb();

  broadcast('bid', {
    lot: sanitizeLotForClient(lot),
    newBids: result.newBids,
    outbidUserIds: result.outbidUserIds,
    extended: result.extended,
    activity: activityEntry,
  });

  return { rival, result, activityEntry };
}

function scheduleLiveFloorTick() {
  if (liveFloorTimer) clearTimeout(liveFloorTimer);
  if (!liveFloorEnabled) return;

  const delay = 14000 + Math.floor(Math.random() * 14000);
  liveFloorTimer = setTimeout(() => {
    if (!liveFloorEnabled) return;
    const db = getDb();
    const liveLots = db.lots.filter(
      (l) => l.status === 'live' && l.endTime > Date.now() + 5000
    );
    if (liveLots.length > 0) {
      const target = liveLots[Math.floor(Math.random() * liveLots.length)];
      simulateRivalBidOnLot(target);

      if (Math.random() < 0.55) {
        const speaker = RIVAL_COLLECTORS[Math.floor(Math.random() * RIVAL_COLLECTORS.length)];
        const line = CROWD_HYPE_LINES[Math.floor(Math.random() * CROWD_HYPE_LINES.length)];
        if (!Array.isArray(target.comments)) target.comments = [];
        const comment = {
          id: `c-${crypto.randomUUID().slice(0, 8)}`,
          senderId: speaker.id,
          senderName: speaker.name,
          paddle: speaker.paddle,
          text: line,
          timestamp: Date.now(),
        };
        target.comments.push(comment);
        if (target.comments.length > 80) target.comments.shift();
        saveDb();
        broadcast('chat', { lotId: target.id, comment });
      }
    }
    scheduleLiveFloorTick();
  }, delay);
}

// ---- Finalize expired lots automatically ----
setInterval(() => {
  const db = getDb();
  const now = Date.now();
  let changed = false;

  for (const lot of db.lots) {
    if (lot.status === 'live' && now >= lot.endTime) {
      const reserveMet =
        lot.reservePrice == null ||
        (lot.bids.length > 0 && lot.currentBid >= lot.reservePrice);
      lot.status = lot.bids.length > 0 && reserveMet ? 'sold' : 'unsold';
      changed = true;

      const winner = lot.bids.length > 0 ? lot.bids[lot.bids.length - 1] : null;
      if (lot.status === 'sold' && winner) {
        ensurePendingOrderForWonLot(db, lot, winner.bidderId);
      }

      const activityEntry = {
        id: `act-${crypto.randomUUID().slice(0, 8)}`,
        type: 'settled',
        lotId: lot.id,
        lotNumber: lot.lotNumber,
        lotTitle: lot.title,
        paddle: winner?.paddle || 'HOUSE',
        bidderName: winner?.bidderName || 'Reserve Not Met',
        amount: lot.currentBid,
        message:
          lot.status === 'sold'
            ? `COPPED! ${lot.lotNumber} · ${lot.title} hammered at $${lot.currentBid.toLocaleString()} to TAG ${winner.paddle}`
            : `CLOSED · ${lot.lotNumber} · ${lot.title} closed without meeting reserve`,
        timestamp: now,
      };
      pushActivity(activityEntry);

      broadcast('lot_settled', {
        lot: sanitizeLotForClient(lot),
        winnerId: lot.status === 'sold' ? winner?.bidderId : null,
        activity: activityEntry,
      });
    }
  }

  if (changed) saveDb();
}, 4000);

// ================================================================
// AUTHENTICATION ROUTES
// ================================================================

app.get('/api/auth/me', (req, res) => {
  res.json({ user: sanitizeUser(req.user || null) });
});

// ---- Brute-force protection ----
const MAX_CODE_ATTEMPTS = 5;
const MAX_LOGIN_FAILS = 10;
const MAX_RESET_REQUESTS = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const loginFails = new Map();

// Counts the attempt up front; returns false once the limit is reached.
function takeLoginAttempt(key) {
  const now = Date.now();
  if (loginFails.size > 5000) {
    for (const [k, v] of loginFails) if (now > v.resetAt) loginFails.delete(k);
  }
  let entry = loginFails.get(key);
  if (!entry || now > entry.resetAt) entry = { count: 0, resetAt: now + LOGIN_WINDOW_MS };
  if (entry.count >= MAX_LOGIN_FAILS) return false;
  entry.count += 1;
  loginFails.set(key, entry);
  return true;
}

// Max 5 reset codes per account per hour, at least 60s apart.
function takeResetRequest(user) {
  const now = Date.now();
  const recent = (user.resetRequests || []).filter((t) => now - t < 60 * 60 * 1000);
  if (recent.length >= MAX_RESET_REQUESTS || (recent.length && now - recent[recent.length - 1] < 60 * 1000)) return false;
  user.resetRequests = [...recent, now];
  return true;
}

app.post('/api/auth/register', (req, res) => {
  const db = getDb();
  const { email, password, name, city, role } = req.body || {};

  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = String(name || '').trim();
  const cleanPassword = String(password || '');

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'Enter a valid email address.' });
  }
  if (cleanPassword.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }
  if (!cleanName || cleanName.length < 2) {
    return res.status(400).json({ error: 'Pick a handle or display name (min 2 chars).' });
  }
  if (db.users.some((u) => u.email === cleanEmail)) {
    return res.status(409).json({ error: 'An account with this email already exists. Try signing in.' });
  }

  const formattedHandle = cleanName.startsWith('@') ? cleanName : `@${cleanName.replace(/\s+/g, '').toLowerCase()}`;
  const newUser = {
    id: `usr-${crypto.randomUUID().slice(0, 10)}`,
    email: cleanEmail,
    passwordHash: hashPassword(cleanPassword),
    name: formattedHandle,
    paddle: generateUniquePaddle(db.users),
    city: String(city || 'London').trim() || 'London',
    role: role === 'creator' ? 'creator' : 'collector',
    createdAt: Date.now(),
  };

  db.users.push(newUser);
  saveDb();

  const token = signSessionToken(newUser);
  setSessionCookie(res, token);

  res.status(201).json({ user: sanitizeUser(newUser), token });
});

app.post('/api/auth/login', (req, res) => {
  const db = getDb();
  const { email, password } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPassword = String(password || '');

  const loginKey = `${req.ip}|${cleanEmail}`;
  if (!takeLoginAttempt(loginKey)) {
    return res.status(429).json({ error: 'Too many failed sign-ins. Try again in 15 minutes.' });
  }
  const user = db.users.find((u) => u.email === cleanEmail);
  if (!user || !verifyPassword(cleanPassword, user.passwordHash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  loginFails.delete(loginKey);
  if (user.suspended) {
    return res.status(403).json({ error: 'This account has been suspended by Oction Admin.' });
  }

  const token = signSessionToken(user);
  setSessionCookie(res, token);
  res.json({ user: sanitizeUser(user), token });
});

app.post('/api/auth/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.post('/api/auth/forgot-password', async (req, res) => {
  const db = getDb();
  const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'Enter a valid email address.' });
  }
  const user = db.users.find((u) => u.email === cleanEmail);
  const emailLive = Boolean(process.env.RESEND_API_KEY);
  if (!user) {
    return res.json({
      ok: true,
      emailLive,
      message: 'If an account exists for that email, a 6-digit reset code has been dispatched.',
    });
  }

  if (!takeResetRequest(user)) {
    return res.json({ ok: true, emailLive, message: 'If an account exists for that email, a 6-digit reset code has been dispatched.' });
  }
  const code = String(crypto.randomInt(100000, 1000000));
  user.passwordReset = {
    codeHash: crypto.createHash('sha256').update(code).digest('hex'),
    expiresAt: Date.now() + 15 * 60 * 1000,
  };
  saveDb();

  await sendOctionEmail(db, {
    to: user.email,
    subject: `Your OCTION™ Password Reset Code: ${code}`,
    type: 'password_reset',
    headline: 'Reset Your OCTION™ Password',
    lines: [
      `Hi ${user.name}, use the 6-digit verification code below to reset your password:`,
      `<strong style="font-size:24px;letter-spacing:0.18em;color:#ffffff;">${code}</strong>`,
      'This code expires in 15 minutes. If you did not request this, you can safely ignore this email.',
    ],
  });

  return res.json({
    ok: true,
    emailLive,
    message: emailLive
      ? 'If an account exists for that email, a 6-digit password reset code has been emailed.'
      : 'Reset code generated and queued. Contact Oction Support if you do not receive an email.',
  });
});

app.post('/api/auth/reset-password', (req, res) => {
  const db = getDb();
  const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
  const code = String(req.body?.code || '').trim();
  const newPassword = String(req.body?.newPassword || '');

  if (!cleanEmail || !code || newPassword.length < 6) {
    return res.status(400).json({ error: 'Provide your email, 6-digit reset code, and a new password (min 6 chars).' });
  }
  const user = db.users.find((u) => u.email === cleanEmail);
  if (!user || !user.passwordReset) {
    return res.status(400).json({ error: 'Invalid or expired reset code.' });
  }
  if (Date.now() > user.passwordReset.expiresAt) {
    delete user.passwordReset;
    saveDb();
    return res.status(400).json({ error: 'Reset code expired. Request a new code.' });
  }
  const providedHash = crypto.createHash('sha256').update(code).digest('hex');
  if (providedHash !== user.passwordReset.codeHash) {
    user.passwordReset.attempts = (user.passwordReset.attempts || 0) + 1;
    if (user.passwordReset.attempts >= MAX_CODE_ATTEMPTS) {
      delete user.passwordReset;
      saveDb();
      return res.status(429).json({ error: 'Too many wrong codes. Request a new code.' });
    }
    saveDb();
    return res.status(400).json({ error: 'Incorrect reset code.' });
  }

  user.passwordHash = hashPassword(newPassword);
  delete user.passwordReset;
  saveDb();

  const token = signSessionToken(user);
  setSessionCookie(res, token);
  return res.json({ ok: true, user: sanitizeUser(user), token });
});

app.patch('/api/auth/me', requireAuth, (req, res) => {
  const db = getDb();
  const user = db.users.find((u) => u.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'Account not found.' });

  const { name, city, role, payoutDetails } = req.body || {};
  if (name && String(name).trim().length >= 2) {
    user.name = String(name).trim().slice(0, 32);
  }
  if (city && String(city).trim()) {
    user.city = String(city).trim().slice(0, 40);
  }
  if (role === 'creator' || role === 'collector') {
    if (user.role !== 'admin') user.role = role;
  }
  if (payoutDetails && typeof payoutDetails === 'object') {
    const bankName = String(payoutDetails.bankName || '').trim().slice(0, 80);
    const accountNumber = String(payoutDetails.accountNumber || '').trim().slice(0, 40);
    const accountName = String(payoutDetails.accountName || '').trim().slice(0, 80);
    const currency = ['NGN', 'GBP', 'USD'].includes(String(payoutDetails.currency || '').toUpperCase())
      ? String(payoutDetails.currency).toUpperCase()
      : 'NGN';
    const instagramHandle = String(payoutDetails.instagramHandle || '').trim().slice(0, 60);
    if (bankName || accountNumber || accountName || instagramHandle) {
      user.payoutDetails = { bankName, accountNumber, accountName, currency, instagramHandle };
    }
  }

  saveDb();
  res.json({ user: sanitizeUser(user) });
});

// ================================================================
// STRIPE & PAYSTACK CHECKOUT ROUTES
// ================================================================

app.get('/api/orders', requireAuth, (req, res) => {
  const db = getDb();
  // Ensure every won lot by this user has an order record
  let created = false;
  for (const lot of db.lots) {
    const last = lot.bids[lot.bids.length - 1];
    if (lot.status === 'sold' && last && last.bidderId === req.user.id) {
      const exists = db.orders.some((o) => o.lotId === lot.id && o.buyerId === req.user.id);
      if (!exists) {
        ensurePendingOrderForWonLot(db, lot, req.user.id);
        created = true;
      }
    }
  }
  if (created) saveDb();

  const myOrders = db.orders.filter(
    (o) => o.buyerId === req.user.id || o.sellerId === req.user.id
  );
  res.json({ orders: myOrders, paymentConfig: getPaymentConfig() });
});

// ---- A payment only counts for the order it was started for ----
function findOrderPayment(order, reference) {
  const known = (order.payments || []).find((p) => p.reference === reference);
  if (known) return known;
  // Orders whose checkout started before payments were recorded
  if (!order.payments && reference && reference === order.reference) {
    const currency = order.paymentCurrency || 'NGN';
    if (currency === 'NGN') return { reference, currency, amountMinor: order.totalNgn * 100 };
    if (currency === 'USD') return { reference, currency, amountMinor: order.totalUsd * 100 };
  }
  return null;
}

function recordOrderPayment(order, { reference, currency, chargeAmount }) {
  if (!order.payments) order.payments = [];
  order.payments.push({ reference, currency, amountMinor: Math.round(chargeAmount * 100) });
}

function paymentMatches(expected, data) {
  return (
    data?.reference === expected.reference &&
    String(data.currency || '').toUpperCase() === expected.currency &&
    Number(data.amount) >= expected.amountMinor
  );
}

function finalizeOrderPayment(db, { order, lot, provider = 'paystack', mode = 'live', reference, channel, verifiedVia = 'callback' }) {
  if (order.status === 'paid') {
    return { alreadyPaid: true, order, lot };
  }
  const now = Date.now();
  order.status = 'paid';
  order.deliveryStage = 'paid';
  order.provider = provider;
  order.mode = mode;
  order.reference = reference || order.reference;
  order.paymentChannel = String(channel || 'Paystack Card / Transfer');
  order.verifiedVia = verifiedVia;
  order.paidAt = now;
  if (!Array.isArray(order.messages)) order.messages = [];
  order.messages.push({
    id: `om-${crypto.randomUUID().slice(0, 8)}`,
    senderId: 'system',
    senderName: 'Oction Logistics Hub',
    senderRole: 'admin',
    text: `Payment verified (${provider.toUpperCase()} via ${verifiedVia}). Seller (${order.sellerName}) has been notified to ship to Oction Hub: ${order.hubAddress}.`,
    timestamp: now,
  });

  if (lot) {
    lot.paymentStatus = 'paid';
    lot.paymentProvider = provider;
    lot.paymentReference = order.reference;
    lot.paidAt = now;
  }

  const buyer = db.users.find((u) => u.id === order.buyerId);
  const activityEntry = {
    id: `act-${crypto.randomUUID().slice(0, 8)}`,
    type: 'settled',
    lotId: order.lotId,
    lotNumber: order.lotNumber,
    lotTitle: order.lotTitle,
    paddle: buyer?.paddle || order.buyerPaddle || '#000',
    bidderName: buyer?.name || order.buyerName,
    amount: order.totalUsd,
    message: `VERIFIED PAID (${provider.toUpperCase()}) · ${order.lotNumber} locked by ${buyer?.name || order.buyerName}`,
    timestamp: now,
  };
  pushActivity(activityEntry);
  saveDb();

  if (lot) {
    broadcast('order_paid', {
      orderId: order.id,
      lot: sanitizeLotForClient(lot),
      buyerId: order.buyerId,
      activity: activityEntry,
    });
  }
  broadcast('order_updated', { order });

  // Dispatch Buyer receipt & Seller Ship-to-Hub instructions
  const origin = process.env.APP_URL || 'https://oction-club.pages.dev';
  if (buyer?.email) {
    void sendOctionEmail(db, {
      to: buyer.email,
      subject: `Payment Verified · ${order.lotNumber} (${order.lotTitle})`,
      type: 'order_paid_buyer',
      headline: `You Copped ${order.lotNumber}`,
      lines: [
        `Your Paystack payment of $${order.totalUsd.toLocaleString()} (Ref: ${order.reference}) is confirmed.`,
        `The seller (${order.sellerName}) has been instructed to ship to the Oction Verification Hub for inspection before tracked dispatch to your address.`,
      ],
      ctaLabel: 'Track Delivery',
      ctaUrl: `${origin}/`,
    });
  }
  const seller = db.users.find((u) => u.id === order.sellerId);
  if (seller?.email) {
    void sendOctionEmail(db, {
      to: seller.email,
      subject: `Piece Sold & Paid — Ship ${order.lotNumber} to Oction Hub`,
      type: 'order_paid_seller',
      headline: `Ship ${order.lotNumber} to Oction Hub`,
      lines: [
        `Buyer ${order.buyerName} has paid for "${order.lotTitle}" (Hammer: $${order.subtotalUsd.toLocaleString()}).`,
        `Your 90% net payout ($${order.sellerPayoutUsd.toLocaleString()} after 10% commission) is locked in escrow and releases on verified buyer delivery.`,
        `Ship the piece to: ${order.hubAddress}`,
      ],
      ctaLabel: 'Enter Inbound Tracking #',
      ctaUrl: `${origin}/`,
    });
  }
  return { alreadyPaid: false, order, lot };
}

// Signed Paystack Webhook (HMAC-SHA512 x-paystack-signature)
app.get('/api/webhooks/paystack', (_req, res) => {
  res.json({
    ok: true,
    provider: 'paystack',
    configured: Boolean(process.env.PAYSTACK_SECRET_KEY),
    signatureAlgorithm: 'HMAC-SHA512',
    header: 'x-paystack-signature',
  });
});

app.post('/api/webhooks/paystack', (req, res) => {
  const sigHeader = req.get('x-paystack-signature') || '';
  const rawBody = typeof req.rawBody === 'string' ? req.rawBody : JSON.stringify(req.body || {});
  const check = verifyPaystackWebhookSignature(rawBody, sigHeader);

  if (!check.configured) {
    return res.status(503).json({ error: 'PAYSTACK_SECRET_KEY is not configured on the server.' });
  }
  if (!check.valid) {
    return res.status(401).json({ error: 'Invalid Paystack webhook signature.' });
  }

  const event = req.body?.event;
  const data = req.body?.data || {};
  if (event !== 'charge.success') {
    return res.json({ received: true, ignored: event || 'unknown' });
  }

  const db = getDb();
  const orderId = data.metadata?.orderId;
  const ref = data.reference;
  const order = db.orders.find(
    (o) => (orderId && o.id === orderId) || (ref && o.reference === ref)
  );
  if (!order) {
    return res.status(200).json({ received: true, matched: false });
  }

  const expected = findOrderPayment(order, ref);
  if (!expected || !paymentMatches(expected, data)) {
    return res.status(400).json({ error: 'Webhook payment does not match this order.' });
  }

  const lot = db.lots.find((l) => l.id === order.lotId);
  const channelText = data.channel
    ? `Paystack ${String(data.channel).toUpperCase()}${data.authorization?.last4 ? ` •••• ${data.authorization.last4}` : ''}`
    : 'Paystack Live Webhook';

  const result = finalizeOrderPayment(db, {
    order,
    lot,
    provider: 'paystack',
    mode: 'live',
    reference: ref || order.reference,
    channel: channelText,
    verifiedVia: 'webhook',
  });

  return res.json({
    received: true,
    matched: true,
    alreadyPaid: result.alreadyPaid,
    orderId: order.id,
  });
});

app.post('/api/orders/checkout', requireAuth, async (req, res) => {
  try {
    const db = getDb();
    const { lotId, provider, currency, cryptoAsset, cryptoNetwork, shippingAddress } = req.body || {};
    const cfg = getPaymentConfig(db.settings);

    const lot = db.lots.find((l) => l.id === lotId);
    if (!lot) return res.status(404).json({ error: 'Drop not found.' });
    if (lot.status !== 'sold') {
      return res.status(400).json({ error: 'Checkout is only available after winning an auction.' });
    }
    const winner = lot.bids[lot.bids.length - 1];
    if (!winner || winner.bidderId !== req.user.id) {
      return res.status(403).json({ error: 'Only the winning bidder can check out this 1-of-1 piece.' });
    }

    const order = ensurePendingOrderForWonLot(db, lot, req.user.id);
    if (order.status === 'paid') {
      return res.status(400).json({ error: 'This drop has already been paid for.' });
    }

    const validatedAddress = validateAndNormalizeShippingAddress(shippingAddress);
    if (!validatedAddress.ok) {
      return res.status(400).json({ error: validatedAddress.error });
    }
    order.shippingAddress = validatedAddress.address;
    req.user.savedShippingAddress = validatedAddress.address;

    if (provider === 'crypto') {
      const asset = ['USDC', 'USDT', 'ETH', 'BTC'].includes(String(cryptoAsset || 'USDC').toUpperCase())
        ? String(cryptoAsset || 'USDC').toUpperCase()
        : 'USDC';
      const network =
        String(cryptoNetwork || '').trim() ||
        (asset === 'BTC' ? 'Bitcoin' : asset === 'USDT' ? 'TRC-20' : asset === 'ETH' ? 'Ethereum' : 'Base / Polygon');
      const walletAddress =
        asset === 'BTC'
          ? cfg.cryptoWallets.btc
          : network.toUpperCase().includes('TRC')
            ? cfg.cryptoWallets.trc20
            : cfg.cryptoWallets.evm;
      const cryptoAmount =
        asset === 'ETH'
          ? `${(order.totalUsd / cfg.ethUsd).toFixed(5)} ETH`
          : asset === 'BTC'
            ? `${(order.totalUsd / cfg.btcUsd).toFixed(6)} BTC`
            : `${order.totalUsd.toFixed(2)} ${asset}`;
      const reference = `OCT-CRY-${Date.now()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
      order.provider = 'crypto';
      order.mode = 'live';
      order.reference = reference;
      order.paymentCurrency = asset;
      saveDb();
      return res.json({
        order,
        payment: {
          mode: 'live',
          provider: 'crypto',
          reference,
          checkoutUrl: null,
          amountUsd: order.totalUsd,
          amountNgn: order.totalNgn,
          currency: asset,
          cryptoAsset: asset,
          cryptoNetwork: network,
          cryptoAmount,
          walletAddress,
        },
      });
    }

    const originUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    const payment = await initPaystackCheckout({
      order,
      lot,
      user: req.user,
      originUrl,
      requestedCurrency: currency || 'NGN',
      rates: { ngnRate: cfg.ngnRate, gbpRate: cfg.gbpRate, eurRate: cfg.eurRate },
    });

    order.provider = 'paystack';
    order.mode = payment.mode;
    order.reference = payment.reference;
    recordOrderPayment(order, payment);
    order.paymentCurrency = payment.currency;
    saveDb();

    res.json({ order, payment });
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Unable to start checkout.' });
  }
});

app.post('/api/orders/:id/confirm', requireAuth, async (req, res) => {
  try {
    const db = getDb();
    const order = db.orders.find((o) => o.id === req.params.id && o.buyerId === req.user.id);
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    const lot = db.lots.find((l) => l.id === order.lotId);
    if (!lot) return res.status(404).json({ error: 'Associated drop not found.' });

    if (order.status === 'paid') {
      return res.json({ order, lot: sanitizeLotForClient(lot, req.user.id) });
    }

    const provider = req.body?.provider || order.provider || 'paystack';

    if (provider === 'crypto') {
      const txHash = String(req.body?.cryptoTxHash || '').trim();
      if (txHash.length < 12) {
        return res.status(400).json({ error: 'Paste a valid on-chain transaction hash (at least 12 characters).' });
      }
      const cfg = getPaymentConfig(db.settings);
      const asset = ['USDC', 'USDT', 'ETH', 'BTC'].includes(String(req.body?.cryptoAsset || 'USDC').toUpperCase())
        ? String(req.body?.cryptoAsset || 'USDC').toUpperCase()
        : 'USDC';
      const network = String(req.body?.cryptoNetwork || 'Base / Polygon').trim();
      const amount = String(req.body?.cryptoAmount || `${order.totalUsd.toFixed(2)} ${asset}`).trim();
      const walletAddress = String(req.body?.walletAddress || cfg.cryptoWallets.evm).trim();
      const now = Date.now();
      order.status = 'crypto_pending';
      order.deliveryStage = 'crypto_pending';
      order.provider = 'crypto';
      order.paymentChannel = `${asset} (${network})`;
      order.cryptoPayment = { asset, network, amount, walletAddress, txHash, submittedAt: now };
      if (!Array.isArray(order.messages)) order.messages = [];
      order.messages.push({
        id: `om-${crypto.randomUUID().slice(0, 8)}`,
        senderId: req.user.id,
        senderName: req.user.name,
        senderRole: 'buyer',
        text: `Submitted ${asset} (${network}) payment of ${amount}. Tx Hash: ${txHash}. Awaiting Oction Hub on-chain confirmation.`,
        timestamp: now,
      });
      saveDb();
      broadcast('order_updated', { order });
      return res.json({ order, lot: sanitizeLotForClient(lot, req.user.id), pendingVerification: true });
    }

    const ref = req.body?.reference || req.body?.sessionId || order.reference;
    const expected = findOrderPayment(order, ref);
    if (!expected) {
      return res.status(400).json({ error: 'That payment reference does not belong to this order.' });
    }
    const verification = await verifyPaystackTransaction(ref);
    if (!verification.verified) {
      return res.status(400).json({ error: 'Payment has not been completed yet.' });
    }
    if (verification.mode !== 'sandbox' && !paymentMatches(expected, verification)) {
      return res.status(400).json({ error: 'Payment amount or currency does not match this order.' });
    }

    finalizeOrderPayment(db, {
      order,
      lot,
      provider: 'paystack',
      mode: verification.mode,
      reference: verification.reference || ref,
      channel: String(req.body?.channel || 'Paystack Card / Transfer'),
      verifiedVia: 'callback',
    });

    res.json({
      order,
      lot: sanitizeLotForClient(lot, req.user.id),
    });
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Payment verification failed.' });
  }
});

// Seller ships paid item to Oction Hub (Platform-Controlled Delivery)
app.post('/api/orders/:id/seller-ship', requireAuth, (req, res) => {
  const db = getDb();
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  if (order.sellerId !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Only the seller or Oction Admin can update hub shipment.' });
  }
  if (order.status !== 'paid') {
    return res.status(400).json({ error: 'Wait until buyer completes payment before shipping to Oction Hub.' });
  }

  const tracking =
    String(req.body?.trackingNumber || '').trim() ||
    `OCT-IN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

  order.sellerInboundTracking = tracking;
  order.deliveryStage = 'seller_shipped_to_hub';
  if (!Array.isArray(order.messages)) order.messages = [];
  order.messages.push({
    id: `om-${crypto.randomUUID().slice(0, 8)}`,
    senderId: req.user.id,
    senderName: req.user.name,
    senderRole: req.user.role === 'admin' ? 'admin' : 'seller',
    text: `Shipped piece to Oction Logistics Hub. Inbound tracking: ${tracking}`,
    timestamp: Date.now(),
  });
  saveDb();

  broadcast('order_updated', { order });
  res.json({ order });
});

// Basic Delivery Messaging on an Order (Buyer, Seller, or Admin)
app.post('/api/orders/:id/messages', requireAuth, (req, res) => {
  const db = getDb();
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found.' });

  const isParticipant =
    order.buyerId === req.user.id ||
    order.sellerId === req.user.id ||
    req.user.role === 'admin';
  if (!isParticipant) {
    return res.status(403).json({ error: 'Not authorized to message on this order.' });
  }

  const cleanText = String(req.body?.text || '').trim().slice(0, 320);
  if (!cleanText) return res.status(400).json({ error: 'Message cannot be empty.' });

  if (!Array.isArray(order.messages)) order.messages = [];
  const roleLabel =
    req.user.role === 'admin'
      ? 'admin'
      : order.buyerId === req.user.id
        ? 'buyer'
        : 'seller';

  const msg = {
    id: `om-${crypto.randomUUID().slice(0, 8)}`,
    senderId: req.user.id,
    senderName: req.user.name,
    senderRole: roleLabel,
    text: cleanText,
    timestamp: Date.now(),
  };

  order.messages.push(msg);
  saveDb();

  broadcast('order_updated', { order });
  res.status(201).json({ message: msg, order });
});

// ================================================================
// SIMPLE ADMIN PANEL ROUTES (Manage Listings, Users, Transactions & Hub)
// ================================================================

app.get('/api/admin/overview', requireAuth, requireAdmin, (req, res) => {
  const db = getDb();
  const paidOrders = db.orders.filter((o) => o.status === 'paid');
  const totalGmv = paidOrders.reduce((s, o) => s + (o.subtotalUsd || 0), 0);
  const platformRevenue = paidOrders.reduce((s, o) => s + (o.platformRevenueUsd || 0), 0);
  const pendingPayouts = paidOrders
    .filter((o) => o.payoutStatus !== 'released')
    .reduce((s, o) => s + (o.sellerPayoutUsd || 0), 0);
  const releasedPayouts = paidOrders
    .filter((o) => o.payoutStatus === 'released')
    .reduce((s, o) => s + (o.sellerPayoutUsd || 0), 0);

  res.json({
    stats: {
      totalGmv,
      platformRevenue,
      pendingPayouts,
      releasedPayouts,
      totalUsers: db.users.length,
      totalBids: db.lots.reduce((sum, l) => sum + (l.bids?.length || 0), 0),
      activeLots: db.lots.filter((l) => l.status === 'live').length,
      soldLots: db.lots.filter((l) => l.status === 'sold').length,
      unsoldLots: db.lots.filter((l) => l.status === 'unsold').length,
    },
    settings: {
      commissionPercent: db.settings?.commissionPercent ?? 10,
      hubAddress: db.settings?.hubAddress || PLATFORM_HUB_ADDRESS,
      ngnRate: db.settings?.ngnRate ?? Number(process.env.NGN_EXCHANGE_RATE || 1600),
      paymentWindowHours: db.settings?.paymentWindowHours ?? 24,
    },
    emailLive: Boolean(process.env.RESEND_API_KEY),
    emailFrom: process.env.EMAIL_FROM || 'OCTION™ <onboarding@resend.dev>',
    inboundWebhookSecretSet: Boolean(process.env.RESEND_WEBHOOK_SECRET),
    emailLog: (db.emailLog || []).slice(0, 40),
    subscribers: (db.subscribers || []).slice(0, 200),
    broadcasts: (db.broadcasts || []).slice(0, 30),
    supportThreads: (db.supportThreads || []).slice(0, 100),
    users: db.users.map(sanitizeUser),
    orders: db.orders.map((o) => {
      const seller = db.users.find((u) => u.id === o.sellerId);
      return {
        ...o,
        paymentDeadlineAt: o.paymentDeadlineAt || o.createdAt + 24 * 60 * 60 * 1000,
        sellerPayoutDetails: seller?.payoutDetails || o.sellerPayoutDetails || null,
      };
    }),
    lots: db.lots.map((l) => sanitizeLotForClient(l, req.user.id)),
  });
});

app.patch('/api/admin/users/:id', requireAuth, requireAdmin, (req, res) => {
  const db = getDb();
  const target = db.users.find((u) => u.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  const { role, suspended, verifiedCreator } = req.body || {};
  if (target.id === req.user.id && ((role && role !== 'admin') || suspended === true)) {
    return res.status(400).json({ error: 'You cannot demote or suspend your own admin account.' });
  }
  if (role === 'collector' || role === 'creator' || role === 'admin') {
    target.role = role;
  }
  if (typeof suspended === 'boolean') {
    target.suspended = suspended;
  }
  if (typeof verifiedCreator === 'boolean') {
    target.verifiedCreator = verifiedCreator;
  }
  saveDb();
  res.json({ user: sanitizeUser(target) });
});

app.patch('/api/admin/settings', requireAuth, requireAdmin, (req, res) => {
  const db = getDb();
  const body = req.body || {};
  const cfg = getPaymentConfig(db.settings);
  const current = {
    commissionPercent: db.settings?.commissionPercent ?? 10,
    hubAddress: db.settings?.hubAddress || PLATFORM_HUB_ADDRESS,
    ngnRate: db.settings?.ngnRate ?? Number(process.env.NGN_EXCHANGE_RATE || 1600),
    gbpRate: db.settings?.gbpRate ?? 0.79,
    eurRate: db.settings?.eurRate ?? 0.92,
    paymentWindowHours: db.settings?.paymentWindowHours ?? 24,
    cryptoWallets: cfg.cryptoWallets,
  };
  const comm = Number(body.commissionPercent);
  const ngn = Number(body.ngnRate);
  const gbp = Number(body.gbpRate);
  const eur = Number(body.eurRate);
  const winH = Number(body.paymentWindowHours);
  const cw = body.cryptoWallets || {};
  db.settings = {
    commissionPercent: Number.isFinite(comm) && comm >= 1 && comm <= 30 ? Math.round(comm) : current.commissionPercent,
    hubAddress: body.hubAddress && String(body.hubAddress).trim() ? String(body.hubAddress).trim() : current.hubAddress,
    ngnRate: Number.isFinite(ngn) && ngn >= 100 && ngn <= 10000 ? Math.round(ngn) : current.ngnRate,
    gbpRate: Number.isFinite(gbp) && gbp > 0.2 && gbp < 3 ? Number(gbp.toFixed(3)) : current.gbpRate,
    eurRate: Number.isFinite(eur) && eur > 0.2 && eur < 3 ? Number(eur.toFixed(3)) : current.eurRate,
    paymentWindowHours: Number.isFinite(winH) && winH >= 1 && winH <= 168 ? Math.round(winH) : current.paymentWindowHours,
    cryptoWallets: {
      evm: cw.evm && String(cw.evm).trim() ? String(cw.evm).trim() : current.cryptoWallets.evm,
      trc20: cw.trc20 && String(cw.trc20).trim() ? String(cw.trc20).trim() : current.cryptoWallets.trc20,
      btc: cw.btc && String(cw.btc).trim() ? String(cw.btc).trim() : current.cryptoWallets.btc,
    },
  };
  saveDb();
  res.json({ settings: db.settings });
});

app.post('/api/admin/orders/:id/confirm-crypto', requireAuth, requireAdmin, (req, res) => {
  const db = getDb();
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  const lot = db.lots.find((l) => l.id === order.lotId);
  if (!lot) return res.status(404).json({ error: 'Associated drop not found.' });
  finalizeOrderPayment(db, {
    order,
    lot,
    provider: 'crypto',
    mode: 'live',
    reference: order.cryptoPayment?.txHash || order.reference,
    channel: order.paymentChannel || 'Crypto On-Chain',
    verifiedVia: 'admin_crypto',
  });
  res.json({ order, lot: sanitizeLotForClient(lot, req.user.id) });
});

// Admin Unpaid-Winner Enforcement: Relist Drop (+24h)
app.post('/api/admin/orders/:id/relist', requireAuth, requireAdmin, (req, res) => {
  const db = getDb();
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  if (order.status === 'paid') return res.status(400).json({ error: 'Cannot relist a paid order.' });

  const lot = db.lots.find((l) => l.id === order.lotId);
  if (!lot) return res.status(404).json({ error: 'Associated drop not found.' });

  const buyer = db.users.find((u) => u.id === order.buyerId);
  if (buyer) buyer.nonPaymentStrikes = (buyer.nonPaymentStrikes || 0) + 1;

  order.status = 'cancelled';
  order.deliveryStage = 'cancelled';
  order.cancelledAt = Date.now();
  order.cancelReason = 'Unpaid winner — relisted by Oction Admin';

  // Remove defaulting winner's bids and reopen for +24h
  lot.bids = (lot.bids || []).filter((b) => b.bidderId !== order.buyerId);
  if (lot.proxyBids) delete lot.proxyBids[order.buyerId];
  lot.currentBid = lot.bids.length > 0 ? lot.bids[lot.bids.length - 1].amount : lot.startingPrice;
  lot.status = 'live';
  lot.paymentStatus = 'unpaid';
  lot.endTime = Date.now() + 24 * 60 * 60 * 1000;

  pushActivity({
    id: `act-${crypto.randomUUID().slice(0, 8)}`,
    type: 'listed',
    lotId: lot.id,
    lotNumber: lot.lotNumber,
    lotTitle: lot.title,
    paddle: 'HUB',
    bidderName: 'Oction Admin',
    amount: lot.currentBid,
    message: `RELISTED · ${lot.lotNumber} reopened for 24h after unpaid winner (${order.buyerName})`,
    timestamp: Date.now(),
  });
  saveDb();
  broadcast('reset', { time: Date.now() });
  res.json({ order, lot: sanitizeLotForClient(lot, req.user.id) });
});

// Admin Unpaid-Winner Enforcement: Offer to Runner-Up Bidder
app.post('/api/admin/orders/:id/offer-runner-up', requireAuth, requireAdmin, (req, res) => {
  const db = getDb();
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  if (order.status === 'paid') return res.status(400).json({ error: 'Cannot reassign a paid order.' });

  const lot = db.lots.find((l) => l.id === order.lotId);
  if (!lot) return res.status(404).json({ error: 'Associated drop not found.' });

  const remainingBids = (lot.bids || []).filter((b) => b.bidderId !== order.buyerId);
  if (remainingBids.length === 0) {
    return res.status(400).json({ error: 'No runner-up bidder exists on this drop. Use Relist instead.' });
  }

  const buyer = db.users.find((u) => u.id === order.buyerId);
  if (buyer) buyer.nonPaymentStrikes = (buyer.nonPaymentStrikes || 0) + 1;

  order.status = 'cancelled';
  order.deliveryStage = 'cancelled';
  order.cancelledAt = Date.now();
  order.cancelReason = 'Unpaid winner — reassigned to runner-up';

  lot.bids = remainingBids;
  if (lot.proxyBids) delete lot.proxyBids[order.buyerId];
  const runnerUp = remainingBids[remainingBids.length - 1];
  lot.currentBid = runnerUp.amount;
  lot.status = 'sold';
  lot.paymentStatus = 'pending_payment';

  const newOrder = ensurePendingOrderForWonLot(db, lot, runnerUp.bidderId);
  pushActivity({
    id: `act-${crypto.randomUUID().slice(0, 8)}`,
    type: 'settled',
    lotId: lot.id,
    lotNumber: lot.lotNumber,
    lotTitle: lot.title,
    paddle: runnerUp.paddle,
    bidderName: runnerUp.bidderName,
    amount: runnerUp.amount,
    message: `RUNNER-UP OFFER · ${lot.lotNumber} awarded to ${runnerUp.bidderName} at $${runnerUp.amount.toLocaleString()}`,
    timestamp: Date.now(),
  });
  saveDb();
  broadcast('reset', { time: Date.now() });
  res.json({ cancelledOrder: order, newOrder, lot: sanitizeLotForClient(lot, req.user.id) });
});

app.post('/api/admin/orders/:id/stage', requireAuth, requireAdmin, (req, res) => {
  const db = getDb();
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found.' });

  const { stage, trackingNumber, carrier, note } = req.body || {};
  if (!DELIVERY_STAGES.includes(stage)) {
    return res.status(400).json({ error: 'Invalid delivery stage.' });
  }

  order.deliveryStage = stage;
  if (carrier && String(carrier).trim()) {
    order.carrier = String(carrier).trim();
  }
  if (stage === 'shipped_to_buyer') {
    order.buyerOutboundTracking =
      String(trackingNumber || '').trim() ||
      `OCT-DHL-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  }
  if (stage === 'delivered') {
    order.payoutStatus = 'released';
    order.payoutReleasedAt = Date.now();
  }

  const stageNote =
    note && String(note).trim()
      ? String(note).trim()
      : stage === 'hub_inspecting'
        ? 'Received at Oction Hub — condition & 1-of-1 verification in progress.'
        : stage === 'shipped_to_buyer'
          ? `Inspection passed! Packaged & dispatched via ${order.carrier}. Tracking #: ${order.buyerOutboundTracking}`
          : stage === 'delivered'
            ? `Confirmed delivered to buyer! Seller payout ($${order.sellerPayoutUsd.toLocaleString()} after 10% commission) released.`
            : `Order updated to stage: ${stage}`;

  if (!Array.isArray(order.messages)) order.messages = [];
  order.messages.push({
    id: `om-${crypto.randomUUID().slice(0, 8)}`,
    senderId: req.user.id,
    senderName: 'Oction Hub Admin',
    senderRole: 'admin',
    text: stageNote,
    timestamp: Date.now(),
  });
  saveDb();

  broadcast('order_updated', { order });
  res.json({ order });
});

app.patch('/api/admin/lots/:id', requireAuth, requireAdmin, (req, res) => {
  const db = getDb();
  const lot = db.lots.find((l) => l.id === req.params.id);
  if (!lot) return res.status(404).json({ error: 'Lot not found.' });

  const { featured, status, extendHours } = req.body || {};
  if (typeof featured === 'boolean') {
    if (featured) {
      for (const l of db.lots) l.featured = false;
    }
    lot.featured = featured;
  }
  if (status === 'live' || status === 'unsold' || status === 'sold') {
    lot.status = status;
  }
  if (Number.isFinite(Number(extendHours)) && Number(extendHours) > 0) {
    const base = Math.max(Date.now(), lot.endTime || Date.now());
    lot.endTime = base + Number(extendHours) * 60 * 60 * 1000;
    lot.status = 'live';
  }
  saveDb();
  broadcast('reset', { time: Date.now() });
  res.json({ lot: sanitizeLotForClient(lot, req.user.id) });
});

app.post('/api/admin/lots/:id/settle', requireAuth, requireAdmin, (req, res) => {
  const db = getDb();
  const lot = db.lots.find((l) => l.id === req.params.id);
  if (!lot) return res.status(404).json({ error: 'Lot not found.' });
  if (lot.status !== 'live') {
    return res.status(400).json({ error: 'Lot is already closed.' });
  }

  const now = Date.now();
  const reserveMet =
    lot.reservePrice == null ||
    (lot.bids.length > 0 && lot.currentBid >= lot.reservePrice);
  lot.status = lot.bids.length > 0 && reserveMet ? 'sold' : 'unsold';
  lot.endTime = now;

  const winner = lot.bids.length > 0 ? lot.bids[lot.bids.length - 1] : null;
  let order = null;
  if (lot.status === 'sold' && winner) {
    order = ensurePendingOrderForWonLot(db, lot, winner.bidderId);
  }

  const activityEntry = {
    id: `act-${crypto.randomUUID().slice(0, 8)}`,
    type: 'settled',
    lotId: lot.id,
    lotNumber: lot.lotNumber,
    lotTitle: lot.title,
    paddle: winner?.paddle || 'HOUSE',
    bidderName: winner?.bidderName || 'Reserve Not Met',
    amount: lot.currentBid,
    message:
      lot.status === 'sold'
        ? `HAMMERED! ${lot.lotNumber} · ${lot.title} won by TAG ${winner.paddle} at $${lot.currentBid.toLocaleString()}`
        : `CLOSED · ${lot.lotNumber} · ${lot.title} closed without meeting reserve`,
    timestamp: now,
  };
  pushActivity(activityEntry);
  saveDb();

  broadcast('lot_settled', {
    lot: sanitizeLotForClient(lot),
    winnerId: lot.status === 'sold' ? winner?.bidderId : null,
    activity: activityEntry,
  });

  res.json({ lot: sanitizeLotForClient(lot, req.user.id), order });
});

app.delete('/api/admin/lots/:id', requireAuth, requireAdmin, (req, res) => {
  const db = getDb();
  const idx = db.lots.findIndex((l) => l.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Lot not found.' });
  db.lots.splice(idx, 1);
  saveDb();
  broadcast('reset', { time: Date.now() });
  res.json({ ok: true });
});

// ================================================================
// AUCTION CATALOGUE & LIVE BIDDING ROUTES
// ================================================================

app.get('/api/meta', (req, res) => {
  res.json({
    categories: CATEGORIES,
    liveFloorEnabled,
    paymentConfig: getPaymentConfig(),
    user: sanitizeUser(req.user || null),
    serverTime: Date.now(),
  });
});

app.get('/api/lots', (req, res) => {
  const db = getDb();
  const { category, status, q, sort } = req.query;
  const cid = req.user?.id || '';

  let list = db.lots.map((l) => sanitizeLotForClient(l, cid));

  if (category && category !== 'All') {
    list = list.filter((l) => l.category === category);
  }

  if (status === 'live') {
    list = list.filter((l) => l.status === 'live');
  } else if (status === 'ending-soon') {
    const twoHours = 2 * 60 * 60 * 1000;
    list = list.filter((l) => l.status === 'live' && l.endTime - Date.now() <= twoHours);
  } else if (status === 'archive') {
    list = list.filter((l) => l.status !== 'live');
  }

  if (q && typeof q === 'string' && q.trim()) {
    const needle = q.trim().toLowerCase();
    list = list.filter(
      (l) =>
        l.title.toLowerCase().includes(needle) ||
        l.creator.toLowerCase().includes(needle) ||
        l.category.toLowerCase().includes(needle) ||
        l.lotNumber.toLowerCase().includes(needle) ||
        l.materials.toLowerCase().includes(needle) ||
        l.origin.toLowerCase().includes(needle)
    );
  }

  if (sort === 'ending-soonest') {
    list.sort((a, b) => {
      if (a.status === 'live' && b.status !== 'live') return -1;
      if (a.status !== 'live' && b.status === 'live') return 1;
      return a.endTime - b.endTime;
    });
  } else if (sort === 'highest-bid') {
    list.sort((a, b) => b.currentBid - a.currentBid);
  } else if (sort === 'most-active') {
    list.sort((a, b) => b.bidCount - a.bidCount);
  } else if (sort === 'newest') {
    list.sort((a, b) => b.startTime - a.startTime);
  } else {
    list.sort((a, b) => {
      if (a.featured && !b.featured) return -1;
      if (!a.featured && b.featured) return 1;
      if (a.status === 'live' && b.status !== 'live') return -1;
      if (a.status !== 'live' && b.status === 'live') return 1;
      return a.endTime - b.endTime;
    });
  }

  res.json({
    lots: list,
    totalCount: db.lots.length,
    liveCount: db.lots.filter((l) => l.status === 'live').length,
    serverTime: Date.now(),
  });
});

app.get('/api/lots/:id', (req, res) => {
  const db = getDb();
  const lot = db.lots.find((l) => l.id === req.params.id);
  if (!lot) return res.status(404).json({ error: 'Lot not found.' });
  const cid = req.user?.id || '';
  res.json({ lot: sanitizeLotForClient(lot, cid), serverTime: Date.now() });
});

app.post('/api/lots', requireAuth, upload.array('images', 5), (req, res) => {
  const db = getDb();
  const body = req.body || {};

  const title = String(body.title || '').trim();
  const creator = String(body.creator || '').trim();
  const category = CATEGORIES.includes(body.category) ? body.category : 'Customs & Garms';
  const startingPrice = Math.round(Number(body.startingPrice || 0));

  if (!title || !creator || !Number.isFinite(startingPrice) || startingPrice < 50) {
    return res.status(400).json({
      error: 'Please provide a title, creator/maker name, and starting price of at least $50.',
    });
  }

  const reserveRaw = body.reservePrice ? Math.round(Number(body.reservePrice)) : null;
  const reservePrice =
    reserveRaw && Number.isFinite(reserveRaw) && reserveRaw >= startingPrice
      ? reserveRaw
      : null;

  const durationMinutes = Math.max(
    5,
    Math.min(10080, Math.round(Number(body.durationMinutes || 4320)))
  );

  const uploadedFiles = Array.isArray(req.files) ? req.files : [];
  const types = uploadedFiles.map((f) => detectImageType(f.buffer));
  if (types.includes(null)) {
    return res.status(400).json({ error: 'Photos must be JPEG, PNG or WebP images.' });
  }
  let images = uploadedFiles.map((f, i) => {
    const filename = `piece-${Date.now()}-${crypto.randomUUID().slice(0, 6)}.${types[i].ext}`;
    fs.writeFileSync(path.join(UPLOADS_DIR, filename), f.buffer);
    return `/uploads/${filename}`;
  });
  if (images.length === 0) {
    if (body.imageUrl && typeof body.imageUrl === 'string' && body.imageUrl.trim()) {
      images = [body.imageUrl.trim()];
    } else {
      images = ['/lots/street-jacket.svg'];
    }
  }
  const imageUrl = images[0];

  const seq = db.nextLotSequence || db.lots.length + 1;
  db.nextLotSequence = seq + 1;
  const padded = String(seq).padStart(3, '0');
  const now = Date.now();

  const provenanceList = [];
  if (body.provenanceNote && String(body.provenanceNote).trim()) {
    provenanceList.push({
      year: String(body.year || '2026'),
      event: String(body.provenanceNote).trim(),
    });
  }
  provenanceList.push({
    year: '2026',
    event: `Listed on Oction 1-of-1 Floor by ${req.user.name} (Platform-controlled delivery)`,
  });

  const newLot = {
    id: `lot-${padded}-${crypto.randomUUID().slice(0, 4)}`,
    lotNumber: `DROP ${padded}`,
    title,
    creator,
    origin: String(body.origin || req.user.city || 'East London / Lagos').trim(),
    year: String(body.year || '2026').trim(),
    category,
    edition: String(body.edition || '1 OF 1 — NO COPIES').trim(),
    imageUrl,
    images,
    featured: false,
    description:
      String(body.description || '').trim() ||
      'A singular one-of-one piece listed on Oction with platform-controlled inspection and tracked delivery.',
    materials: String(body.materials || 'Custom hand-worked materials').trim(),
    dimensions: String(body.dimensions || '1-of-1 custom sizing').trim(),
    condition: String(body.condition || 'DS / Fresh Off Studio Wall').trim(),
    certificateId: `OCT-2026-NEW-${padded}`,
    provenance: provenanceList,
    shippingNote:
      String(body.shippingNote || '').trim() ||
      'Seller ships to Oction Hub → condition check & packaging → tracked delivery to buyer.',
    startingPrice,
    currentBid: startingPrice,
    reservePrice,
    startTime: now,
    endTime: now + durationMinutes * 60 * 1000,
    extensionsCount: 0,
    status: 'live',
    consignorId: req.user.id,
    consignorName: req.user.name,
    watchers: [req.user.id],
    reactions: { fire: 1, grail: 0, cop: 0, crown: 0 },
    comments: [],
    proxyBids: {},
    bids: [],
  };

  db.lots.unshift(newLot);

  const activityEntry = {
    id: `act-${crypto.randomUUID().slice(0, 8)}`,
    type: 'listed',
    lotId: newLot.id,
    lotNumber: newLot.lotNumber,
    lotTitle: newLot.title,
    paddle: 'NEW DROP',
    bidderName: newLot.consignorName,
    amount: newLot.startingPrice,
    message: `FRESH 1/1 DROP: ${newLot.lotNumber} · ${newLot.title} (opens at $${newLot.startingPrice.toLocaleString()})`,
    timestamp: now,
  };
  pushActivity(activityEntry);
  saveDb();

  const sanitized = sanitizeLotForClient(newLot, req.user.id);
  broadcast('lot_created', { lot: sanitized, activity: activityEntry });

  res.status(201).json({ lot: sanitized });
});

app.post('/api/lots/:id/bids', requireAuth, (req, res) => {
  const db = getDb();
  const lot = db.lots.find((l) => l.id === req.params.id);
  if (!lot) return res.status(404).json({ error: 'Lot not found.' });

  const { amount, mode } = req.body || {};

  const result = executeBid(lot, {
    bidderId: req.user.id,
    bidderName: req.user.name,
    paddle: req.user.paddle,
    amount,
    mode: mode === 'proxy' ? 'proxy' : 'manual',
  });

  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }

  let activityEntry = null;
  if (!result.proxyOnlyUpdate && result.newBids.length > 0) {
    const lastBid = result.newBids[result.newBids.length - 1];
    activityEntry = {
      id: `act-${crypto.randomUUID().slice(0, 8)}`,
      type: result.extended ? 'extended' : 'bid',
      lotId: lot.id,
      lotNumber: lot.lotNumber,
      lotTitle: lot.title,
      paddle: lastBid.paddle,
      bidderName: lastBid.bidderName,
      amount: lastBid.amount,
      message: `TAG ${lastBid.paddle} (${lastBid.bidderName}) bid $${lastBid.amount.toLocaleString()} on ${lot.lotNumber} · ${lot.title}`,
      timestamp: Date.now(),
    };
    pushActivity(activityEntry);
  }

  saveDb();

  const publicLot = sanitizeLotForClient(lot);
  if (!result.proxyOnlyUpdate) {
    broadcast('bid', {
      lot: publicLot,
      newBids: result.newBids,
      outbidUserIds: result.outbidUserIds,
      extended: result.extended,
      activity: activityEntry,
    });
  }

  res.json({
    lot: sanitizeLotForClient(lot, req.user.id),
    extended: result.extended,
    callerWonLead: result.callerWonLead ?? true,
    statusMessage: result.statusMessage,
  });
});

app.post('/api/lots/:id/watch', requireAuth, (req, res) => {
  const db = getDb();
  const lot = db.lots.find((l) => l.id === req.params.id);
  if (!lot) return res.status(404).json({ error: 'Lot not found.' });

  if (!Array.isArray(lot.watchers)) lot.watchers = [];
  const idx = lot.watchers.indexOf(req.user.id);
  if (idx >= 0) {
    lot.watchers.splice(idx, 1);
  } else {
    lot.watchers.push(req.user.id);
  }
  saveDb();

  res.json({ lot: sanitizeLotForClient(lot, req.user.id) });
});

app.post('/api/lots/:id/simulate-bid', (req, res) => {
  const db = getDb();
  const lot = db.lots.find((l) => l.id === req.params.id);
  if (!lot) return res.status(404).json({ error: 'Lot not found.' });
  if (lot.status !== 'live') {
    return res.status(400).json({ error: 'Cannot simulate bids on a closed lot.' });
  }

  const outcome = simulateRivalBidOnLot(lot);
  if (!outcome) {
    return res.status(400).json({ error: 'No rival bid could be placed right now.' });
  }

  res.json({
    lot: sanitizeLotForClient(lot, req.user?.id || ''),
    rival: outcome.rival,
    extended: outcome.result.extended,
  });
});

app.post('/api/lots/:id/chat', requireAuth, (req, res) => {
  const db = getDb();
  const lot = db.lots.find((l) => l.id === req.params.id);
  if (!lot) return res.status(404).json({ error: 'Lot not found.' });

  const cleanText = String(req.body?.text || '').trim().slice(0, 240);
  if (!cleanText) {
    return res.status(400).json({ error: 'Message cannot be empty.' });
  }

  if (!Array.isArray(lot.comments)) lot.comments = [];
  const comment = {
    id: `c-${crypto.randomUUID().slice(0, 8)}`,
    senderId: req.user.id,
    senderName: req.user.name,
    paddle: req.user.paddle,
    text: cleanText,
    timestamp: Date.now(),
  };

  lot.comments.push(comment);
  if (lot.comments.length > 80) lot.comments.shift();
  saveDb();

  broadcast('chat', { lotId: lot.id, comment });
  res.status(201).json({ comment });
});

app.post('/api/lots/:id/react', (req, res) => {
  const db = getDb();
  const lot = db.lots.find((l) => l.id === req.params.id);
  if (!lot) return res.status(404).json({ error: 'Lot not found.' });

  const allowed = ['fire', 'grail', 'cop', 'crown'];
  const reaction = String(req.body?.reaction || '');
  if (!allowed.includes(reaction)) {
    return res.status(400).json({ error: 'Invalid reaction type.' });
  }

  if (!lot.reactions) {
    lot.reactions = { fire: 0, grail: 0, cop: 0, crown: 0 };
  }
  lot.reactions[reaction] = (lot.reactions[reaction] || 0) + 1;
  saveDb();

  const payload = {
    lotId: lot.id,
    reaction,
    count: lot.reactions[reaction],
    reactions: lot.reactions,
    paddle: req.user?.paddle || '#000',
    senderName: req.user?.name || '@guest',
  };

  broadcast('reaction', payload);
  res.json(payload);
});

app.get('/api/activity', (_req, res) => {
  const db = getDb();
  res.json({ activity: db.activity.slice(0, 30) });
});

app.post('/api/floor-mode', requireAuth, requireAdmin, (req, res) => {
  liveFloorEnabled = Boolean(req.body?.enabled);
  if (liveFloorEnabled) {
    scheduleLiveFloorTick();
  } else if (liveFloorTimer) {
    clearTimeout(liveFloorTimer);
    liveFloorTimer = null;
  }
  broadcast('floor_mode', { liveFloorEnabled });
  res.json({ liveFloorEnabled });
});

// ---- Marketing Drop Alerts & Support Inbox (Local Express parity with Cloudflare Worker) ----
app.post('/api/subscribe', async (req, res) => {
  const db = getDb();
  const cleanEmail = String(req.body?.email || req.user?.email || '').trim().toLowerCase();
  const cleanName = String(req.body?.name || req.user?.name || '').trim().slice(0, 60);
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'Enter a valid email address for Drop Alerts.' });
  }
  if (!Array.isArray(db.subscribers)) db.subscribers = [];
  let sub = db.subscribers.find((s) => s.email === cleanEmail);
  const now = Date.now();
  if (sub) {
    sub.subscribed = true;
    sub.unsubscribedAt = null;
    if (cleanName) sub.name = cleanName;
  } else {
    sub = {
      id: `sub-${crypto.randomUUID().slice(0, 8)}`,
      email: cleanEmail,
      name: cleanName || cleanEmail.split('@')[0],
      source: String(req.body?.source || 'footer_opt_in').slice(0, 40),
      subscribed: true,
      unsubscribeToken: crypto.randomUUID().replace(/-/g, ''),
      createdAt: now,
      unsubscribedAt: null,
    };
    db.subscribers.unshift(sub);
  }
  saveDb();
  const origin = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  sendOctionEmail(db, {
    to: sub.email,
    subject: 'You’re on the OCTION™ 1-of-1 Drop List',
    type: 'drop_alerts_opt_in',
    headline: 'Drop Alerts Confirmed',
    lines: [`You're officially on the OCTION™ early-access list.`],
    ctaLabel: 'View Live Floor',
    ctaUrl: `${origin}/`,
    unsubscribeUrl: `${origin}/api/unsubscribe?token=${encodeURIComponent(sub.unsubscribeToken)}`,
    idempotencyKey: `sub-confirm-${sub.id}-${Math.floor(now / 60000)}`,
  }).catch(() => {});
  res.status(201).json({ ok: true, subscriber: { id: sub.id, email: sub.email, subscribed: true } });
});

app.get('/api/unsubscribe', (req, res) => {
  const db = getDb();
  const token = String(req.query?.token || '');
  if (!Array.isArray(db.subscribers)) db.subscribers = [];
  const sub = token ? db.subscribers.find((s) => s.unsubscribeToken === token) : null;
  if (sub) {
    sub.subscribed = false;
    sub.unsubscribedAt = Date.now();
    saveDb();
  }
  res.type('html').send(`<h1>${sub ? 'Unsubscribed from OCTION™ Drop Alerts' : 'Preference Updated'}</h1>`);
});

app.post('/api/support', async (req, res) => {
  const db = getDb();
  const fromEmail = String(req.body?.email || req.user?.email || '').trim().toLowerCase();
  const fromName = String(req.body?.name || req.user?.name || '').trim().slice(0, 64) || 'Collector';
  const subject = String(req.body?.subject || '').trim().slice(0, 120);
  const message = String(req.body?.message || '').trim().slice(0, 2000);
  const orderRef = String(req.body?.orderRef || '').trim().slice(0, 60) || null;
  if (!fromEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail)) {
    return res.status(400).json({ error: 'Enter a valid email address so Oction Support can reply.' });
  }
  if (subject.length < 2 || message.length < 5) {
    return res.status(400).json({ error: 'Provide a subject and message.' });
  }
  if (!Array.isArray(db.supportThreads)) db.supportThreads = [];
  const now = Date.now();
  const thread = {
    id: `sup-${crypto.randomUUID().slice(0, 8)}`,
    fromEmail,
    fromName,
    subject,
    status: 'open',
    source: 'web',
    orderRef,
    createdAt: now,
    updatedAt: now,
    messages: [{ id: `sm-${crypto.randomUUID().slice(0, 8)}`, direction: 'inbound', senderName: fromName, senderEmail: fromEmail, text: message, timestamp: now }],
  };
  db.supportThreads.unshift(thread);
  saveDb();
  sendOctionEmail(db, {
    to: fromEmail,
    subject: `We received your message: ${subject} [${thread.id}]`,
    type: 'support_ack',
    headline: 'OCTION™ Support Received Your Request',
    lines: [`Hi ${fromName}, ticket ${thread.id} is in our queue. We will reply shortly.`],
    idempotencyKey: `support-ack-${thread.id}`,
  }).catch(() => {});
  res.status(201).json({ ok: true, threadId: thread.id });
});

app.post('/api/webhooks/resend-inbound', (req, res) => {
  const db = getDb();
  const payload = req.body || {};
  if (payload?.type !== 'email.received') return res.json({ received: true, ignored: payload?.type || 'unknown' });
  const data = payload.data || {};
  const rawFrom = Array.isArray(data.from) ? data.from[0] : String(data.from || '');
  const emailMatch = rawFrom.match(/<([^>]+)>/);
  const fromEmail = (emailMatch ? emailMatch[1] : rawFrom).trim().toLowerCase() || 'unknown@sender.invalid';
  const fromName = (emailMatch ? rawFrom.replace(/<[^>]+>/, '').replace(/"/g, '').trim() : fromEmail.split('@')[0]) || 'Collector';
  const subject = String(data.subject || '(No subject)').trim().slice(0, 140);
  const textBody = (String(data.text || '').trim() || stripHtmlPlain(data.html || '') || '(Empty message body)').slice(0, 4000);
  if (!Array.isArray(db.supportThreads)) db.supportThreads = [];
  const now = Date.now();
  const thread = {
    id: `sup-${crypto.randomUUID().slice(0, 8)}`,
    fromEmail,
    fromName,
    subject,
    status: 'open',
    source: 'email',
    orderRef: null,
    createdAt: now,
    updatedAt: now,
    messages: [{ id: `sm-${crypto.randomUUID().slice(0, 8)}`, direction: 'inbound', senderName: fromName, senderEmail: fromEmail, text: textBody, timestamp: now }],
  };
  db.supportThreads.unshift(thread);
  saveDb();
  res.json({ received: true, threadId: thread.id });
});

app.post('/api/admin/broadcasts', requireAuth, requireAdmin, async (req, res) => {
  const db = getDb();
  const subject = String(req.body?.subject || '').trim().slice(0, 140);
  const headline = String(req.body?.headline || subject).trim().slice(0, 140);
  const message = String(req.body?.message || '').trim().slice(0, 3000);
  const testOnly = Boolean(req.body?.testOnly);
  const lotId = req.body?.lotId ? String(req.body.lotId).trim() : null;
  if (subject.length < 3 || message.length < 5) return res.status(400).json({ error: 'Provide a subject and message.' });
  const origin = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  const featuredLot = lotId ? db.lots.find((l) => l.id === lotId) : null;
  const recipients = testOnly
    ? [{ id: req.user.id, email: req.user.email, name: req.user.name, unsubscribeToken: 'test-preview' }]
    : (db.subscribers || []).filter((s) => s.subscribed !== false);
  if (recipients.length === 0) return res.status(400).json({ error: 'No active opted-in subscribers yet.' });
  const broadcastId = `brd-${crypto.randomUUID().slice(0, 8)}`;
  const lines = message.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (featuredLot) lines.push(`Featured Drop: ${featuredLot.lotNumber} · ${featuredLot.title} — ${formatNairaDualServer(featuredLot.currentBid, db.settings?.ngnRate || 1600)}`);
  let sentCount = 0;
  let failedCount = 0;
  for (const rec of recipients) {
    const out = await sendOctionEmail(db, {
      to: rec.email,
      subject: testOnly ? `[TEST] ${subject}` : subject,
      type: testOnly ? 'broadcast_test' : 'drop_broadcast',
      headline,
      lines,
      ctaLabel: featuredLot ? `Bid on ${featuredLot.lotNumber}` : 'Explore Live Floor',
      ctaUrl: featuredLot ? `${origin}/drop/${encodeURIComponent(featuredLot.id)}` : `${origin}/`,
      unsubscribeUrl: `${origin}/api/unsubscribe?token=${encodeURIComponent(rec.unsubscribeToken || 'preview')}`,
      idempotencyKey: `broadcast-${broadcastId}-${rec.id}`,
    });
    if (out.status === 'sent' || out.status === 'logged') sentCount++;
    else failedCount++;
  }
  if (!Array.isArray(db.broadcasts)) db.broadcasts = [];
  const record = { id: broadcastId, subject, headline, message, dropId: featuredLot?.id || null, dropNumber: featuredLot?.lotNumber || null, recipientCount: recipients.length, sentCount, failedCount, testOnly, sentBy: req.user.name, sentAt: Date.now() };
  db.broadcasts.unshift(record);
  saveDb();
  res.status(201).json({ broadcast: record, emailLive: Boolean(process.env.RESEND_API_KEY) });
});

app.delete('/api/admin/subscribers/:id', requireAuth, requireAdmin, (req, res) => {
  const db = getDb();
  db.subscribers = (db.subscribers || []).filter((s) => s.id !== req.params.id);
  saveDb();
  res.json({ ok: true });
});

app.post('/api/admin/inbox/:id/reply', requireAuth, requireAdmin, async (req, res) => {
  const db = getDb();
  const thread = (db.supportThreads || []).find((t) => t.id === req.params.id);
  if (!thread) return res.status(404).json({ error: 'Support thread not found.' });
  const text = String(req.body?.text || '').trim().slice(0, 3000);
  if (text.length < 2) return res.status(400).json({ error: 'Enter a reply message.' });
  const msgId = `sm-${crypto.randomUUID().slice(0, 8)}`;
  const emailResult = await sendOctionEmail(db, {
    to: thread.fromEmail,
    subject: thread.subject.toLowerCase().startsWith('re:') ? thread.subject : `Re: ${thread.subject} [${thread.id}]`,
    type: 'support_reply',
    headline: 'OCTION™ Support Reply',
    lines: text.split(/\n+/).map((l) => l.trim()).filter(Boolean),
    idempotencyKey: `support-reply-${msgId}`,
  });
  const msg = { id: msgId, direction: 'outbound', senderName: `${req.user.name} (Oction Support)`, senderEmail: process.env.EMAIL_FROM || 'OCTION™ <onboarding@resend.dev>', text, resendId: emailResult.resendId || null, deliveryStatus: emailResult.status, timestamp: Date.now() };
  thread.messages.push(msg);
  thread.updatedAt = Date.now();
  saveDb();
  res.status(201).json({ thread, message: msg });
});

app.patch('/api/admin/inbox/:id', requireAuth, requireAdmin, (req, res) => {
  const db = getDb();
  const thread = (db.supportThreads || []).find((t) => t.id === req.params.id);
  if (!thread) return res.status(404).json({ error: 'Support thread not found.' });
  if (req.body?.status === 'open' || req.body?.status === 'resolved') {
    thread.status = req.body.status;
    thread.updatedAt = Date.now();
    saveDb();
  }
  res.json({ thread });
});

app.post('/api/reset-demo', requireAuth, requireAdmin, (_req, res) => {
  const fresh = resetDb();
  broadcast('reset', { time: Date.now() });
  res.json({ ok: true, count: fresh.lots.length });
});

// Serve built frontend in production mode (with dynamic Open Graph cards on /drop/:id)
function escapeHtmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
    const indexPath = path.join(DIST_DIR, 'index.html');
    const dropMatch = req.path.match(/^\/drop\/([^/]+)$/);
    if (dropMatch) {
      const lot = getDb().lots.find((l) => l.id === decodeURIComponent(dropMatch[1]));
      if (lot && fs.existsSync(indexPath)) {
        const origin = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
        const ogTitle = `${lot.lotNumber}: ${lot.title} — $${Number(lot.currentBid).toLocaleString()} | OCTION™`;
        const ogDesc = `1-of-1 by ${lot.creator} · ${lot.status === 'live' ? 'Live Auction' : lot.status.toUpperCase()} · Verified via Oction Hub`;
        const ogImage = lot.imageUrl.startsWith('http') ? lot.imageUrl : `${origin}${lot.imageUrl}`;
        const ogUrl = `${origin}/drop/${encodeURIComponent(lot.id)}`;
        const metaTags = `
    <meta name="description" content="${escapeHtmlAttr(ogDesc)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="OCTION™" />
    <meta property="og:title" content="${escapeHtmlAttr(ogTitle)}" />
    <meta property="og:description" content="${escapeHtmlAttr(ogDesc)}" />
    <meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />
    <meta property="og:url" content="${escapeHtmlAttr(ogUrl)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtmlAttr(ogTitle)}" />
    <meta name="twitter:description" content="${escapeHtmlAttr(ogDesc)}" />
    <meta name="twitter:image" content="${escapeHtmlAttr(ogImage)}" />`;
        const html = fs
          .readFileSync(indexPath, 'utf8')
          .replace(/<title>.*?<\/title>/, `<title>${escapeHtmlAttr(ogTitle)}</title>${metaTags}`);
        return res.type('html').send(html);
      }
    }
    res.sendFile(indexPath);
  });
}

app.use((err, _req, res, _next) => {
  res.status(400).json({ error: err?.message || 'Unexpected server error.' });
});

app.listen(PORT, HOST, () => {
  getDb();
  console.log(`OCTION™ 1OF1 Auction API listening on http://127.0.0.1:${PORT} (host ${HOST})`);
});
