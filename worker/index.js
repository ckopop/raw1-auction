import { DurableObject } from 'cloudflare:workers';

const CATEGORIES = [
  'Customs & Garms',
  'Street Art',
  'Objects & Rugs',
  'Sculpture & Toys',
  'Skate & Decks',
  'Footwear',
  'Jewelry',
];

const RIVAL_COLLECTORS = [
  { id: 'rival-ldn', name: 'Shoreditch Kidz', paddle: '#114', city: 'East London' },
  { id: 'rival-lagos', name: 'Lagos Alté Club', paddle: '#209', city: 'Lagos' },
  { id: 'rival-ny', name: 'LES Underground', paddle: '#318', city: 'New York' },
  { id: 'rival-tokyo', name: 'Harajuku Plug', paddle: '#087', city: 'Tokyo' },
  { id: 'rival-paris', name: 'Marais Skate Fam', paddle: '#512', city: 'Paris' },
  { id: 'rival-ber', name: 'Kreuzberg Raw', paddle: '#640', city: 'Berlin' },
];

const CROWD_HYPE_LINES = [
  'nah this piece is actually crazy 🔥',
  '1 of 1 no restock gotta lock this in',
  'whoever just bumped that bid is wild 😭',
  'LDN to Lagos heat right here',
  'that brushwork goes stupid fr',
  'watching this clock till the last second ⚡',
  'instant grail status no cap',
  'cleanest drop on the floor tonight',
];

const PLATFORM_HUB_ADDRESS =
  'Oction Verification & Logistics Hub · Unit 4B, 14 Redchurch St, London E2 7DD / 22 Admiralty Way, Lekki Phase 1, Lagos';

const DELIVERY_STAGES = [
  'pending_payment',
  'paid',
  'seller_shipped_to_hub',
  'hub_inspecting',
  'shipped_to_buyer',
  'delivered',
];

const COOKIE_NAME = 'raw1_session';
const TOKEN_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const COMMISSION_RATE = 0.10;

// ---- Web Crypto Helpers (PBKDF2-SHA256 + HMAC-SHA256) ----
function toHex(buf) {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function b64urlEncode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function timingSafeEqualStr(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(password)),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    key,
    256
  );
  return `${toHex(salt)}:${toHex(bits)}`;
}

async function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [saltHex, expectedHex] = stored.split(':');
  const salt = fromHex(saltHex);
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(password)),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    key,
    256
  );
  return timingSafeEqualStr(toHex(bits), expectedHex);
}

async function hmacSign(data, secret) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  let bin = '';
  for (const b of new Uint8Array(sig)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function signSessionToken(user, secret) {
  const header = b64urlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64urlEncode(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      paddle: user.paddle,
      exp: Date.now() + TOKEN_TTL_MS,
    })
  );
  const data = `${header}.${payload}`;
  const sig = await hmacSign(data, secret);
  return `${data}.${sig}`;
}

async function verifySessionToken(token, secret) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;
  const expected = await hmacSign(`${header}.${payload}`, secret);
  if (!timingSafeEqualStr(sig, expected)) return null;
  try {
    const parsed = JSON.parse(b64urlDecode(payload));
    if (!parsed.sub || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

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

// Identify an upload by its contents; the client's file name and type are not trusted.
function detectImageType(b) {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (b.length > 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return { ext: 'png', mime: 'image/png' };
  const tag = (from) => String.fromCharCode(...b.slice(from, from + 4));
  if (b.length > 12 && tag(0) === 'RIFF' && tag(8) === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  return null;
}

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, ...safe } = user;
  return safe;
}

function generateUniquePaddle(users) {
  const used = new Set(users.map((u) => u.paddle));
  for (let i = 0; i < 100; i++) {
    const tag = `#${100 + Math.floor(Math.random() * 899)}`;
    if (!used.has(tag)) return tag;
  }
  return `#${1000 + users.length}`;
}

// ---- Bidding & Fee Logic ----
function getMinIncrement(price) {
  if (price < 500) return 25;
  if (price < 2000) return 50;
  if (price < 5000) return 100;
  if (price < 15000) return 250;
  if (price < 50000) return 500;
  return 1000;
}

function getNextMinimumBid(lot) {
  if (!lot.bids || lot.bids.length === 0) return lot.startingPrice;
  return lot.currentBid + getMinIncrement(lot.currentBid);
}

function getLeadingBid(lot) {
  if (!lot.bids || lot.bids.length === 0) return null;
  return lot.bids[lot.bids.length - 1];
}

function sanitizeLotForClient(lot, collectorId = '') {
  const leading = getLeadingBid(lot);
  const reserveMet =
    lot.reservePrice == null ||
    (lot.bids.length > 0 && lot.currentBid >= lot.reservePrice);
  const myProxy = collectorId && lot.proxyBids ? lot.proxyBids[collectorId] : null;
  const { proxyBids, ...rest } = lot;

  return {
    ...rest,
    images: Array.isArray(lot.images) && lot.images.length > 0 ? lot.images : [lot.imageUrl],
    bidCount: lot.bids.length,
    minIncrement: getMinIncrement(lot.bids.length > 0 ? lot.currentBid : lot.startingPrice),
    nextMinimumBid: getNextMinimumBid(lot),
    reserveMet,
    leadingBidderId: leading ? leading.bidderId : null,
    leadingBidderName: leading ? leading.bidderName : null,
    leadingPaddle: leading ? leading.paddle : null,
    watcherCount: Array.isArray(lot.watchers) ? lot.watchers.length : 0,
    isWatching: Boolean(collectorId && Array.isArray(lot.watchers) && lot.watchers.includes(collectorId)),
    myMaxBid: myProxy ? myProxy.maxAmount : null,
    hasActiveProxy: Boolean(proxyBids && Object.keys(proxyBids).length > 0),
    paymentStatus: lot.paymentStatus || (lot.status === 'sold' ? 'pending_payment' : 'unpaid'),
    paymentProvider: lot.paymentProvider || null,
    paymentReference: lot.paymentReference || null,
    paidAt: lot.paidAt || null,
  };
}

function validateAndNormalizeShippingAddress(input) {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Complete your shipping address to proceed to Paystack checkout.' };
  }
  const fullName = String(input.fullName || '').trim().slice(0, 80);
  const phone = String(input.phone || '').trim().slice(0, 32);
  const line1 = String(input.line1 || '').trim().slice(0, 140);
  const line2 = String(input.line2 || '').trim().slice(0, 100);
  const city = String(input.city || '').trim().slice(0, 60);
  const state = String(input.state || '').trim().slice(0, 60);
  const postalCode = String(input.postalCode || '').trim().slice(0, 24);
  const country = String(input.country || '').trim().slice(0, 60);
  const deliveryNotes = String(input.deliveryNotes || '').trim().slice(0, 220);

  if (fullName.length < 2) return { ok: false, error: 'Enter the recipient full name.' };
  const digitsOnly = phone.replace(/\D/g, '');
  if (digitsOnly.length < 7) {
    return { ok: false, error: 'Enter a valid phone / WhatsApp number (at least 7 digits) for courier delivery.' };
  }
  if (line1.length < 4) return { ok: false, error: 'Enter a complete street address.' };
  if (city.length < 2) return { ok: false, error: 'Enter your delivery city.' };
  if (state.length < 2) return { ok: false, error: 'Enter your state, county, or region.' };
  if (country.length < 2) return { ok: false, error: 'Enter your delivery country.' };

  return {
    ok: true,
    address: { fullName, phone, line1, line2, city, state, postalCode, country, deliveryNotes },
  };
}

async function verifyPaystackSignature(rawBody, signatureHeader, secretKey) {
  if (!secretKey) return { configured: false, valid: false };
  if (!signatureHeader || typeof rawBody !== 'string') return { configured: true, valid: false };
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secretKey),
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody));
  const expected = Array.from(new Uint8Array(mac))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const provided = String(signatureHeader).trim().toLowerCase();
  if (provided.length !== expected.length) return { configured: true, valid: false };
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  }
  return { configured: true, valid: diff === 0 };
}

async function verifySvixSignature(rawBody, headers, webhookSecret) {
  if (!webhookSecret) return { configured: false, valid: false };
  const svixId = headers.get('svix-id') || '';
  const svixTs = headers.get('svix-timestamp') || '';
  const svixSig = headers.get('svix-signature') || '';
  if (!svixId || !svixTs || !svixSig) return { configured: true, valid: false };
  const tsNum = Number(svixTs);
  if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) {
    return { configured: true, valid: false };
  }
  const secretRaw = webhookSecret.startsWith('whsec_') ? webhookSecret.slice(6) : webhookSecret;
  const keyBin = atob(secretRaw);
  const keyBytes = new Uint8Array(keyBin.length);
  for (let i = 0; i < keyBin.length; i++) keyBytes[i] = keyBin.charCodeAt(i);
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signedPayload = `${svixId}.${svixTs}.${rawBody}`;
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signedPayload));
  let bin = '';
  for (const b of new Uint8Array(mac)) bin += String.fromCharCode(b);
  const expectedB64 = btoa(bin);
  const candidates = svixSig
    .split(/\s+/)
    .map((part) => (part.includes(',') ? part.split(',')[1] : part))
    .filter(Boolean);
  for (const cand of candidates) {
    if (timingSafeEqualStr(cand, expectedB64)) return { configured: true, valid: true };
  }
  return { configured: true, valid: false };
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripHtmlToText(html) {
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

function formatNairaDual(usdAmount, ngnRate = 1600) {
  const usd = Math.round(Number(usdAmount || 0));
  const ngn = Math.round(usd * Number(ngnRate || 1600));
  return `₦${ngn.toLocaleString()} ($${usd.toLocaleString()})`;
}

function calculateOrderTotals(hammerPriceUsd, ngnRate = 1600, commissionRate = COMMISSION_RATE) {
  const finalPrice = Math.round(Number(hammerPriceUsd));
  const commissionUsd = Math.round(finalPrice * commissionRate);
  const sellerPayoutUsd = finalPrice - commissionUsd;

  let actualShippingUsd = 35;
  let handlingFeeUsd = 8;
  if (finalPrice <= 120) {
    actualShippingUsd = 12;
    handlingFeeUsd = 3;
  } else if (finalPrice <= 450) {
    actualShippingUsd = 18;
    handlingFeeUsd = 4;
  }

  const buyerShippingUsd = actualShippingUsd + handlingFeeUsd;
  const totalUsd = finalPrice + buyerShippingUsd;
  const platformRevenueUsd = commissionUsd + handlingFeeUsd;
  const totalNgn = Math.round(totalUsd * ngnRate);

  return {
    subtotalUsd: finalPrice,
    commissionUsd,
    sellerPayoutUsd,
    actualShippingUsd,
    handlingFeeUsd,
    shippingUsd: buyerShippingUsd,
    platformRevenueUsd,
    totalUsd,
    totalNgn,
    ngnRate,
  };
}

function executeBid(lot, { bidderId, bidderName, paddle, amount, mode = 'manual' }) {
  const now = Date.now();
  if (lot.status !== 'live') return { ok: false, error: 'This auction lot is no longer open for bidding.' };
  if (lot.consignorId && lot.consignorId === bidderId) {
    return { ok: false, error: 'Sellers cannot bid on their own listed piece.' };
  }
  if (now >= lot.endTime) return { ok: false, error: 'Bidding time for this lot has expired.' };

  const numericAmount = Math.round(Number(amount));
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return { ok: false, error: 'Please enter a valid bid amount.' };
  }

  if (!lot.proxyBids) lot.proxyBids = {};
  const leading = getLeadingBid(lot);
  const nextMin = getNextMinimumBid(lot);

  if (leading && leading.bidderId === bidderId && mode === 'proxy') {
    const existingMax = lot.proxyBids[bidderId]?.maxAmount ?? lot.currentBid;
    if (numericAmount <= existingMax) {
      return {
        ok: false,
        error: `Your current maximum auto-bid is already $${existingMax.toLocaleString()}. Enter a higher ceiling to increase it.`,
      };
    }
    lot.proxyBids[bidderId] = { maxAmount: numericAmount, bidderName, paddle, placedAt: now };
    return {
      ok: true,
      proxyOnlyUpdate: true,
      extended: false,
      newBids: [],
      outbidUserIds: [],
      statusMessage: `Maximum auto-bid raised to $${numericAmount.toLocaleString()}. You remain the leading bidder at $${lot.currentBid.toLocaleString()}.`,
    };
  }

  if (numericAmount < nextMin) {
    return {
      ok: false,
      error: `Minimum valid bid is $${nextMin.toLocaleString()} (increment $${getMinIncrement(lot.currentBid).toLocaleString()}).`,
    };
  }

  const newBids = [];
  const outbidSet = new Set();

  if (mode === 'proxy') {
    lot.proxyBids[bidderId] = { maxAmount: numericAmount, bidderName, paddle, placedAt: now };
  }

  if (!leading) {
    const openingBidAmount = mode === 'proxy' ? lot.startingPrice : numericAmount;
    const bidEntry = {
      id: `bid-${crypto.randomUUID().slice(0, 8)}`,
      bidderId,
      bidderName,
      paddle,
      amount: openingBidAmount,
      type: mode === 'proxy' ? 'auto' : 'manual',
      timestamp: now,
    };
    lot.bids.push(bidEntry);
    lot.currentBid = openingBidAmount;
    newBids.push(bidEntry);
  } else {
    const prevLeaderId = leading.bidderId;
    const prevLeaderProxy = lot.proxyBids[prevLeaderId];
    const prevLeaderMax = prevLeaderProxy ? prevLeaderProxy.maxAmount : lot.currentBid;

    if (prevLeaderId === bidderId) {
      const bidEntry = {
        id: `bid-${crypto.randomUUID().slice(0, 8)}`,
        bidderId,
        bidderName,
        paddle,
        amount: numericAmount,
        type: 'manual',
        timestamp: now,
      };
      lot.bids.push(bidEntry);
      lot.currentBid = numericAmount;
      newBids.push(bidEntry);
    } else if (prevLeaderMax >= numericAmount) {
      const challengerBid = {
        id: `bid-${crypto.randomUUID().slice(0, 8)}`,
        bidderId,
        bidderName,
        paddle,
        amount: numericAmount,
        type: mode === 'proxy' ? 'auto' : 'manual',
        timestamp: now,
      };
      lot.bids.push(challengerBid);
      lot.currentBid = numericAmount;
      newBids.push(challengerBid);

      const counterAmount = Math.min(prevLeaderMax, numericAmount + getMinIncrement(numericAmount));
      const finalCounter = counterAmount > numericAmount ? counterAmount : prevLeaderMax;
      const defenseBid = {
        id: `bid-${crypto.randomUUID().slice(0, 8)}`,
        bidderId: prevLeaderId,
        bidderName: prevLeaderProxy.bidderName,
        paddle: prevLeaderProxy.paddle,
        amount: finalCounter,
        type: 'auto',
        timestamp: now + 1,
      };
      lot.bids.push(defenseBid);
      lot.currentBid = finalCounter;
      newBids.push(defenseBid);
      outbidSet.add(bidderId);
    } else {
      let winningPrice;
      if (mode === 'proxy') {
        if (prevLeaderMax > lot.currentBid) {
          const rivalFinalBid = {
            id: `bid-${crypto.randomUUID().slice(0, 8)}`,
            bidderId: prevLeaderId,
            bidderName: prevLeaderProxy.bidderName,
            paddle: prevLeaderProxy.paddle,
            amount: prevLeaderMax,
            type: 'auto',
            timestamp: now,
          };
          lot.bids.push(rivalFinalBid);
          lot.currentBid = prevLeaderMax;
          newBids.push(rivalFinalBid);
          winningPrice = Math.min(numericAmount, prevLeaderMax + getMinIncrement(prevLeaderMax));
        } else {
          winningPrice = nextMin;
        }
      } else {
        winningPrice = numericAmount;
      }

      const winBid = {
        id: `bid-${crypto.randomUUID().slice(0, 8)}`,
        bidderId,
        bidderName,
        paddle,
        amount: winningPrice,
        type: mode === 'proxy' ? 'auto' : 'manual',
        timestamp: now + 1,
      };
      lot.bids.push(winBid);
      lot.currentBid = winningPrice;
      newBids.push(winBid);
      outbidSet.add(prevLeaderId);
    }
  }

  let extended = false;
  const remaining = lot.endTime - now;
  const SOFT_CLOSE_WINDOW = 2 * 60 * 1000;
  if (remaining > 0 && remaining <= SOFT_CLOSE_WINDOW) {
    lot.endTime = now + SOFT_CLOSE_WINDOW;
    lot.extensionsCount = (lot.extensionsCount || 0) + 1;
    extended = true;
  }

  const finalLeader = getLeadingBid(lot);
  const callerWonLead = finalLeader && finalLeader.bidderId === bidderId;
  const statusMessage = callerWonLead
    ? mode === 'proxy'
      ? `You lead at $${lot.currentBid.toLocaleString()} (auto-bid active up to $${numericAmount.toLocaleString()}).`
      : `Bid confirmed! You are now the highest bidder at $${lot.currentBid.toLocaleString()}.`
    : `Instantly outbid by an existing maximum auto-bid! Current high bid is now $${lot.currentBid.toLocaleString()}.`;

  return {
    ok: true,
    proxyOnlyUpdate: false,
    extended,
    newBids,
    outbidUserIds: Array.from(outbidSet),
    callerWonLead,
    statusMessage,
  };
}

function createSeedCatalogue() {
  const now = Date.now();
  const min = 60 * 1000;
  const hr = 60 * min;

  const lots = [
    {
      id: 'lot-001',
      lotNumber: 'DROP 001',
      title: '"CHAOS SMILE" Hand-Bombed Leather Moto Jacket',
      creator: 'Kolawole "RAW" Adeyemi',
      origin: 'East London / Lagos',
      year: '2026',
      category: 'Customs & Garms',
      edition: '1 OF 1 — HAND PAINTED ARCHIVE',
      imageUrl: '/lots/street-jacket.svg',
      images: ['/lots/street-jacket.svg', '/lots/airbrush-hoodie.svg'],
      featured: true,
      description:
        'Heavyweight vintage black cowhide moto jacket hand-bombed from scratch with Angelus leather acrylics, raw aerosol drips, and chunky neo-expressionist cartoon-pop brushwork across the chest & sleeves. Sealed in matte weatherproof finisher so you can actually rock it outside.',
      materials: 'Full-Grain Cowhide Leather, Angelus Leather Paint, Aerosol Drips, Chrome Zippers',
      dimensions: 'Boxy Cropped Fit — Size L (Chest 122 cm · Length 64 cm)',
      condition: 'DS / Custom 1-of-1 — Signed inside lining in silver paint pen',
      certificateId: 'OCT-2026-GARM-001',
      provenance: [
        { year: '2026', event: 'Hand-painted live during Shoreditch Warehouse Pop-Up Night' },
        { year: '2026', event: 'Signed & numbered "1/1 NO COPIES" inside interior pocket' },
        { year: '2026', event: 'Verified & dropped exclusively on Oction 1-of-1 Floor' },
      ],
      shippingNote: 'Seller ships to Oction Hub → condition check & archive boxing → tracked global delivery to buyer.',
      startingPrice: 950,
      currentBid: 1850,
      reservePrice: 1600,
      startTime: now - 18 * hr,
      endTime: now + 72 * hr,
      extensionsCount: 0,
      status: 'live',
      consignorId: 'studio-raw',
      consignorName: 'Kolawole RAW Studio',
      watchers: ['rival-ldn', 'rival-lagos', 'collector-you'],
      reactions: { fire: 42, grail: 29, cop: 18, crown: 14 },
      comments: [
        {
          id: 'c-101',
          senderId: 'rival-lagos',
          senderName: 'Lagos Alté Club',
          paddle: '#209',
          text: 'saw this get painted live in Shoreditch — leather weight is insane 🔥',
          timestamp: now - 38 * min,
        },
        {
          id: 'c-102',
          senderId: 'rival-ldn',
          senderName: 'Shoreditch Kidz',
          paddle: '#114',
          text: 'nobody touch my lead on this jacket pls 😭',
          timestamp: now - 19 * min,
        },
      ],
      proxyBids: {
        'rival-ldn': { maxAmount: 2050, bidderName: 'Shoreditch Kidz', paddle: '#114', placedAt: now - 25 * min },
      },
      bids: [
        { id: 'b-101', bidderId: 'rival-lagos', bidderName: 'Lagos Alté Club', paddle: '#209', amount: 1050, type: 'manual', timestamp: now - 9 * hr },
        { id: 'b-102', bidderId: 'rival-ny', bidderName: 'LES Underground', paddle: '#318', amount: 1400, type: 'manual', timestamp: now - 4 * hr },
        { id: 'b-103', bidderId: 'rival-paris', bidderName: 'Marais Skate Fam', paddle: '#512', amount: 1650, type: 'manual', timestamp: now - 1 * hr },
        { id: 'b-104', bidderId: 'rival-ldn', bidderName: 'Shoreditch Kidz', paddle: '#114', amount: 1850, type: 'manual', timestamp: now - 25 * min },
      ],
    },
    {
      id: 'lot-002',
      lotNumber: 'DROP 002',
      title: '"LAGOS TO LDN" Giant Raw Aerosol Canvas',
      creator: 'Tobi "SPRAY" Ogunleye',
      origin: 'Victoria Island / Hackney',
      year: '2026',
      category: 'Street Art',
      edition: '1 OF 1 — ORIGINAL CANVAS',
      imageUrl: '/lots/slawn-canvas.svg',
      images: ['/lots/slawn-canvas.svg', '/lots/skate-decks.svg'],
      featured: false,
      description:
        'Unapologetically loud neo-expressionist canvas exploding with layered spray paint, fat oil-stick scribbles, oversized grins, and taxi-yellow crowns. Painted in a single overnight warehouse session with raw dripping edges left untouched.',
      materials: 'Montana 94 Spray Paint, Oil Stick, Heavy Acrylic on 18oz Raw Duck Canvas',
      dimensions: '150 × 120 cm (Gallery Stretched Heavy Bars)',
      condition: 'Fresh off studio wall — Signed & tagged verso',
      certificateId: 'OCT-2026-ART-002',
      provenance: [
        { year: '2026', event: 'Painted overnight at Hackney Wick Concrete Studio' },
        { year: '2026', event: 'Previewed at "NO RULES" Youth Group Show, East London' },
        { year: '2026', event: 'Direct from the artist with embossed 1/1 authenticity card' },
      ],
      shippingNote: 'Seller ships to Oction Hub → crated inspection → tracked global courier to buyer.',
      startingPrice: 2200,
      currentBid: 4400,
      reservePrice: 4000,
      startTime: now - 26 * hr,
      endTime: now + 48 * hr,
      extensionsCount: 1,
      status: 'live',
      consignorId: 'tobi-spray',
      consignorName: 'Tobi SPRAY Studio',
      watchers: ['rival-ny', 'rival-tokyo', 'collector-you'],
      reactions: { fire: 64, grail: 51, cop: 22, crown: 33 },
      comments: [
        {
          id: 'c-201',
          senderId: 'rival-ny',
          senderName: 'LES Underground',
          paddle: '#318',
          text: 'snipe shield about to go crazy on this canvas ⚡',
          timestamp: now - 7 * min,
        },
      ],
      proxyBids: {
        'rival-ny': { maxAmount: 4700, bidderName: 'LES Underground', paddle: '#318', placedAt: now - 9 * min },
      },
      bids: [
        { id: 'b-201', bidderId: 'rival-tokyo', bidderName: 'Harajuku Plug', paddle: '#087', amount: 2500, type: 'manual', timestamp: now - 16 * hr },
        { id: 'b-202', bidderId: 'rival-lagos', bidderName: 'Lagos Alté Club', paddle: '#209', amount: 3400, type: 'manual', timestamp: now - 5 * hr },
        { id: 'b-203', bidderId: 'rival-ber', bidderName: 'Kreuzberg Raw', paddle: '#640', amount: 4100, type: 'manual', timestamp: now - 38 * min },
        { id: 'b-204', bidderId: 'rival-ny', bidderName: 'LES Underground', paddle: '#318', amount: 4400, type: 'manual', timestamp: now - 9 * min },
      ],
    },
    {
      id: 'lot-003',
      lotNumber: 'DROP 003',
      title: '"MAD FACE" Melting Hand-Tufted Wool Rug',
      creator: 'DripFloor Collective',
      origin: 'Peckham, London',
      year: '2026',
      category: 'Objects & Rugs',
      edition: '1 OF 1 — HAND TUFTED PIECE',
      imageUrl: '/lots/tufted-rug.svg',
      images: ['/lots/tufted-rug.svg'],
      featured: false,
      description:
        'Sculptural high-pile New Zealand wool area rug shaped like a melting cartoon-pop grin with hand-carved 3D beveling between every black ink line, caution-yellow melt, and bubblegum smile.',
      materials: '100% Hand-Tufted Heavy Wool, Natural Latex Non-Slip Backing, Cotton Twill',
      dimensions: '180 × 145 cm · 2.4 cm Plush Sculpted Pile',
      condition: 'Brand New — Hand-carved & vacuum sealed with numbered cloth label',
      certificateId: 'OCT-2026-RUG-003',
      provenance: [
        { year: '2026', event: 'Tufted & hand-sheared over 60 hours in Peckham workshop' },
        { year: '2026', event: 'Numbered 1/1 woven patch stitched to backing' },
      ],
      shippingNote: 'Ships rolled via Oction Logistics Hub in waterproof archive tube.',
      startingPrice: 600,
      currentBid: 1150,
      reservePrice: 1200,
      startTime: now - 14 * hr,
      endTime: now + 96 * hr,
      extensionsCount: 0,
      status: 'live',
      consignorId: 'dripfloor',
      consignorName: 'DripFloor Collective',
      watchers: ['rival-ldn', 'rival-paris'],
      reactions: { fire: 28, grail: 17, cop: 15, crown: 9 },
      comments: [
        {
          id: 'c-301',
          senderId: 'rival-paris',
          senderName: 'Marais Skate Fam',
          paddle: '#512',
          text: 'need this in the studio immediately',
          timestamp: now - 44 * min,
        },
      ],
      proxyBids: {},
      bids: [
        { id: 'b-301', bidderId: 'rival-paris', bidderName: 'Marais Skate Fam', paddle: '#512', amount: 750, type: 'manual', timestamp: now - 10 * hr },
        { id: 'b-302', bidderId: 'rival-ldn', bidderName: 'Shoreditch Kidz', paddle: '#114', amount: 1150, type: 'manual', timestamp: now - 52 * min },
      ],
    },
    {
      id: 'lot-004',
      lotNumber: 'DROP 004',
      title: 'Bleached & Spray-Bombed Double-Knee Denim',
      creator: 'Zara "STITCH" Mensah',
      origin: 'Accra / London',
      year: '2026',
      category: 'Customs & Garms',
      edition: '1 OF 1 — REWORKED GARMENT',
      imageUrl: '/lots/custom-denim.svg',
      images: ['/lots/custom-denim.svg'],
      featured: false,
      description:
        'Baggy 16oz indigo double-knee carpenter jeans acid-bleached by hand, reinforced with contrast zig-zag stitching, and bombed with raw neon paint drips, yellow canvas patches, and cartoon eye graphics.',
      materials: '16oz Raw Japanese Selvedge Denim, Fabric Acrylics, Heavy Canvas Patches',
      dimensions: 'Waist 32–34" (Relaxed Baggy Cut) · Inseam 32" · Leg Opening 24 cm',
      condition: 'Unworn Custom — Cold wash safe, permanently heat-set inks',
      certificateId: 'OCT-2026-DNM-004',
      provenance: [
        { year: '2026', event: 'Cut, bleached & hand-painted in Brixton atelier' },
        { year: '2026', event: 'Featured in underground lookbook zine Issue #04' },
      ],
      shippingNote: 'Platform-controlled inspection & tracked delivery from Oction Hub.',
      startingPrice: 400,
      currentBid: 750,
      reservePrice: 650,
      startTime: now - 20 * hr,
      endTime: now + 54 * hr,
      extensionsCount: 0,
      status: 'live',
      consignorId: 'collector-alt',
      consignorName: '@zara.lagos',
      watchers: ['rival-tokyo', 'collector-you'],
      reactions: { fire: 31, grail: 19, cop: 12, crown: 8 },
      comments: [],
      proxyBids: {},
      bids: [
        { id: 'b-401', bidderId: 'rival-ber', bidderName: 'Kreuzberg Raw', paddle: '#640', amount: 550, type: 'manual', timestamp: now - 8 * hr },
        { id: 'b-402', bidderId: 'rival-tokyo', bidderName: 'Harajuku Plug', paddle: '#087', amount: 750, type: 'manual', timestamp: now - 1 * hr },
      ],
    },
    {
      id: 'lot-005',
      lotNumber: 'DROP 005',
      title: '"BIG HEAD" Hand-Cast Gloss Resin Figure (45cm)',
      creator: 'Mide "CLAY" Balogun',
      origin: 'Lagos',
      year: '2026',
      category: 'Sculpture & Toys',
      edition: '1 OF 1 — ARTIST PROOF ZERO',
      imageUrl: '/lots/resin-toy.svg',
      images: ['/lots/resin-toy.svg'],
      featured: false,
      description:
        'Chunky 45cm tall sculptural vinyl-style art toy hand-cast in solid polyurethane resin, automotive-sprayed in cobalt blue & acid lime, and hand-painted with glossy pink crown & manic wide eyes.',
      materials: 'Solid Cast Polyurethane Resin, Automotive Gloss Lacquer, Hand-Painted Enamel',
      dimensions: 'Height 45 cm × Width 28 cm × Depth 22 cm · Weight 6.4 kg',
      condition: 'Mint — Signed & stamped "AP 1/1" underneath foot',
      certificateId: 'OCT-2026-TOY-005',
      provenance: [
        { year: '2026', event: 'Hand-sculpted & cast in Yaba, Lagos studio' },
        { year: '2026', event: 'Original mold destroyed after this single cast' },
      ],
      shippingNote: 'Double-walled custom foam flight box inspected at Oction Hub.',
      startingPrice: 1200,
      currentBid: 2100,
      reservePrice: 1900,
      startTime: now - 11 * hr,
      endTime: now + 120 * hr,
      extensionsCount: 0,
      status: 'live',
      consignorId: 'mide-clay',
      consignorName: 'Mide CLAY',
      watchers: ['rival-ny', 'rival-lagos'],
      reactions: { fire: 37, grail: 26, cop: 11, crown: 16 },
      comments: [],
      proxyBids: {},
      bids: [
        { id: 'b-501', bidderId: 'rival-lagos', bidderName: 'Lagos Alté Club', paddle: '#209', amount: 1500, type: 'manual', timestamp: now - 6 * hr },
        { id: 'b-502', bidderId: 'rival-ny', bidderName: 'LES Underground', paddle: '#318', amount: 2100, type: 'manual', timestamp: now - 2 * hr },
      ],
    },
    {
      id: 'lot-006',
      lotNumber: 'DROP 006',
      title: '3-Deck Continuous Maple Skate Mural Triptych',
      creator: 'Southbank Paint Crew',
      origin: 'Southbank, London',
      year: '2026',
      category: 'Skate & Decks',
      edition: '1 OF 1 — 3-DECK WALL SET',
      imageUrl: '/lots/skate-decks.svg',
      images: ['/lots/skate-decks.svg'],
      featured: false,
      description:
        'Three 8.25" 7-ply Canadian hard-rock maple skate decks painted edge-to-edge as one continuous neo-expressionist face mural. Includes concealed floating wall mounts.',
      materials: '3× 7-Ply Canadian Maple Decks, Posca & Molotow Acrylics, UV Clear Coat',
      dimensions: 'Each 81 × 21 cm · Installed Triptych Width 74 cm',
      condition: 'Mint Unskated — Signed across all three tails',
      certificateId: 'OCT-2026-SK8-006',
      provenance: [
        { year: '2026', event: 'Painted live at Southbank Undercroft Charity Jam' },
        { year: '2026', event: 'Sealed with 3 layers of automotive UV gloss' },
      ],
      shippingNote: 'Includes 3 concealed alloy wall hangers shipped via Oction Hub.',
      startingPrice: 700,
      currentBid: 1250,
      reservePrice: 1100,
      startTime: now - 16 * hr,
      endTime: now + 36 * hr,
      extensionsCount: 0,
      status: 'live',
      consignorId: 'sb-crew',
      consignorName: 'Southbank Paint Crew',
      watchers: ['rival-paris', 'rival-ldn'],
      reactions: { fire: 25, grail: 14, cop: 10, crown: 7 },
      comments: [],
      proxyBids: {},
      bids: [
        { id: 'b-601', bidderId: 'rival-ldn', bidderName: 'Shoreditch Kidz', paddle: '#114', amount: 900, type: 'manual', timestamp: now - 7 * hr },
        { id: 'b-602', bidderId: 'rival-paris', bidderName: 'Marais Skate Fam', paddle: '#512', amount: 1250, type: 'manual', timestamp: now - 48 * min },
      ],
    },
    {
      id: 'lot-007',
      lotNumber: 'DROP 007',
      title: 'Hand-Painted "BOLT EYE" High-Top Leather Sneakers',
      creator: 'KicksBySeyi',
      origin: 'Manchester / Lagos',
      year: '2026',
      category: 'Footwear',
      edition: '1 OF 1 — CUSTOM PAIR (US 10)',
      imageUrl: '/lots/custom-sneakers.svg',
      images: ['/lots/custom-sneakers.svg'],
      featured: false,
      description:
        'Deadstock crisp leather high-tops stripped, deglazed, and hand-painted with bold comic-outline lightning bolts, cobalt heel blocks, ankle eyeball graphics, red sole drips, and chunky neon laces.',
      materials: 'Full-Grain Leather High-Tops, Heat-Set Angelus Paints, Thick Rope Laces',
      dimensions: 'US 10 / UK 9 / EU 44 (Deadstock Box Included)',
      condition: 'DS Unworn — Comes in custom hand-tagged shoebox',
      certificateId: 'OCT-2026-FTW-007',
      provenance: [
        { year: '2026', event: 'Hand-customized over 32 studio hours by KicksBySeyi' },
        { year: '2026', event: 'Waterproof scratch-resistant matte coat applied' },
      ],
      shippingNote: 'Double-boxed express shipping via Oction Hub with extra acid-lime lace set.',
      startingPrice: 450,
      currentBid: 800,
      reservePrice: 900,
      startTime: now - 10 * hr,
      endTime: now + 84 * hr,
      extensionsCount: 0,
      status: 'live',
      consignorId: 'kicks-seyi',
      consignorName: 'KicksBySeyi',
      watchers: ['rival-ber'],
      reactions: { fire: 19, grail: 12, cop: 9, crown: 6 },
      comments: [],
      proxyBids: {},
      bids: [
        { id: 'b-701', bidderId: 'rival-ber', bidderName: 'Kreuzberg Raw', paddle: '#640', amount: 800, type: 'manual', timestamp: now - 2 * hr },
      ],
    },
    {
      id: 'lot-008',
      lotNumber: 'DROP 008',
      title: '600GSM Airbrushed "NO RESTOCK" Heavy Hoodie',
      creator: 'Oction Lab × Chidi',
      origin: 'East London',
      year: '2026',
      category: 'Customs & Garms',
      edition: '1 OF 1 — SAMPLE ARCHIVE',
      imageUrl: '/lots/airbrush-hoodie.svg',
      images: ['/lots/airbrush-hoodie.svg'],
      featured: false,
      description:
        'Ultra-heavy 600gsm brushed loopback cotton hoodie cut with dropped boxy shoulders, raw hand-pulled puff screenprint on chest, and live red airbrush drips sprayed freehand down the kangaroo pocket.',
      materials: '600gsm Organic Loopback Cotton, Puff Plastisol Ink, Textile Airbrush',
      dimensions: 'Oversized Boxy Fit — Size XL (Chest 134 cm · Length 71 cm)',
      condition: 'Mint Sample 01/01 — Never going into production',
      certificateId: 'OCT-2026-HDY-008',
      provenance: [
        { year: '2026', event: 'Cut & sewn in East London sample room' },
        { year: '2026', event: 'Hand-airbrushed by Chidi as sole archive prototype' },
      ],
      shippingNote: 'Ships verified from Oction Hub in vacuum-sealed chrome archive pouch.',
      startingPrice: 300,
      currentBid: 575,
      reservePrice: 500,
      startTime: now - 15 * hr,
      endTime: now + 60 * hr,
      extensionsCount: 0,
      status: 'live',
      consignorId: 'collector-you',
      consignorName: '@okeke.raw',
      watchers: ['rival-lagos', 'rival-tokyo'],
      reactions: { fire: 22, grail: 15, cop: 13, crown: 5 },
      comments: [],
      proxyBids: {},
      bids: [
        { id: 'b-801', bidderId: 'rival-tokyo', bidderName: 'Harajuku Plug', paddle: '#087', amount: 425, type: 'manual', timestamp: now - 5 * hr },
        { id: 'b-802', bidderId: 'rival-lagos', bidderName: 'Lagos Alté Club', paddle: '#209', amount: 575, type: 'manual', timestamp: now - 35 * min },
      ],
    },
  ];

  const activity = [
    {
      id: 'act-1',
      type: 'bid',
      lotId: 'lot-002',
      lotNumber: 'DROP 002',
      lotTitle: '"LAGOS TO LDN" Giant Raw Aerosol Canvas',
      paddle: '#318',
      bidderName: 'LES Underground',
      amount: 4400,
      message: 'TAG #318 dropped $4,400 on DROP 002 · "LAGOS TO LDN" Canvas',
      timestamp: now - 9 * min,
    },
    {
      id: 'act-2',
      type: 'bid',
      lotId: 'lot-001',
      lotNumber: 'DROP 001',
      lotTitle: '"CHAOS SMILE" Hand-Bombed Leather Moto Jacket',
      paddle: '#114',
      bidderName: 'Shoreditch Kidz',
      amount: 1850,
      message: 'TAG #114 dropped $1,850 on DROP 001 · "CHAOS SMILE" Leather Jacket',
      timestamp: now - 25 * min,
    },
  ];

  return { nextLotSequence: 9, lots, activity };
}

function jsonResp(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  });
}

// ================================================================
// DURABLE OBJECT: OctionHub (SQLite Persistent State + Live SSE)
// ================================================================
export class OctionHub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sseWriters = new Set();
    this.stateCache = null;
    this.liveFloorEnabled = false;

    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS kv_state (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS uploads (
          id TEXT PRIMARY KEY,
          content_type TEXT NOT NULL,
          data BLOB NOT NULL,
          created_at INTEGER NOT NULL
        );
      `);
      await this.ensureInitialized();
    });
  }

  async ensureInitialized() {
    const row = this.ctx.storage.sql
      .exec("SELECT value FROM kv_state WHERE key = 'db'")
      .toArray()[0];
    if (row) {
      this.stateCache = JSON.parse(row.value);
      return;
    }

    const demoPass = await hashPassword('octiondemo');
    const now = Date.now();
    const secret = toHex(crypto.getRandomValues(new Uint8Array(32)));
    this.stateCache = {
      ...createSeedCatalogue(),
      sessionSecret: secret,
      orders: [],
      users: [
        {
          id: 'collector-you',
          email: 'okeke@oction.club',
          passwordHash: demoPass,
          name: '@okeke.raw',
          paddle: '#408',
          city: 'East London',
          role: 'admin',
          createdAt: now - 7 * 86400 * 1000,
        },
        {
          id: 'collector-alt',
          email: 'zara@oction.club',
          passwordHash: demoPass,
          name: '@zara.lagos',
          paddle: '#719',
          city: 'Lagos',
          role: 'creator',
          createdAt: now - 5 * 86400 * 1000,
        },
      ],
    };
    this.saveState();
    await this.scheduleNextAlarm();
  }

  getDb() {
    return this.stateCache;
  }

  saveState() {
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO kv_state (key, value) VALUES ('db', ?)",
      JSON.stringify(this.stateCache)
    );
  }

  getSecret() {
    return this.env?.JWT_SECRET || this.stateCache.sessionSecret;
  }

  getPaymentConfig() {
    const settings = this.stateCache?.settings;
    const ngnRate = Number(settings?.ngnRate || this.env?.NGN_EXCHANGE_RATE || 1600);
    const gbpRate = Number(settings?.gbpRate || 0.79);
    const eurRate = Number(settings?.eurRate || 0.92);
    const commissionRate = settings?.commissionPercent
      ? Number(settings.commissionPercent) / 100
      : COMMISSION_RATE;
    const hubAddress = settings?.hubAddress || PLATFORM_HUB_ADDRESS;
    const stripeEnabled = Boolean(
      this.env?.ENABLE_STRIPE === 'true' && this.env?.STRIPE_SECRET_KEY
    );
    const cryptoWallets = {
      evm: settings?.cryptoWallets?.evm || this.env?.CRYPTO_WALLET_EVM || '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
      trc20: settings?.cryptoWallets?.trc20 || this.env?.CRYPTO_WALLET_TRC20 || 'TX9q7vR5G8pH2kL4mN6sW8yZ3cF5jB9dE2',
      btc: settings?.cryptoWallets?.btc || this.env?.CRYPTO_WALLET_BTC || 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
    };
    return {
      stripeLive: stripeEnabled,
      stripeEnabled,
      paystackLive: Boolean(this.env?.PAYSTACK_SECRET_KEY),
      paystackCurrency: String(this.env?.PAYSTACK_CURRENCY || 'NGN').toUpperCase(),
      ngnRate,
      gbpRate,
      eurRate,
      ethUsd: 3200,
      btcUsd: 95000,
      commissionRate,
      hubAddress,
      cryptoWallets,
    };
  }

  pushActivity(entry) {
    this.stateCache.activity.unshift(entry);
    if (this.stateCache.activity.length > 60) this.stateCache.activity.length = 60;
  }

  broadcast(eventName, payload) {
    // Order records hold private details and this stream is public, so send only the id.
    if (eventName === 'order_updated') {
      eventName = 'orders_changed';
      payload = { orderId: payload.order.id };
    }
    const chunk = new TextEncoder().encode(
      `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`
    );
    for (const writer of this.sseWriters) {
      writer.write(chunk).catch(() => {
        this.sseWriters.delete(writer);
      });
    }
  }

  async sendOctionEmail({
    to,
    subject,
    type,
    headline,
    lines = [],
    ctaLabel,
    ctaUrl,
    idempotencyKey,
    replyTo,
    unsubscribeUrl,
    rawHtmlLines = false,
  }) {
    if (!to || !String(to).includes('@')) return { status: 'skipped' };
    const db = this.getDb();
    const apiKey = this.env?.RESEND_API_KEY;
    const from = this.env?.EMAIL_FROM || 'OCTION™ <onboarding@resend.dev>';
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
      this.saveState();
      return entry;
    }

    const htmlLines = lines
      .map((l) => {
        const body = rawHtmlLines ? String(l) : escapeHtml(String(l)).replace(/\n/g, '<br/>');
        return `<p style="margin:0 0 12px;color:#d4d4d8;font-size:14px;line-height:1.6;">${body}</p>`;
      })
      .join('');
    const ctaHtml = ctaUrl
      ? `<p style="margin:22px 0 0;"><a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background:#f4f4f5;color:#0c0c0e;text-decoration:none;font-weight:700;font-size:13px;padding:11px 20px;border-radius:6px;letter-spacing:0.04em;text-transform:uppercase;">${escapeHtml(ctaLabel || 'Open OCTION™')}</a></p>`
      : '';
    const unsubHtml = unsubscribeUrl
      ? `<p style="margin:10px 0 0;color:#71717a;font-size:11px;">You received this drop alert because you opted in on OCTION™. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#a1a1aa;text-decoration:underline;">Unsubscribe in 1 click</a>.</p>`
      : '';
    const html = `<div style="background:#0c0c0e;padding:28px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#f4f4f5;"><div style="max-width:520px;margin:0 auto;background:#141417;border:1px solid #27272a;border-radius:8px;padding:26px;"><div style="font-size:11px;letter-spacing:0.14em;color:#a1a1aa;text-transform:uppercase;margin-bottom:10px;">OCTION™ · 1-OF-1 AUCTION HOUSE</div><h1 style="margin:0 0 14px;font-size:20px;line-height:1.25;color:#f4f4f5;">${escapeHtml(headline || subject)}</h1>${htmlLines}${ctaHtml}<hr style="border:none;border-top:1px solid #27272a;margin:24px 0 14px;" /><p style="margin:0;color:#71717a;font-size:11px;">Platform-Controlled Hub Delivery · 10% Commission · Verified 1-of-1 Provenance</p>${unsubHtml}</div></div>`;

    const payload = {
      from,
      to: [entry.to],
      subject: entry.subject,
      html,
    };
    if (replyTo) payload.reply_to = replyTo;
    if (unsubscribeUrl) {
      payload.headers = {
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      };
    }

    const reqHeaders = {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    };
    if (entry.idempotencyKey) {
      reqHeaders['Idempotency-Key'] = entry.idempotencyKey;
    }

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
          this.saveState();
          return entry;
        }
        lastError = data?.message || `HTTP ${res.status}`;
        // Retry only on 429 or 5xx, respecting Retry-After; never retry other 4xx
        if (res.status === 429 || res.status >= 500) {
          if (attempt < 2) {
            const retryAfterSec = Number(res.headers.get('retry-after') || 0);
            const waitMs = retryAfterSec > 0
              ? Math.min(retryAfterSec * 1000, 4000)
              : 400 * Math.pow(2, attempt);
            await new Promise((r) => setTimeout(r, waitMs));
            continue;
          }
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
    this.saveState();
    return entry;
  }

  notifyOutbidUsers(lot, lastBid, outbidUserIds = []) {
    if (!Array.isArray(outbidUserIds) || outbidUserIds.length === 0) return;
    const db = this.getDb();
    const cfg = this.getPaymentConfig();
    const appOrigin = this.env?.APP_URL || 'https://oction-club.pages.dev';
    for (const uid of outbidUserIds) {
      const targetUser = db.users.find((u) => u.id === uid);
      if (!targetUser?.email || targetUser.email.endsWith('@oction.club')) continue;
      this.ctx.waitUntil(
        this.sendOctionEmail({
          to: targetUser.email,
          subject: `You were outbid on ${lot.lotNumber} · ${lot.title}`,
          type: 'outbid_alert',
          headline: `Outbid on ${lot.lotNumber}`,
          lines: [
            `Hi ${targetUser.name}, another collector just placed a higher bid of ${formatNairaDual(lot.currentBid, cfg.ngnRate)} on "${lot.title}".`,
            `Jump back into the live room before the clock runs out — 2-minute Snipe Shield is active.`,
          ],
          ctaLabel: 'Reclaim Your Lead',
          ctaUrl: `${appOrigin}/drop/${encodeURIComponent(lot.id)}`,
          idempotencyKey: `outbid-${lot.id}-${lastBid?.id || Date.now()}-${targetUser.id}`,
        })
      );
    }
  }

  notifyAuctionWon(lot, order) {
    if (!order) return;
    const db = this.getDb();
    const buyer = db.users.find((u) => u.id === order.buyerId);
    if (!buyer?.email) return;
    const cfg = this.getPaymentConfig();
    const winHours = Number(db.settings?.paymentWindowHours || 24);
    const appOrigin = this.env?.APP_URL || 'https://oction-club.pages.dev';
    this.ctx.waitUntil(
      this.sendOctionEmail({
        to: buyer.email,
        subject: `You Won ${order.lotNumber} — Complete Checkout within ${winHours}h`,
        type: 'auction_won',
        headline: `Hammer Down — ${order.lotNumber} Is Yours`,
        lines: [
          `Congrats ${buyer.name}! You won "${order.lotTitle}" at ${formatNairaDual(order.subtotalUsd, cfg.ngnRate)}.`,
          `Total with Hub verification & tracked courier delivery: ${formatNairaDual(order.totalUsd, cfg.ngnRate)}.`,
          `Complete checkout via Paystack (₦ NGN / FX) or Crypto within ${winHours} hours to lock your 1-of-1 piece.`,
        ],
        ctaLabel: 'Complete Checkout Now',
        ctaUrl: `${appOrigin}/drop/${encodeURIComponent(lot.id)}`,
        idempotencyKey: `won-${order.id}`,
      })
    );
  }

  finalizeOrderPayment(order, lot, { reference, channel, mode = 'live', verifiedVia = 'callback' }) {
    if (order.status === 'paid') return { alreadyPaid: true, order, lot };
    const db = this.getDb();
    const now = Date.now();
    order.status = 'paid';
    order.deliveryStage = 'paid';
    order.provider = 'paystack';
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
      text: `Payment verified (PAYSTACK via ${verifiedVia}). Seller (${order.sellerName}) notified to ship to Oction Hub: ${order.hubAddress}.`,
      timestamp: now,
    });

    if (lot) {
      lot.paymentStatus = 'paid';
      lot.paymentProvider = 'paystack';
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
      message: `VERIFIED PAID (PAYSTACK) · ${order.lotNumber} locked by ${buyer?.name || order.buyerName}`,
      timestamp: now,
    };
    this.pushActivity(activityEntry);
    this.saveState();
    if (lot) {
      this.broadcast('order_paid', {
        orderId: order.id,
        lot: sanitizeLotForClient(lot),
        buyerId: order.buyerId,
        activity: activityEntry,
      });
    }
    this.broadcast('order_updated', { order });
    const appOrigin = this.env?.APP_URL || 'https://oction-club.pages.dev';
    const cfg = this.getPaymentConfig();
    if (buyer?.email) {
      this.ctx.waitUntil(
        this.sendOctionEmail({
          to: buyer.email,
          subject: `Payment Verified · ${order.lotNumber} (${order.lotTitle})`,
          type: 'order_paid_buyer',
          headline: `You Copped ${order.lotNumber}`,
          lines: [
            `Your payment of ${formatNairaDual(order.totalUsd, cfg.ngnRate)} (Ref: ${order.reference}) is confirmed.`,
            `Seller (${order.sellerName}) has been instructed to ship to the Oction Verification Hub for inspection before tracked dispatch to your address.`,
          ],
          ctaLabel: 'Track Hub Delivery',
          ctaUrl: `${appOrigin}/`,
          idempotencyKey: `paid-buyer-${order.id}`,
        })
      );
    }
    const seller = db.users.find((u) => u.id === order.sellerId);
    if (seller?.email) {
      this.ctx.waitUntil(
        this.sendOctionEmail({
          to: seller.email,
          subject: `Piece Sold & Paid — Ship ${order.lotNumber} to Oction Hub`,
          type: 'order_paid_seller',
          headline: `Ship ${order.lotNumber} to Oction Hub`,
          lines: [
            `Buyer ${order.buyerName} has paid for "${order.lotTitle}" (Hammer: ${formatNairaDual(order.subtotalUsd, cfg.ngnRate)}).`,
            `Your 90% net payout (${formatNairaDual(order.sellerPayoutUsd, cfg.ngnRate)} after 10% commission) releases automatically on verified buyer delivery.`,
            `Ship the piece to: ${order.hubAddress}`,
          ],
          ctaLabel: 'Enter Inbound Tracking #',
          ctaUrl: `${appOrigin}/`,
          idempotencyKey: `paid-seller-${order.id}`,
        })
      );
    }
    return { alreadyPaid: false, order, lot };
  }

  ensurePendingOrderForWonLot(lot, buyerId) {
    const db = this.getDb();
    const existing = db.orders.find(
      (o) => o.lotId === lot.id && o.buyerId === buyerId && o.status !== 'cancelled'
    );
    if (existing) return existing;

    const buyer = db.users.find((u) => u.id === buyerId);
    const seller = db.users.find((u) => u.id === lot.consignorId);
    const cfg = this.getPaymentConfig();
    const winHours = Number(db.settings?.paymentWindowHours || 24);
    const totals = calculateOrderTotals(lot.currentBid, cfg.ngnRate, cfg.commissionRate);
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
      hubAddress: cfg.hubAddress,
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

  settleExpiredLots() {
    const db = this.getDb();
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
          const wonOrder = this.ensurePendingOrderForWonLot(lot, winner.bidderId);
          this.notifyAuctionWon(lot, wonOrder);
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
        this.pushActivity(activityEntry);
        this.broadcast('lot_settled', {
          lot: sanitizeLotForClient(lot),
          winnerId: lot.status === 'sold' ? winner?.bidderId : null,
          activity: activityEntry,
        });
      }
    }

    if (changed) this.saveState();
  }

  simulateRivalBidOnLot(lot) {
    const currentLeaderId = lot.bids.length > 0 ? lot.bids[lot.bids.length - 1].bidderId : null;
    const eligible = RIVAL_COLLECTORS.filter((c) => c.id !== currentLeaderId);
    const rival = eligible[Math.floor(Math.random() * eligible.length)];
    const nextMin = getNextMinimumBid(lot);
    const inc = getMinIncrement(nextMin);
    const amount = nextMin + (Math.random() < 0.28 ? inc : 0);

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
    this.pushActivity(activityEntry);
    this.saveState();
    this.broadcast('bid', {
      lot: sanitizeLotForClient(lot),
      newBids: result.newBids,
      outbidUserIds: result.outbidUserIds,
      extended: result.extended,
      activity: activityEntry,
    });
    this.notifyOutbidUsers(lot, lastBid, result.outbidUserIds);
    return { rival, result, activityEntry };
  }

  async scheduleNextAlarm() {
    const db = this.getDb();
    const now = Date.now();
    let nextTime = null;

    for (const lot of db.lots) {
      if (lot.status === 'live' && lot.endTime > now) {
        if (nextTime === null || lot.endTime < nextTime) nextTime = lot.endTime;
      }
    }

    if (this.liveFloorEnabled) {
      const hypeTime = now + 18000;
      nextTime = nextTime === null ? hypeTime : Math.min(nextTime, hypeTime);
    }

    if (nextTime !== null) {
      await this.ctx.storage.setAlarm(Math.max(now + 1000, nextTime));
    }
  }

  async alarm() {
    this.settleExpiredLots();
    if (this.liveFloorEnabled) {
      const db = this.getDb();
      const liveLots = db.lots.filter((l) => l.status === 'live' && l.endTime > Date.now() + 5000);
      if (liveLots.length > 0) {
        const target = liveLots[Math.floor(Math.random() * liveLots.length)];
        this.simulateRivalBidOnLot(target);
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
          this.saveState();
          this.broadcast('chat', { lotId: target.id, comment });
        }
      }
    }
    await this.scheduleNextAlarm();
  }

  async getUserFromRequest(request) {
    const auth = request.headers.get('authorization') || '';
    let token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : null;
    if (!token) {
      const cookies = parseCookies(request.headers.get('cookie') || '');
      token = cookies[COOKIE_NAME] || null;
    }
    if (!token) return null;
    const claims = await verifySessionToken(token, this.getSecret());
    if (!claims?.sub) return null;
    const found = this.getDb().users.find((u) => u.id === claims.sub) || null;
    if (found?.suspended) return null;
    return found;
  }

  buildSessionCookie(token, isHttps) {
    const maxAgeSec = Math.floor(TOKEN_TTL_MS / 1000);
    const secure = isHttps ? '; Secure' : '';
    return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
  }

  async fetch(request) {
    this.settleExpiredLots();

    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method.toUpperCase();
    const isHttps = url.protocol === 'https:';

    // Serve uploaded images from Cloudflare R2 (when bound) with seamless SQLite fallback
    if (method === 'GET' && pathname.startsWith('/uploads/')) {
      const id = decodeURIComponent(pathname.slice('/uploads/'.length));
      if (this.env?.UPLOADS_BUCKET) {
        const obj = await this.env.UPLOADS_BUCKET.get(id);
        if (obj) {
          const headers = new Headers();
          obj.writeHttpMetadata(headers);
          if (!headers.has('Content-Type')) headers.set('Content-Type', 'image/webp');
          headers.set('ETag', obj.httpEtag);
          headers.set('Cache-Control', 'public, max-age=31536000, immutable');
          headers.set('X-Content-Type-Options', 'nosniff');
          headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
          return new Response(obj.body, { headers });
        }
      }
      const row = this.ctx.storage.sql
        .exec('SELECT content_type, data FROM uploads WHERE id = ?', id)
        .toArray()[0];
      if (!row) return new Response('Not found', { status: 404 });
      return new Response(row.data, {
        headers: {
          'Content-Type': row.content_type,
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; sandbox",
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    }

    // Live Server-Sent Events Stream
    if (method === 'GET' && pathname === '/api/stream') {
      const { readable, writable } = new TransformStream();
      const writer = writable.getWriter();
      this.sseWriters.add(writer);
      const initMsg = new TextEncoder().encode(
        `event: connected\ndata: ${JSON.stringify({ ok: true, time: Date.now() })}\n\n`
      );
      writer.write(initMsg).catch(() => this.sseWriters.delete(writer));

      request.signal?.addEventListener('abort', () => {
        this.sseWriters.delete(writer);
        writer.close().catch(() => {});
      });

      return new Response(readable, {
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        },
      });
    }

    const user = await this.getUserFromRequest(request);
    const db = this.getDb();

    // ---- AUTH ROUTES ----
    if (method === 'GET' && pathname === '/api/auth/me') {
      return jsonResp({ user: sanitizeUser(user) });
    }

    if (method === 'POST' && pathname === '/api/auth/register') {
      const body = await request.json().catch(() => ({}));
      const cleanEmail = String(body.email || '').trim().toLowerCase();
      const cleanName = String(body.name || '').trim();
      const cleanPassword = String(body.password || '');

      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return jsonResp({ error: 'Enter a valid email address.' }, 400);
      }
      if (cleanPassword.length < 6) {
        return jsonResp({ error: 'Password must be at least 6 characters.' }, 400);
      }
      if (!cleanName || cleanName.length < 2) {
        return jsonResp({ error: 'Pick a handle or display name (min 2 chars).' }, 400);
      }
      if (db.users.some((u) => u.email === cleanEmail)) {
        return jsonResp({ error: 'An account with this email already exists. Try signing in.' }, 409);
      }

      const formattedHandle = cleanName.startsWith('@')
        ? cleanName
        : `@${cleanName.replace(/\s+/g, '').toLowerCase()}`;
      const newUser = {
        id: `usr-${crypto.randomUUID().slice(0, 10)}`,
        email: cleanEmail,
        passwordHash: await hashPassword(cleanPassword),
        name: formattedHandle,
        paddle: generateUniquePaddle(db.users),
        city: String(body.city || 'Lagos').trim() || 'Lagos',
        role: body.role === 'creator' ? 'creator' : 'collector',
        createdAt: Date.now(),
      };
      db.users.push(newUser);
      this.saveState();

      // Non-blocking Welcome email via Resend
      const appOrigin = this.env?.APP_URL || 'https://oction-club.pages.dev';
      this.ctx.waitUntil(
        this.sendOctionEmail({
          to: newUser.email,
          subject: `Welcome to OCTION™ · Your Paddle Tag ${newUser.paddle} is Active`,
          type: 'welcome',
          headline: `Welcome to the Floor, ${newUser.name}`,
          lines: [
            `Your collector paddle tag ${newUser.paddle} is officially live on OCTION™ — the 1-of-1 auction house for singular pieces.`,
            `Bid in ₦ Naira, USD/GBP/EUR, or Crypto with Platform-Controlled Hub verification on every drop.`,
          ],
          ctaLabel: 'Explore Live Drops',
          ctaUrl: `${appOrigin}/`,
          idempotencyKey: `welcome-${newUser.id}`,
        })
      );

      const token = await signSessionToken(newUser, this.getSecret());
      return jsonResp(
        { user: sanitizeUser(newUser), token },
        201,
        { 'Set-Cookie': this.buildSessionCookie(token, isHttps) }
      );
    }

    if (method === 'POST' && pathname === '/api/auth/login') {
      const body = await request.json().catch(() => ({}));
      const cleanEmail = String(body.email || '').trim().toLowerCase();
      const cleanPassword = String(body.password || '');
      const loginKey = `${request.headers.get('CF-Connecting-IP') || 'unknown'}|${cleanEmail}`;
      if (!takeLoginAttempt(loginKey)) {
        return jsonResp({ error: 'Too many failed sign-ins. Try again in 15 minutes.' }, 429);
      }
      const found = db.users.find((u) => u.email === cleanEmail);
      if (!found || !(await verifyPassword(cleanPassword, found.passwordHash))) {
        return jsonResp({ error: 'Invalid email or password.' }, 401);
      }
      loginFails.delete(loginKey);
      if (found.suspended) {
        return jsonResp({ error: 'This account has been suspended by Oction Admin.' }, 403);
      }
      const token = await signSessionToken(found, this.getSecret());
      return jsonResp(
        { user: sanitizeUser(found), token },
        200,
        { 'Set-Cookie': this.buildSessionCookie(token, isHttps) }
      );
    }

    if (method === 'POST' && pathname === '/api/auth/logout') {
      return jsonResp(
        { ok: true },
        200,
        { 'Set-Cookie': `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0` }
      );
    }

    if (method === 'POST' && pathname === '/api/auth/forgot-password') {
      const body = await request.json().catch(() => ({}));
      const cleanEmail = String(body.email || '').trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return jsonResp({ error: 'Enter a valid email address.' }, 400);
      }
      const found = db.users.find((u) => u.email === cleanEmail);
      const emailLive = Boolean(this.env?.RESEND_API_KEY);
      if (!found) {
        return jsonResp({
          ok: true,
          emailLive,
          message: 'If an account exists for that email, a 6-digit reset code has been dispatched.',
        });
      }
      if (!takeResetRequest(found)) {
        return jsonResp({ ok: true, emailLive, message: 'If an account exists for that email, a 6-digit reset code has been dispatched.' });
      }
      const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
      const hashBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
      const codeHash = Array.from(new Uint8Array(hashBuf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      const resetAttemptId = crypto.randomUUID().slice(0, 12);
      found.passwordReset = { codeHash, expiresAt: Date.now() + 15 * 60 * 1000, attemptId: resetAttemptId };
      this.saveState();

      await this.sendOctionEmail({
        to: found.email,
        subject: `Your OCTION™ Password Reset Code: ${code}`,
        type: 'password_reset',
        headline: 'Reset Your OCTION™ Password',
        lines: [
          `Hi ${escapeHtml(found.name)}, use the 6-digit verification code below to reset your password:`,
          `<strong style="font-size:24px;letter-spacing:0.18em;color:#ffffff;">${code}</strong>`,
          'This code expires in 15 minutes. If you did not request this, you can safely ignore this email.',
        ],
        rawHtmlLines: true,
        idempotencyKey: `pwd-reset-${found.id}-${resetAttemptId}`,
      });

      return jsonResp({
        ok: true,
        emailLive,
        message: emailLive
          ? 'If an account exists for that email, a 6-digit password reset code has been emailed.'
          : 'Reset code generated and queued. Contact Oction Support if you do not receive an email.',
      });
    }

    if (method === 'POST' && pathname === '/api/auth/reset-password') {
      const body = await request.json().catch(() => ({}));
      const cleanEmail = String(body.email || '').trim().toLowerCase();
      const code = String(body.code || '').trim();
      const newPassword = String(body.newPassword || '');
      if (!cleanEmail || !code || newPassword.length < 6) {
        return jsonResp({ error: 'Provide your email, 6-digit reset code, and a new password (min 6 chars).' }, 400);
      }
      const hashBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
      const providedHash = Array.from(new Uint8Array(hashBuf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      const found = db.users.find((u) => u.email === cleanEmail);
      if (!found || !found.passwordReset) {
        return jsonResp({ error: 'Invalid or expired reset code.' }, 400);
      }
      if (Date.now() > found.passwordReset.expiresAt) {
        delete found.passwordReset;
        this.saveState();
        return jsonResp({ error: 'Reset code expired. Request a new code.' }, 400);
      }
      if (providedHash !== found.passwordReset.codeHash) {
        found.passwordReset.attempts = (found.passwordReset.attempts || 0) + 1;
        if (found.passwordReset.attempts >= MAX_CODE_ATTEMPTS) {
          delete found.passwordReset;
          this.saveState();
          return jsonResp({ error: 'Too many wrong codes. Request a new code.' }, 429);
        }
        this.saveState();
        return jsonResp({ error: 'Incorrect reset code.' }, 400);
      }
      delete found.passwordReset;
      found.passwordHash = await hashPassword(newPassword);
      this.saveState();
      const token = await signSessionToken(found, this.getSecret());
      return jsonResp(
        { ok: true, user: sanitizeUser(found), token },
        200,
        { 'Set-Cookie': this.buildSessionCookie(token, isHttps) }
      );
    }

    if (method === 'PATCH' && pathname === '/api/auth/me') {
      if (!user) return jsonResp({ error: 'Sign in or create an Oction account to continue.' }, 401);
      const body = await request.json().catch(() => ({}));
      if (body.name && String(body.name).trim().length >= 2) user.name = String(body.name).trim().slice(0, 32);
      if (body.city && String(body.city).trim()) user.city = String(body.city).trim().slice(0, 40);
      if (body.role === 'creator' || body.role === 'collector') {
        if (user.role !== 'admin') user.role = body.role;
      }
      if (body.payoutDetails && typeof body.payoutDetails === 'object') {
        const pd = body.payoutDetails;
        const bankName = String(pd.bankName || '').trim().slice(0, 80);
        const accountNumber = String(pd.accountNumber || '').trim().slice(0, 40);
        const accountName = String(pd.accountName || '').trim().slice(0, 80);
        const currency = ['NGN', 'GBP', 'USD'].includes(String(pd.currency || '').toUpperCase())
          ? String(pd.currency).toUpperCase()
          : 'NGN';
        const instagramHandle = String(pd.instagramHandle || '').trim().slice(0, 60);
        if (bankName || accountNumber || accountName || instagramHandle) {
          user.payoutDetails = { bankName, accountNumber, accountName, currency, instagramHandle };
        }
      }
      this.saveState();
      return jsonResp({ user: sanitizeUser(user) });
    }

    // ---- META & ACTIVITY ----
    if (method === 'GET' && pathname === '/api/meta') {
      return jsonResp({
        categories: CATEGORIES,
        liveFloorEnabled: this.liveFloorEnabled,
        paymentConfig: this.getPaymentConfig(),
        user: sanitizeUser(user),
        serverTime: Date.now(),
      });
    }

    if (method === 'GET' && pathname === '/api/activity') {
      return jsonResp({ activity: db.activity.slice(0, 30) });
    }

    if (method === 'POST' && pathname === '/api/floor-mode') {
      if (!user || user.role !== 'admin') return jsonResp({ error: 'Admin access required.' }, 403);
      const body = await request.json().catch(() => ({}));
      this.liveFloorEnabled = Boolean(body.enabled);
      await this.scheduleNextAlarm();
      this.broadcast('floor_mode', { liveFloorEnabled: this.liveFloorEnabled });
      return jsonResp({ liveFloorEnabled: this.liveFloorEnabled });
    }

    if (method === 'POST' && pathname === '/api/reset-demo') {
      if (!user || user.role !== 'admin') return jsonResp({ error: 'Admin access required.' }, 403);
      const existingUsers = db.users;
      const secret = db.sessionSecret;
      this.stateCache = {
        ...createSeedCatalogue(),
        sessionSecret: secret,
        users: existingUsers,
        orders: [],
        settings: db.settings,
        emailLog: db.emailLog || [],
        subscribers: db.subscribers || [],
        broadcasts: db.broadcasts || [],
        supportThreads: db.supportThreads || [],
      };
      this.saveState();
      await this.scheduleNextAlarm();
      this.broadcast('reset', { time: Date.now() });
      return jsonResp({ ok: true, count: this.stateCache.lots.length });
    }

    // ---- LOTS COLLECTION ----
    if (method === 'GET' && pathname === '/api/lots') {
      const cid = user?.id || '';
      const category = url.searchParams.get('category');
      const status = url.searchParams.get('status');
      const q = url.searchParams.get('q');
      const sort = url.searchParams.get('sort');

      let list = db.lots.map((l) => sanitizeLotForClient(l, cid));
      if (category && category !== 'All') list = list.filter((l) => l.category === category);
      if (status === 'live') list = list.filter((l) => l.status === 'live');
      else if (status === 'ending-soon') {
        list = list.filter((l) => l.status === 'live' && l.endTime - Date.now() <= 2 * 60 * 60 * 1000);
      } else if (status === 'archive') list = list.filter((l) => l.status !== 'live');

      if (q && q.trim()) {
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
        list.sort((a, b) => (a.status === 'live' && b.status !== 'live' ? -1 : a.status !== 'live' && b.status === 'live' ? 1 : a.endTime - b.endTime));
      } else if (sort === 'highest-bid') list.sort((a, b) => b.currentBid - a.currentBid);
      else if (sort === 'most-active') list.sort((a, b) => b.bidCount - a.bidCount);
      else if (sort === 'newest') list.sort((a, b) => b.startTime - a.startTime);
      else {
        list.sort((a, b) => {
          if (a.featured && !b.featured) return -1;
          if (!a.featured && b.featured) return 1;
          if (a.status === 'live' && b.status !== 'live') return -1;
          if (a.status !== 'live' && b.status === 'live') return 1;
          return a.endTime - b.endTime;
        });
      }

      return jsonResp({
        lots: list,
        totalCount: db.lots.length,
        liveCount: db.lots.filter((l) => l.status === 'live').length,
        serverTime: Date.now(),
      });
    }

    if (method === 'POST' && pathname === '/api/lots') {
      if (!user) return jsonResp({ error: 'Sign in or create an Oction account to list a piece.' }, 401);

      const contentType = request.headers.get('content-type') || '';
      let body = {};
      const savedImages = [];

      if (contentType.includes('multipart/form-data')) {
        const fd = await request.formData();
        for (const [k, v] of fd.entries()) {
          if (v instanceof File && v.size > 0 && savedImages.length < 5) {
            const maxSize = this.env?.UPLOADS_BUCKET ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
            if (v.size > maxSize) {
              return jsonResp({ error: `Each uploaded photo must be ${Math.round(maxSize / (1024 * 1024))} MB or smaller.` }, 400);
            }
            const bytes = new Uint8Array(await v.arrayBuffer());
            const type = detectImageType(bytes);
            if (!type) return jsonResp({ error: 'Photos must be JPEG, PNG or WebP images.' }, 400);
            const id = `piece-${Date.now()}-${crypto.randomUUID().slice(0, 6)}.${type.ext}`;
            const mime = type.mime;
            if (this.env?.UPLOADS_BUCKET) {
              await this.env.UPLOADS_BUCKET.put(id, bytes, {
                httpMetadata: {
                  contentType: mime,
                  cacheControl: 'public, max-age=31536000, immutable',
                },
              });
            } else {
              this.ctx.storage.sql.exec(
                'INSERT INTO uploads (id, content_type, data, created_at) VALUES (?, ?, ?, ?)',
                id,
                mime,
                bytes,
                Date.now()
              );
            }
            savedImages.push(`/uploads/${id}`);
          } else if (typeof v === 'string') {
            body[k] = v;
          }
        }
      } else {
        body = await request.json().catch(() => ({}));
      }

      const title = String(body.title || '').trim();
      const creator = String(body.creator || '').trim();
      const category = CATEGORIES.includes(body.category) ? body.category : 'Customs & Garms';
      const startingPrice = Math.round(Number(body.startingPrice || 0));

      if (!title || !creator || !Number.isFinite(startingPrice) || startingPrice < 50) {
        return jsonResp(
          { error: 'Please provide a title, creator/maker name, and starting price of at least $50.' },
          400
        );
      }

      const reserveRaw = body.reservePrice ? Math.round(Number(body.reservePrice)) : null;
      const reservePrice =
        reserveRaw && Number.isFinite(reserveRaw) && reserveRaw >= startingPrice ? reserveRaw : null;
      const durationMinutes = Math.max(5, Math.min(10080, Math.round(Number(body.durationMinutes || 4320))));

      const images =
        savedImages.length > 0
          ? savedImages
          : body.imageUrl && String(body.imageUrl).trim()
            ? [String(body.imageUrl).trim()]
            : ['/lots/street-jacket.svg'];

      const seq = db.nextLotSequence || db.lots.length + 1;
      db.nextLotSequence = seq + 1;
      const padded = String(seq).padStart(3, '0');
      const now = Date.now();

      const provenanceList = [];
      if (body.provenanceNote && String(body.provenanceNote).trim()) {
        provenanceList.push({ year: String(body.year || '2026'), event: String(body.provenanceNote).trim() });
      }
      provenanceList.push({
        year: '2026',
        event: `Listed on Oction 1-of-1 Floor by ${user.name} (Platform-controlled delivery)`,
      });

      const newLot = {
        id: `lot-${padded}-${crypto.randomUUID().slice(0, 4)}`,
        lotNumber: `DROP ${padded}`,
        title,
        creator,
        origin: String(body.origin || user.city || 'East London / Lagos').trim(),
        year: String(body.year || '2026').trim(),
        category,
        edition: String(body.edition || '1 OF 1 — NO COPIES').trim(),
        imageUrl: images[0],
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
        shippingNote: 'Seller ships to Oction Hub → condition check & packaging → tracked delivery to buyer.',
        startingPrice,
        currentBid: startingPrice,
        reservePrice,
        startTime: now,
        endTime: now + durationMinutes * 60 * 1000,
        extensionsCount: 0,
        status: 'live',
        consignorId: user.id,
        consignorName: user.name,
        watchers: [user.id],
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
      this.pushActivity(activityEntry);
      this.saveState();
      await this.scheduleNextAlarm();

      const sanitized = sanitizeLotForClient(newLot, user.id);
      this.broadcast('lot_created', { lot: sanitized, activity: activityEntry });
      return jsonResp({ lot: sanitized }, 201);
    }

    // ---- SINGLE LOT ROUTES (/api/lots/:id/...) ----
    const lotMatch = pathname.match(/^\/api\/lots\/([^/]+)(?:\/([^/]+))?$/);
    if (lotMatch) {
      const lotId = decodeURIComponent(lotMatch[1]);
      const action = lotMatch[2] || '';
      const lot = db.lots.find((l) => l.id === lotId);
      if (!lot) return jsonResp({ error: 'Lot not found.' }, 404);

      if (method === 'GET' && !action) {
        return jsonResp({ lot: sanitizeLotForClient(lot, user?.id || ''), serverTime: Date.now() });
      }

      if (method === 'POST' && action === 'bids') {
        if (!user) return jsonResp({ error: 'Sign in or create an Oction account to bid.' }, 401);
        const body = await request.json().catch(() => ({}));
        const result = executeBid(lot, {
          bidderId: user.id,
          bidderName: user.name,
          paddle: user.paddle,
          amount: body.amount,
          mode: body.mode === 'proxy' ? 'proxy' : 'manual',
        });
        if (!result.ok) return jsonResp({ error: result.error }, 400);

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
          this.pushActivity(activityEntry);
        }
        this.saveState();
        if (result.extended) await this.scheduleNextAlarm();

        if (!result.proxyOnlyUpdate) {
          this.broadcast('bid', {
            lot: sanitizeLotForClient(lot),
            newBids: result.newBids,
            outbidUserIds: result.outbidUserIds,
            extended: result.extended,
            activity: activityEntry,
          });
          const lastBidForEmail = result.newBids[result.newBids.length - 1];
          this.notifyOutbidUsers(lot, lastBidForEmail, result.outbidUserIds);
        }
        return jsonResp({
          lot: sanitizeLotForClient(lot, user.id),
          extended: result.extended,
          callerWonLead: result.callerWonLead ?? true,
          statusMessage: result.statusMessage,
        });
      }

      if (method === 'POST' && action === 'watch') {
        if (!user) return jsonResp({ error: 'Sign in to save drops.' }, 401);
        if (!Array.isArray(lot.watchers)) lot.watchers = [];
        const idx = lot.watchers.indexOf(user.id);
        if (idx >= 0) lot.watchers.splice(idx, 1);
        else lot.watchers.push(user.id);
        this.saveState();
        return jsonResp({ lot: sanitizeLotForClient(lot, user.id) });
      }

      if (method === 'POST' && action === 'simulate-bid') {
        if (lot.status !== 'live') return jsonResp({ error: 'Cannot simulate bids on a closed lot.' }, 400);
        const outcome = this.simulateRivalBidOnLot(lot);
        if (!outcome) return jsonResp({ error: 'No rival bid could be placed right now.' }, 400);
        return jsonResp({
          lot: sanitizeLotForClient(lot, user?.id || ''),
          rival: outcome.rival,
          extended: outcome.result.extended,
        });
      }

      if (method === 'POST' && action === 'chat') {
        if (!user) return jsonResp({ error: 'Sign in to post in floor chat.' }, 401);
        const body = await request.json().catch(() => ({}));
        const cleanText = String(body.text || '').trim().slice(0, 240);
        if (!cleanText) return jsonResp({ error: 'Message cannot be empty.' }, 400);
        if (!Array.isArray(lot.comments)) lot.comments = [];
        const comment = {
          id: `c-${crypto.randomUUID().slice(0, 8)}`,
          senderId: user.id,
          senderName: user.name,
          paddle: user.paddle,
          text: cleanText,
          timestamp: Date.now(),
        };
        lot.comments.push(comment);
        if (lot.comments.length > 80) lot.comments.shift();
        this.saveState();
        this.broadcast('chat', { lotId: lot.id, comment });
        return jsonResp({ comment }, 201);
      }

      if (method === 'POST' && action === 'react') {
        const body = await request.json().catch(() => ({}));
        const allowed = ['fire', 'grail', 'cop', 'crown'];
        const reaction = String(body.reaction || '');
        if (!allowed.includes(reaction)) return jsonResp({ error: 'Invalid reaction type.' }, 400);
        if (!lot.reactions) lot.reactions = { fire: 0, grail: 0, cop: 0, crown: 0 };
        lot.reactions[reaction] = (lot.reactions[reaction] || 0) + 1;
        this.saveState();
        const payload = {
          lotId: lot.id,
          reaction,
          count: lot.reactions[reaction],
          reactions: lot.reactions,
          paddle: user?.paddle || '#000',
          senderName: user?.name || '@guest',
        };
        this.broadcast('reaction', payload);
        return jsonResp(payload);
      }
    }

    // ---- MARKETING DROP ALERTS (OPT-IN SUBSCRIBE & 1-CLICK UNSUBSCRIBE) ----
    if (method === 'POST' && pathname === '/api/subscribe') {
      const body = await request.json().catch(() => ({}));
      const cleanEmail = String(body.email || user?.email || '').trim().toLowerCase();
      const cleanName = String(body.name || user?.name || '').trim().slice(0, 60);
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return jsonResp({ error: 'Enter a valid email address for Drop Alerts.' }, 400);
      }
      if (!Array.isArray(db.subscribers)) db.subscribers = [];
      let sub = db.subscribers.find((s) => s.email === cleanEmail);
      const now = Date.now();
      if (sub) {
        sub.subscribed = true;
        sub.unsubscribedAt = null;
        if (cleanName) sub.name = cleanName;
        if (!sub.unsubscribeToken) sub.unsubscribeToken = crypto.randomUUID().replace(/-/g, '');
      } else {
        sub = {
          id: `sub-${crypto.randomUUID().slice(0, 8)}`,
          email: cleanEmail,
          name: cleanName || cleanEmail.split('@')[0],
          source: String(body.source || 'footer_opt_in').slice(0, 40),
          subscribed: true,
          unsubscribeToken: crypto.randomUUID().replace(/-/g, ''),
          createdAt: now,
          unsubscribedAt: null,
        };
        db.subscribers.unshift(sub);
      }
      this.saveState();
      const appOrigin = this.env?.APP_URL || url.origin;
      const unsubUrl = `${appOrigin}/api/unsubscribe?token=${encodeURIComponent(sub.unsubscribeToken)}`;
      this.ctx.waitUntil(
        this.sendOctionEmail({
          to: sub.email,
          subject: 'You’re on the OCTION™ 1-of-1 Drop List',
          type: 'drop_alerts_opt_in',
          headline: 'Drop Alerts Confirmed',
          lines: [
            `You're officially on the OCTION™ early-access list. Whenever a curated 1-of-1 piece hits the floor, you'll be notified first.`,
          ],
          ctaLabel: 'View Live Floor',
          ctaUrl: `${appOrigin}/`,
          unsubscribeUrl: unsubUrl,
          idempotencyKey: `sub-confirm-${sub.id}-${Math.floor(now / 60000)}`,
        })
      );
      return jsonResp({ ok: true, subscriber: { id: sub.id, email: sub.email, subscribed: true } }, 201);
    }

    if ((method === 'GET' || method === 'POST') && pathname === '/api/unsubscribe') {
      const token = url.searchParams.get('token') || '';
      if (!Array.isArray(db.subscribers)) db.subscribers = [];
      const sub = token ? db.subscribers.find((s) => s.unsubscribeToken === token) : null;
      if (sub) {
        sub.subscribed = false;
        sub.unsubscribedAt = Date.now();
        this.saveState();
      }
      const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OCTION™ · Unsubscribed</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#08080a;color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:24px;"><div style="max-width:440px;width:100%;background:#111114;border:1px solid #27272a;border-radius:10px;padding:28px;text-align:center;"><div style="font-size:11px;letter-spacing:0.16em;color:#a1a1aa;text-transform:uppercase;margin-bottom:10px;">OCTION™ DROP ALERTS</div><h1 style="margin:0 0 10px;font-size:20px;">${sub ? 'You’ve Been Unsubscribed' : 'Preference Updated'}</h1><p style="margin:0 0 20px;font-size:13.5px;color:#a1a1aa;line-height:1.6;">${sub ? `${escapeHtml(sub.email)} will no longer receive OCTION™ marketing drop broadcasts. Transactional order & security emails remain active.` : 'This unsubscribe link has already been processed or is invalid.'}</p><a href="/" style="display:inline-block;background:#f4f4f5;color:#09090b;text-decoration:none;font-weight:700;font-size:12px;padding:10px 18px;border-radius:6px;letter-spacing:0.06em;text-transform:uppercase;">Return to OCTION™</a></div></body></html>`;
      return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }

    // ---- PUBLIC SUPPORT INBOX SUBMISSION ----
    if (method === 'POST' && pathname === '/api/support') {
      const body = await request.json().catch(() => ({}));
      const fromEmail = String(body.email || user?.email || '').trim().toLowerCase();
      const fromName = String(body.name || user?.name || '').trim().slice(0, 64) || 'Collector';
      const subject = String(body.subject || '').trim().slice(0, 120);
      const message = String(body.message || '').trim().slice(0, 2000);
      const orderRef = String(body.orderRef || '').trim().slice(0, 60) || null;
      if (!fromEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail)) {
        return jsonResp({ error: 'Enter a valid email address so Oction Support can reply.' }, 400);
      }
      if (subject.length < 2) return jsonResp({ error: 'Enter a brief subject.' }, 400);
      if (message.length < 5) return jsonResp({ error: 'Tell us how we can help (min 5 characters).' }, 400);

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
        messages: [
          {
            id: `sm-${crypto.randomUUID().slice(0, 8)}`,
            direction: 'inbound',
            senderName: fromName,
            senderEmail: fromEmail,
            text: message,
            timestamp: now,
          },
        ],
      };
      db.supportThreads.unshift(thread);
      if (db.supportThreads.length > 100) db.supportThreads.length = 100;
      this.saveState();

      const appOrigin = this.env?.APP_URL || url.origin;
      // Acknowledge sender
      this.ctx.waitUntil(
        this.sendOctionEmail({
          to: fromEmail,
          subject: `We received your message: ${subject} [${thread.id}]`,
          type: 'support_ack',
          headline: 'OCTION™ Support Received Your Request',
          lines: [
            `Hi ${fromName}, thanks for reaching out. Ticket ${thread.id} is now in our Concierge & Hub Support queue.`,
            `Subject: ${subject}`,
            `We'll reply directly to this email address shortly.`,
          ],
          ctaLabel: 'Return to OCTION™',
          ctaUrl: `${appOrigin}/`,
          idempotencyKey: `support-ack-${thread.id}`,
        })
      );

      // Alert Admin inbox owner
      const adminUser = db.users.find((u) => u.role === 'admin' && u.email && !u.email.endsWith('@oction.club'))
        || db.users.find((u) => u.role === 'admin' && u.email);
      if (adminUser?.email && adminUser.email !== fromEmail) {
        this.ctx.waitUntil(
          this.sendOctionEmail({
            to: adminUser.email,
            subject: `[Support ${thread.id}] ${subject}`,
            type: 'support_admin_alert',
            headline: `New Support Ticket from ${fromName}`,
            lines: [
              `From: ${fromName} (${fromEmail})${orderRef ? ` · Ref: ${orderRef}` : ''}`,
              `Message: ${message.slice(0, 500)}`,
            ],
            ctaLabel: 'Reply in Admin Inbox',
            ctaUrl: `${appOrigin}/admin`,
            replyTo: fromEmail,
            idempotencyKey: `support-admin-${thread.id}`,
          })
        );
      }

      return jsonResp({ ok: true, threadId: thread.id }, 201);
    }

    // ---- RESEND INBOUND RECEIVING WEBHOOK (email.received -> Support Inbox) ----
    if (pathname === '/api/webhooks/resend-inbound') {
      if (method === 'GET') {
        return jsonResp({
          ok: true,
          provider: 'resend-inbound',
          webhookSecretConfigured: Boolean(this.env?.RESEND_WEBHOOK_SECRET),
          event: 'email.received',
        });
      }
      if (method === 'POST') {
        const rawBody = await request.text();
        if (this.env?.RESEND_WEBHOOK_SECRET) {
          const check = await verifySvixSignature(rawBody, request.headers, this.env.RESEND_WEBHOOK_SECRET);
          if (!check.valid) {
            return jsonResp({ error: 'Invalid Resend webhook signature.' }, 401);
          }
        }
        let payload;
        try {
          payload = JSON.parse(rawBody);
        } catch {
          return jsonResp({ error: 'Invalid JSON payload.' }, 400);
        }
        if (payload?.type !== 'email.received') {
          return jsonResp({ received: true, ignored: payload?.type || 'unknown' });
        }

        const data = payload.data || {};
        const emailId = data.email_id || data.id || null;
        const rawFrom = Array.isArray(data.from) ? data.from[0] : String(data.from || '');
        const emailMatch = rawFrom.match(/<([^>]+)>/);
        const fromEmail = (emailMatch ? emailMatch[1] : rawFrom).trim().toLowerCase() || 'unknown@sender.invalid';
        const fromName = (emailMatch ? rawFrom.replace(/<[^>]+>/, '').replace(/"/g, '').trim() : fromEmail.split('@')[0]) || 'Collector';
        const subject = String(data.subject || '(No subject)').trim().slice(0, 140);
        let textBody = String(data.text || '').trim();
        if (!textBody && data.html) textBody = stripHtmlToText(data.html);

        // If webhook payload only includes metadata, fetch full inbound body via Resend Receiving API when key is present
        if (!textBody && emailId && this.env?.RESEND_API_KEY) {
          try {
            const rRes = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`, {
              headers: { Authorization: `Bearer ${this.env.RESEND_API_KEY}` },
            });
            if (rRes.ok) {
              const rData = await rRes.json().catch(() => ({}));
              textBody = String(rData?.text || '').trim() || stripHtmlToText(rData?.html || '');
            }
          } catch {
            // fallback below
          }
        }
        if (!textBody) textBody = '(Empty message body)';
        textBody = textBody.slice(0, 4000);

        if (!Array.isArray(db.supportThreads)) db.supportThreads = [];
        const normSubj = subject.replace(/^(re|fwd):\s*/i, '').trim().toLowerCase();
        const ticketIdMatch = subject.match(/\[(sup-[a-z0-9-]+)\]/i);
        let thread = ticketIdMatch
          ? db.supportThreads.find((t) => t.id.toLowerCase() === ticketIdMatch[1].toLowerCase())
          : db.supportThreads.find(
              (t) =>
                t.fromEmail === fromEmail &&
                t.subject.replace(/^(re|fwd):\s*/i, '').trim().toLowerCase() === normSubj
            );

        const now = Date.now();
        const inboundMsg = {
          id: `sm-${crypto.randomUUID().slice(0, 8)}`,
          direction: 'inbound',
          senderName: fromName,
          senderEmail: fromEmail,
          text: textBody,
          resendId: emailId,
          timestamp: now,
        };

        if (thread) {
          if (emailId && thread.messages.some((m) => m.resendId === emailId)) {
            return jsonResp({ received: true, duplicate: true, threadId: thread.id });
          }
          thread.status = 'open';
          thread.updatedAt = now;
          thread.messages.push(inboundMsg);
        } else {
          thread = {
            id: `sup-${crypto.randomUUID().slice(0, 8)}`,
            fromEmail,
            fromName,
            subject,
            status: 'open',
            source: 'email',
            orderRef: null,
            createdAt: now,
            updatedAt: now,
            messages: [inboundMsg],
          };
          db.supportThreads.unshift(thread);
          if (db.supportThreads.length > 100) db.supportThreads.length = 100;
        }
        this.saveState();
        return jsonResp({ received: true, threadId: thread.id });
      }
    }

    // ---- SIGNED PAYSTACK WEBHOOK ----
    if (pathname === '/api/webhooks/paystack') {
      if (method === 'GET') {
        return jsonResp({
          ok: true,
          provider: 'paystack',
          configured: Boolean(this.env?.PAYSTACK_SECRET_KEY),
          signatureAlgorithm: 'HMAC-SHA512',
          header: 'x-paystack-signature',
        });
      }
      if (method === 'POST') {
        const rawBody = await request.text();
        const sigHeader = request.headers.get('x-paystack-signature') || '';
        const check = await verifyPaystackSignature(rawBody, sigHeader, this.env?.PAYSTACK_SECRET_KEY);
        if (!check.configured) {
          return jsonResp({ error: 'PAYSTACK_SECRET_KEY is not configured on the Worker.' }, 503);
        }
        if (!check.valid) {
          return jsonResp({ error: 'Invalid Paystack webhook signature.' }, 401);
        }
        let payload;
        try {
          payload = JSON.parse(rawBody);
        } catch {
          return jsonResp({ error: 'Invalid JSON payload.' }, 400);
        }
        const event = payload?.event;
        const data = payload?.data || {};
        if (event !== 'charge.success') {
          return jsonResp({ received: true, ignored: event || 'unknown' });
        }
        const orderId = data.metadata?.orderId;
        const ref = data.reference;
        const order = db.orders.find(
          (o) => (orderId && o.id === orderId) || (ref && o.reference === ref)
        );
        if (!order) {
          return jsonResp({ received: true, matched: false });
        }
        const expected = findOrderPayment(order, ref);
        if (!expected || !paymentMatches(expected, data)) {
          return jsonResp({ error: 'Webhook payment does not match this order.' }, 400);
        }
        const lot = db.lots.find((l) => l.id === order.lotId);
        const channelText = data.channel
          ? `Paystack ${String(data.channel).toUpperCase()}${data.authorization?.last4 ? ` •••• ${data.authorization.last4}` : ''}`
          : 'Paystack Live Webhook';
        const result = this.finalizeOrderPayment(order, lot, {
          reference: ref || order.reference,
          channel: channelText,
          mode: 'live',
          verifiedVia: 'webhook',
        });
        return jsonResp({
          received: true,
          matched: true,
          alreadyPaid: result.alreadyPaid,
          orderId: order.id,
        });
      }
    }

    // ---- ORDERS & PAYSTACK CHECKOUT ----
    if (method === 'GET' && pathname === '/api/orders') {
      if (!user) return jsonResp({ error: 'Sign in required.' }, 401);
      let created = false;
      for (const lot of db.lots) {
        const last = lot.bids[lot.bids.length - 1];
        if (lot.status === 'sold' && last && last.bidderId === user.id) {
          if (!db.orders.some((o) => o.lotId === lot.id && o.buyerId === user.id)) {
            this.ensurePendingOrderForWonLot(lot, user.id);
            created = true;
          }
        }
      }
      if (created) this.saveState();
      const myOrders = db.orders.filter((o) => o.buyerId === user.id || o.sellerId === user.id);
      return jsonResp({ orders: myOrders, paymentConfig: this.getPaymentConfig() });
    }

    if (method === 'POST' && pathname === '/api/orders/checkout') {
      if (!user) return jsonResp({ error: 'Sign in required.' }, 401);
      const body = await request.json().catch(() => ({}));
      const lot = db.lots.find((l) => l.id === body.lotId);
      if (!lot) return jsonResp({ error: 'Drop not found.' }, 404);
      if (lot.status !== 'sold') return jsonResp({ error: 'Checkout opens after winning an auction.' }, 400);
      const winner = lot.bids[lot.bids.length - 1];
      if (!winner || winner.bidderId !== user.id) {
        return jsonResp({ error: 'Only the winning bidder can check out this piece.' }, 403);
      }
      const order = this.ensurePendingOrderForWonLot(lot, user.id);
      if (order.status === 'paid') return jsonResp({ error: 'This drop has already been paid for.' }, 400);

      const validatedAddress = validateAndNormalizeShippingAddress(body.shippingAddress);
      if (!validatedAddress.ok) {
        return jsonResp({ error: validatedAddress.error }, 400);
      }
      order.shippingAddress = validatedAddress.address;
      user.savedShippingAddress = validatedAddress.address;

      // Refresh order NGN/commission using active platform settings while unpaid
      const cfg = this.getPaymentConfig();
      const refreshed = calculateOrderTotals(lot.currentBid, cfg.ngnRate, cfg.commissionRate);
      Object.assign(order, refreshed);
      order.hubAddress = cfg.hubAddress;

      // Rail 3: Crypto Settlement (USDC / USDT / ETH / BTC)
      if (body.provider === 'crypto') {
        const asset = ['USDC', 'USDT', 'ETH', 'BTC'].includes(String(body.cryptoAsset || 'USDC').toUpperCase())
          ? String(body.cryptoAsset || 'USDC').toUpperCase()
          : 'USDC';
        const network =
          String(body.cryptoNetwork || '').trim() ||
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
        this.saveState();
        return jsonResp({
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

      // Rail 1 & 2: Paystack Naira (Primary) or Foreign Currency (USD / GBP / EUR)
      const secretKey = this.env?.PAYSTACK_SECRET_KEY;
      const requestedCurrency = ['NGN', 'USD', 'GBP', 'EUR'].includes(String(body.currency || 'NGN').toUpperCase())
        ? String(body.currency || 'NGN').toUpperCase()
        : 'NGN';
      const chargeAmount =
        requestedCurrency === 'NGN'
          ? Math.round(order.totalUsd * cfg.ngnRate)
          : requestedCurrency === 'GBP'
            ? Math.round(order.totalUsd * cfg.gbpRate)
            : requestedCurrency === 'EUR'
              ? Math.round(order.totalUsd * cfg.eurRate)
              : order.totalUsd;
      const reference = `OCT-PSK-${Date.now()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
      let payment;

      if (!secretKey) {
        payment = {
          mode: 'sandbox',
          provider: 'paystack',
          reference,
          checkoutUrl: null,
          amountUsd: order.totalUsd,
          amountNgn: order.totalNgn,
          chargeAmount,
          currency: requestedCurrency,
        };
      } else {
        const tryPaystack = async (curr, amt) => {
          const refTry = curr === requestedCurrency ? reference : `${reference}-NGN`;
          const pRes = await fetch('https://api.paystack.co/transaction/initialize', {
            method: 'POST',
            headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: user.email,
              amount: Math.round(amt * 100),
              currency: curr,
              reference: refTry,
              callback_url: `${url.origin}/?payment=success&provider=paystack&orderId=${encodeURIComponent(order.id)}&reference=${encodeURIComponent(refTry)}`,
              metadata: {
                orderId: order.id,
                lotId: lot.id,
                lotNumber: lot.lotNumber,
                certificateId: lot.certificateId,
                requestedCurrency,
                recipientName: order.shippingAddress.fullName,
                recipientPhone: order.shippingAddress.phone,
                shippingCity: order.shippingAddress.city,
                shippingCountry: order.shippingAddress.country,
              },
            }),
          });
          const pData = await pRes.json();
          return { ok: pRes.ok && Boolean(pData?.status), pData, curr, amt };
        };

        let init = await tryPaystack(requestedCurrency, chargeAmount);
        if (!init.ok && requestedCurrency !== 'NGN') {
          init = await tryPaystack('NGN', order.totalNgn);
        }
        if (!init.ok) {
          return jsonResp({ error: init.pData?.message || 'Paystack initialization failed.' }, 400);
        }
        payment = {
          mode: 'live',
          provider: 'paystack',
          reference: init.pData.data.reference,
          checkoutUrl: init.pData.data.authorization_url,
          amountUsd: order.totalUsd,
          amountNgn: order.totalNgn,
          chargeAmount: init.amt,
          currency: init.curr,
        };
      }

      order.provider = 'paystack';
      order.mode = payment.mode;
      order.reference = payment.reference;
      recordOrderPayment(order, payment);
      order.paymentCurrency = payment.currency;
      this.saveState();
      return jsonResp({ order, payment });
    }

    const orderActionMatch = pathname.match(/^\/api\/orders\/([^/]+)\/(confirm|seller-ship|messages)$/);
    if (orderActionMatch && method === 'POST') {
      if (!user) return jsonResp({ error: 'Sign in required.' }, 401);
      const orderId = decodeURIComponent(orderActionMatch[1]);
      const action = orderActionMatch[2];
      const order = db.orders.find((o) => o.id === orderId);
      if (!order) return jsonResp({ error: 'Order not found.' }, 404);
      const body = await request.json().catch(() => ({}));

      if (action === 'confirm') {
        if (order.buyerId !== user.id) return jsonResp({ error: 'Forbidden.' }, 403);
        const lot = db.lots.find((l) => l.id === order.lotId);
        if (!lot) return jsonResp({ error: 'Associated drop not found.' }, 404);
        if (order.status === 'paid') return jsonResp({ order, lot: sanitizeLotForClient(lot, user.id) });

        if (body.provider === 'crypto' || order.provider === 'crypto') {
          const txHash = String(body.cryptoTxHash || '').trim();
          if (txHash.length < 12) {
            return jsonResp({ error: 'Paste a valid on-chain transaction hash (at least 12 characters).' }, 400);
          }
          const cfg = this.getPaymentConfig();
          const asset = ['USDC', 'USDT', 'ETH', 'BTC'].includes(String(body.cryptoAsset || 'USDC').toUpperCase())
            ? String(body.cryptoAsset || 'USDC').toUpperCase()
            : 'USDC';
          const network = String(body.cryptoNetwork || 'Base / Polygon').trim();
          const amount = String(body.cryptoAmount || `${order.totalUsd.toFixed(2)} ${asset}`).trim();
          const walletAddress = String(body.walletAddress || cfg.cryptoWallets.evm).trim();
          const now = Date.now();
          order.status = 'crypto_pending';
          order.deliveryStage = 'crypto_pending';
          order.provider = 'crypto';
          order.paymentChannel = `${asset} (${network})`;
          order.cryptoPayment = { asset, network, amount, walletAddress, txHash, submittedAt: now };
          if (!Array.isArray(order.messages)) order.messages = [];
          order.messages.push({
            id: `om-${crypto.randomUUID().slice(0, 8)}`,
            senderId: user.id,
            senderName: user.name,
            senderRole: 'buyer',
            text: `Submitted ${asset} (${network}) payment of ${amount}. Tx Hash: ${txHash}. Awaiting Oction Hub on-chain confirmation.`,
            timestamp: now,
          });
          this.saveState();
          this.broadcast('order_updated', { order });
          return jsonResp({ order, lot: sanitizeLotForClient(lot, user.id), pendingVerification: true });
        }

        const ref = body.reference || order.reference;
        const expected = findOrderPayment(order, ref);
        if (!expected) {
          return jsonResp({ error: 'That payment reference does not belong to this order.' }, 400);
        }
        if (this.env?.PAYSTACK_SECRET_KEY) {
          const vRes = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(ref)}`, {
            headers: { Authorization: `Bearer ${this.env.PAYSTACK_SECRET_KEY}` },
          });
          const vData = await vRes.json();
          if (!vRes.ok || !vData?.status || vData.data?.status !== 'success') {
            return jsonResp({ error: 'Paystack payment not verified yet.' }, 400);
          }
          if (!paymentMatches(expected, vData.data)) {
            return jsonResp({ error: 'Payment amount or currency does not match this order.' }, 400);
          }
        }

        this.finalizeOrderPayment(order, lot, {
          reference: ref,
          channel: String(body.channel || 'Paystack Card / Transfer'),
          mode: this.env?.PAYSTACK_SECRET_KEY ? 'live' : 'sandbox',
          verifiedVia: 'callback',
        });
        return jsonResp({ order, lot: sanitizeLotForClient(lot, user.id) });
      }

      if (action === 'seller-ship') {
        if (order.sellerId !== user.id && user.role !== 'admin') {
          return jsonResp({ error: 'Only seller or admin can update hub shipment.' }, 403);
        }
        if (order.status !== 'paid') return jsonResp({ error: 'Order is not paid yet.' }, 400);
        const tracking =
          String(body.trackingNumber || '').trim() ||
          `OCT-IN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
        order.sellerInboundTracking = tracking;
        order.deliveryStage = 'seller_shipped_to_hub';
        if (!Array.isArray(order.messages)) order.messages = [];
        order.messages.push({
          id: `om-${crypto.randomUUID().slice(0, 8)}`,
          senderId: user.id,
          senderName: user.name,
          senderRole: user.role === 'admin' ? 'admin' : 'seller',
          text: `Shipped piece to Oction Logistics Hub. Inbound tracking: ${tracking}`,
          timestamp: Date.now(),
        });
        this.saveState();
        this.broadcast('order_updated', { order });
        return jsonResp({ order });
      }

      if (action === 'messages') {
        const isParticipant = order.buyerId === user.id || order.sellerId === user.id || user.role === 'admin';
        if (!isParticipant) return jsonResp({ error: 'Not authorized.' }, 403);
        const cleanText = String(body.text || '').trim().slice(0, 320);
        if (!cleanText) return jsonResp({ error: 'Message cannot be empty.' }, 400);
        if (!Array.isArray(order.messages)) order.messages = [];
        const msg = {
          id: `om-${crypto.randomUUID().slice(0, 8)}`,
          senderId: user.id,
          senderName: user.name,
          senderRole: user.role === 'admin' ? 'admin' : order.buyerId === user.id ? 'buyer' : 'seller',
          text: cleanText,
          timestamp: Date.now(),
        };
        order.messages.push(msg);
        this.saveState();
        this.broadcast('order_updated', { order });
        return jsonResp({ message: msg, order }, 201);
      }
    }

    // ---- ADMIN ROUTES ----
    if (pathname.startsWith('/api/admin/')) {
      if (!user || user.role !== 'admin') return jsonResp({ error: 'Admin access required.' }, 403);

      if (method === 'GET' && pathname === '/api/admin/overview') {
        const paidOrders = db.orders.filter((o) => o.status === 'paid');
        return jsonResp({
          stats: {
            totalGmv: paidOrders.reduce((s, o) => s + (o.subtotalUsd || 0), 0),
            platformRevenue: paidOrders.reduce((s, o) => s + (o.platformRevenueUsd || 0), 0),
            pendingPayouts: paidOrders.filter((o) => o.payoutStatus !== 'released').reduce((s, o) => s + (o.sellerPayoutUsd || 0), 0),
            releasedPayouts: paidOrders.filter((o) => o.payoutStatus === 'released').reduce((s, o) => s + (o.sellerPayoutUsd || 0), 0),
            totalUsers: db.users.length,
            totalBids: db.lots.reduce((sum, l) => sum + (l.bids?.length || 0), 0),
            activeLots: db.lots.filter((l) => l.status === 'live').length,
            soldLots: db.lots.filter((l) => l.status === 'sold').length,
            unsoldLots: db.lots.filter((l) => l.status === 'unsold').length,
          },
          settings: {
            commissionPercent: db.settings?.commissionPercent ?? 10,
            hubAddress: db.settings?.hubAddress || PLATFORM_HUB_ADDRESS,
            ngnRate: db.settings?.ngnRate ?? Number(this.env?.NGN_EXCHANGE_RATE || 1600),
            gbpRate: db.settings?.gbpRate ?? 0.79,
            eurRate: db.settings?.eurRate ?? 0.92,
            paymentWindowHours: db.settings?.paymentWindowHours ?? 24,
            cryptoWallets: this.getPaymentConfig().cryptoWallets,
          },
          emailLive: Boolean(this.env?.RESEND_API_KEY),
          emailFrom: this.env?.EMAIL_FROM || 'OCTION™ <onboarding@resend.dev>',
          inboundWebhookSecretSet: Boolean(this.env?.RESEND_WEBHOOK_SECRET),
          storageMode: this.env?.UPLOADS_BUCKET ? 'r2' : 'sqlite',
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
          lots: db.lots.map((l) => sanitizeLotForClient(l, user.id)),
        });
      }

      const adminUserMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)$/);
      if (method === 'PATCH' && adminUserMatch) {
        const target = db.users.find((u) => u.id === decodeURIComponent(adminUserMatch[1]));
        if (!target) return jsonResp({ error: 'User not found.' }, 404);
        const body = await request.json().catch(() => ({}));
        if (target.id === user.id && ((body.role && body.role !== 'admin') || body.suspended === true)) {
          return jsonResp({ error: 'You cannot demote or suspend your own admin account.' }, 400);
        }
        if (body.role === 'collector' || body.role === 'creator' || body.role === 'admin') target.role = body.role;
        if (typeof body.suspended === 'boolean') target.suspended = body.suspended;
        if (typeof body.verifiedCreator === 'boolean') target.verifiedCreator = body.verifiedCreator;
        this.saveState();
        return jsonResp({ user: sanitizeUser(target) });
      }

      if (method === 'PATCH' && pathname === '/api/admin/settings') {
        const body = await request.json().catch(() => ({}));
        const curCfg = this.getPaymentConfig();
        const cur = {
          commissionPercent: db.settings?.commissionPercent ?? 10,
          hubAddress: db.settings?.hubAddress || PLATFORM_HUB_ADDRESS,
          ngnRate: db.settings?.ngnRate ?? Number(this.env?.NGN_EXCHANGE_RATE || 1600),
          gbpRate: db.settings?.gbpRate ?? 0.79,
          eurRate: db.settings?.eurRate ?? 0.92,
          paymentWindowHours: db.settings?.paymentWindowHours ?? 24,
          cryptoWallets: curCfg.cryptoWallets,
        };
        const comm = Number(body.commissionPercent);
        const ngn = Number(body.ngnRate);
        const gbp = Number(body.gbpRate);
        const eur = Number(body.eurRate);
        const winH = Number(body.paymentWindowHours);
        const cw = body.cryptoWallets || {};
        db.settings = {
          commissionPercent: Number.isFinite(comm) && comm >= 1 && comm <= 30 ? Math.round(comm) : cur.commissionPercent,
          hubAddress: body.hubAddress && String(body.hubAddress).trim() ? String(body.hubAddress).trim() : cur.hubAddress,
          ngnRate: Number.isFinite(ngn) && ngn >= 100 && ngn <= 10000 ? Math.round(ngn) : cur.ngnRate,
          gbpRate: Number.isFinite(gbp) && gbp > 0.2 && gbp < 3 ? Number(gbp.toFixed(3)) : cur.gbpRate,
          eurRate: Number.isFinite(eur) && eur > 0.2 && eur < 3 ? Number(eur.toFixed(3)) : cur.eurRate,
          paymentWindowHours: Number.isFinite(winH) && winH >= 1 && winH <= 168 ? Math.round(winH) : cur.paymentWindowHours,
          cryptoWallets: {
            evm: cw.evm && String(cw.evm).trim() ? String(cw.evm).trim() : cur.cryptoWallets.evm,
            trc20: cw.trc20 && String(cw.trc20).trim() ? String(cw.trc20).trim() : cur.cryptoWallets.trc20,
            btc: cw.btc && String(cw.btc).trim() ? String(cw.btc).trim() : cur.cryptoWallets.btc,
          },
        };
        this.saveState();
        return jsonResp({ settings: db.settings });
      }

      const adminConfirmCryptoMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)\/confirm-crypto$/);
      if (method === 'POST' && adminConfirmCryptoMatch) {
        const order = db.orders.find((o) => o.id === decodeURIComponent(adminConfirmCryptoMatch[1]));
        if (!order) return jsonResp({ error: 'Order not found.' }, 404);
        const lot = db.lots.find((l) => l.id === order.lotId);
        if (!lot) return jsonResp({ error: 'Associated drop not found.' }, 404);
        this.finalizeOrderPayment(order, lot, {
          reference: order.cryptoPayment?.txHash || order.reference,
          channel: order.paymentChannel || 'Crypto On-Chain',
          mode: 'live',
          verifiedVia: 'admin_crypto',
        });
        return jsonResp({ order, lot: sanitizeLotForClient(lot, user.id) });
      }

      const adminOrderActionMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)\/(relist|offer-runner-up)$/);
      if (method === 'POST' && adminOrderActionMatch) {
        const order = db.orders.find((o) => o.id === decodeURIComponent(adminOrderActionMatch[1]));
        const ordAction = adminOrderActionMatch[2];
        if (!order) return jsonResp({ error: 'Order not found.' }, 404);
        if (order.status === 'paid') return jsonResp({ error: 'Cannot modify a paid order.' }, 400);
        const lot = db.lots.find((l) => l.id === order.lotId);
        if (!lot) return jsonResp({ error: 'Associated drop not found.' }, 404);

        const buyer = db.users.find((u) => u.id === order.buyerId);
        if (ordAction === 'relist') {
          if (buyer) buyer.nonPaymentStrikes = (buyer.nonPaymentStrikes || 0) + 1;
          order.status = 'cancelled';
          order.deliveryStage = 'cancelled';
          order.cancelledAt = Date.now();
          order.cancelReason = 'Unpaid winner — relisted by Oction Admin';
          lot.bids = (lot.bids || []).filter((b) => b.bidderId !== order.buyerId);
          if (lot.proxyBids) delete lot.proxyBids[order.buyerId];
          lot.currentBid = lot.bids.length > 0 ? lot.bids[lot.bids.length - 1].amount : lot.startingPrice;
          lot.status = 'live';
          lot.paymentStatus = 'unpaid';
          lot.endTime = Date.now() + 24 * 60 * 60 * 1000;
          this.pushActivity({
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
          this.saveState();
          this.broadcast('reset', { time: Date.now() });
          return jsonResp({ order, lot: sanitizeLotForClient(lot, user.id) });
        }

        const remainingBids = (lot.bids || []).filter((b) => b.bidderId !== order.buyerId);
        if (remainingBids.length === 0) {
          return jsonResp({ error: 'No runner-up bidder exists on this drop. Use Relist instead.' }, 400);
        }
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
        const newOrder = this.ensurePendingOrderForWonLot(lot, runnerUp.bidderId);
        this.notifyAuctionWon(lot, newOrder);
        this.pushActivity({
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
        this.saveState();
        this.broadcast('reset', { time: Date.now() });
        return jsonResp({ cancelledOrder: order, newOrder, lot: sanitizeLotForClient(lot, user.id) });
      }

      const adminStageMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)\/stage$/);
      if (method === 'POST' && adminStageMatch) {
        const order = db.orders.find((o) => o.id === decodeURIComponent(adminStageMatch[1]));
        if (!order) return jsonResp({ error: 'Order not found.' }, 404);
        const body = await request.json().catch(() => ({}));
        if (!DELIVERY_STAGES.includes(body.stage)) return jsonResp({ error: 'Invalid stage.' }, 400);

        order.deliveryStage = body.stage;
        if (body.carrier && String(body.carrier).trim()) order.carrier = String(body.carrier).trim();
        if (body.stage === 'shipped_to_buyer') {
          order.buyerOutboundTracking =
            String(body.trackingNumber || '').trim() ||
            `OCT-DHL-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
        }
        if (body.stage === 'delivered') {
          order.payoutStatus = 'released';
          order.payoutReleasedAt = Date.now();
        }
        const stageNote =
          body.stage === 'hub_inspecting'
            ? 'Received at Oction Hub — condition & 1-of-1 verification in progress.'
            : body.stage === 'shipped_to_buyer'
              ? `Inspection passed! Packaged & dispatched via ${order.carrier}. Tracking #: ${order.buyerOutboundTracking}`
              : body.stage === 'delivered'
                ? `Confirmed delivered to buyer! Seller payout ($${order.sellerPayoutUsd.toLocaleString()} after 10% commission) released.`
                : `Order updated to stage: ${body.stage}`;

        if (!Array.isArray(order.messages)) order.messages = [];
        order.messages.push({
          id: `om-${crypto.randomUUID().slice(0, 8)}`,
          senderId: user.id,
          senderName: 'Oction Hub Admin',
          senderRole: 'admin',
          text: stageNote,
          timestamp: Date.now(),
        });
        this.saveState();
        this.broadcast('order_updated', { order });
        const appOriginStage = this.env?.APP_URL || url.origin;
        const cfgStage = this.getPaymentConfig();
        if (body.stage === 'shipped_to_buyer') {
          const buyerUser = db.users.find((u) => u.id === order.buyerId);
          if (buyerUser?.email) {
            this.ctx.waitUntil(
              this.sendOctionEmail({
                to: buyerUser.email,
                subject: `Dispatched from Oction Hub · ${order.lotNumber} (${order.buyerOutboundTracking})`,
                type: 'order_shipped_buyer',
                headline: `Your 1-of-1 Piece Is On The Way`,
                lines: [
                  `"${order.lotTitle}" passed Oction Hub authentication & condition inspection.`,
                  `Carrier: ${order.carrier} · Tracking #: ${order.buyerOutboundTracking}`,
                ],
                ctaLabel: 'Track Delivery',
                ctaUrl: `${appOriginStage}/`,
                idempotencyKey: `shipped-${order.id}-${order.buyerOutboundTracking}`,
              })
            );
          }
        }
        if (body.stage === 'delivered') {
          const sellerUser = db.users.find((u) => u.id === order.sellerId);
          if (sellerUser?.email) {
            this.ctx.waitUntil(
              this.sendOctionEmail({
                to: sellerUser.email,
                subject: `Delivered & 90% Payout Released · ${order.lotNumber}`,
                type: 'payout_released_seller',
                headline: `90% Payout Released for ${order.lotNumber}`,
                lines: [
                  `Buyer delivery for "${order.lotTitle}" is confirmed.`,
                  `Your 90% net payout of ${formatNairaDual(order.sellerPayoutUsd, cfgStage.ngnRate)} has been released by Oction Admin.`,
                ],
                ctaLabel: 'View Payouts',
                ctaUrl: `${appOriginStage}/`,
                idempotencyKey: `payout-${order.id}`,
              })
            );
          }
        }
        return jsonResp({ order });
      }

      // ---- ADMIN MARKETING DROP BROADCASTS ----
      if (method === 'POST' && pathname === '/api/admin/broadcasts') {
        const body = await request.json().catch(() => ({}));
        const subject = String(body.subject || '').trim().slice(0, 140);
        const headline = String(body.headline || subject).trim().slice(0, 140);
        const message = String(body.message || '').trim().slice(0, 3000);
        const testOnly = Boolean(body.testOnly);
        const lotId = body.lotId ? String(body.lotId).trim() : null;
        if (subject.length < 3) return jsonResp({ error: 'Enter a broadcast subject (min 3 chars).' }, 400);
        if (message.length < 5) return jsonResp({ error: 'Enter a broadcast message (min 5 chars).' }, 400);

        const appOrigin = this.env?.APP_URL || url.origin;
        const featuredLot = lotId ? db.lots.find((l) => l.id === lotId) : null;
        const ctaUrl = featuredLot ? `${appOrigin}/drop/${encodeURIComponent(featuredLot.id)}` : `${appOrigin}/`;
        const ctaLabel = featuredLot ? `Bid on ${featuredLot.lotNumber}` : 'Explore Live Floor';
        const cfgB = this.getPaymentConfig();
        const extraLines = message.split(/\n+/).map((l) => l.trim()).filter(Boolean);
        if (featuredLot) {
          extraLines.push(
            `Featured Drop: ${featuredLot.lotNumber} · ${featuredLot.title} by ${featuredLot.creator} — Current Bid: ${formatNairaDual(featuredLot.currentBid, cfgB.ngnRate)}`
          );
        }

        if (!Array.isArray(db.subscribers)) db.subscribers = [];
        if (!Array.isArray(db.broadcasts)) db.broadcasts = [];
        const broadcastId = `brd-${crypto.randomUUID().slice(0, 8)}`;

        const recipients = testOnly
          ? [{ id: user.id, email: user.email, name: user.name, unsubscribeToken: 'test-preview' }]
          : db.subscribers.filter((s) => s.subscribed !== false);

        if (recipients.length === 0) {
          return jsonResp({ error: 'No active opted-in subscribers yet. Send a Test Preview first or add subscribers.' }, 400);
        }

        let sentCount = 0;
        let failedCount = 0;
        for (const rec of recipients) {
          const unsubUrl = `${appOrigin}/api/unsubscribe?token=${encodeURIComponent(rec.unsubscribeToken || 'preview')}`;
          const res = await this.sendOctionEmail({
            to: rec.email,
            subject: testOnly ? `[TEST] ${subject}` : subject,
            type: testOnly ? 'broadcast_test' : 'drop_broadcast',
            headline,
            lines: extraLines,
            ctaLabel,
            ctaUrl,
            unsubscribeUrl: unsubUrl,
            idempotencyKey: `broadcast-${broadcastId}-${rec.id}`,
          });
          if (res.status === 'sent' || res.status === 'logged') sentCount++;
          else failedCount++;
        }

        const record = {
          id: broadcastId,
          subject,
          headline,
          message,
          dropId: featuredLot?.id || null,
          dropNumber: featuredLot?.lotNumber || null,
          recipientCount: recipients.length,
          sentCount,
          failedCount,
          testOnly,
          sentBy: user.name,
          sentAt: Date.now(),
        };
        db.broadcasts.unshift(record);
        if (db.broadcasts.length > 30) db.broadcasts.length = 30;
        this.saveState();
        return jsonResp({ broadcast: record, emailLive: Boolean(this.env?.RESEND_API_KEY) }, 201);
      }

      const adminSubDelMatch = pathname.match(/^\/api\/admin\/subscribers\/([^/]+)$/);
      if (method === 'DELETE' && adminSubDelMatch) {
        const subId = decodeURIComponent(adminSubDelMatch[1]);
        if (!Array.isArray(db.subscribers)) db.subscribers = [];
        db.subscribers = db.subscribers.filter((s) => s.id !== subId);
        this.saveState();
        return jsonResp({ ok: true });
      }

      // ---- ADMIN SUPPORT INBOX ROUTES ----
      const adminInboxReplyMatch = pathname.match(/^\/api\/admin\/inbox\/([^/]+)\/reply$/);
      if (method === 'POST' && adminInboxReplyMatch) {
        const threadId = decodeURIComponent(adminInboxReplyMatch[1]);
        if (!Array.isArray(db.supportThreads)) db.supportThreads = [];
        const thread = db.supportThreads.find((t) => t.id === threadId);
        if (!thread) return jsonResp({ error: 'Support thread not found.' }, 404);
        const body = await request.json().catch(() => ({}));
        const replyText = String(body.text || '').trim().slice(0, 3000);
        if (replyText.length < 2) return jsonResp({ error: 'Enter a reply message.' }, 400);

        const msgId = `sm-${crypto.randomUUID().slice(0, 8)}`;
        const replySubject = thread.subject.toLowerCase().startsWith('re:')
          ? thread.subject
          : `Re: ${thread.subject} [${thread.id}]`;
        const emailResult = await this.sendOctionEmail({
          to: thread.fromEmail,
          subject: replySubject,
          type: 'support_reply',
          headline: `OCTION™ Support Reply`,
          lines: replyText.split(/\n+/).map((l) => l.trim()).filter(Boolean),
          replyTo: this.env?.SUPPORT_REPLY_TO || undefined,
          idempotencyKey: `support-reply-${msgId}`,
        });

        const msg = {
          id: msgId,
          direction: 'outbound',
          senderName: `${user.name} (Oction Support)`,
          senderEmail: this.env?.EMAIL_FROM || 'OCTION™ <onboarding@resend.dev>',
          text: replyText,
          resendId: emailResult.resendId || null,
          deliveryStatus: emailResult.status,
          timestamp: Date.now(),
        };
        thread.messages.push(msg);
        thread.updatedAt = Date.now();
        this.saveState();
        return jsonResp({ thread, message: msg }, 201);
      }

      const adminInboxPatchMatch = pathname.match(/^\/api\/admin\/inbox\/([^/]+)$/);
      if (method === 'PATCH' && adminInboxPatchMatch) {
        const threadId = decodeURIComponent(adminInboxPatchMatch[1]);
        if (!Array.isArray(db.supportThreads)) db.supportThreads = [];
        const thread = db.supportThreads.find((t) => t.id === threadId);
        if (!thread) return jsonResp({ error: 'Support thread not found.' }, 404);
        const body = await request.json().catch(() => ({}));
        if (body.status === 'open' || body.status === 'resolved') {
          thread.status = body.status;
          thread.updatedAt = Date.now();
        }
        this.saveState();
        return jsonResp({ thread });
      }

      const adminLotMatch = pathname.match(/^\/api\/admin\/lots\/([^/]+)(?:\/(settle))?$/);
      if (adminLotMatch) {
        const lotId = decodeURIComponent(adminLotMatch[1]);
        const sub = adminLotMatch[2];
        const idx = db.lots.findIndex((l) => l.id === lotId);
        if (idx === -1) return jsonResp({ error: 'Lot not found.' }, 404);
        const lot = db.lots[idx];

        if (method === 'POST' && sub === 'settle') {
          if (lot.status !== 'live') return jsonResp({ error: 'Lot is already closed.' }, 400);
          const now = Date.now();
          const reserveMet =
            lot.reservePrice == null || (lot.bids.length > 0 && lot.currentBid >= lot.reservePrice);
          lot.status = lot.bids.length > 0 && reserveMet ? 'sold' : 'unsold';
          lot.endTime = now;
          const winner = lot.bids.length > 0 ? lot.bids[lot.bids.length - 1] : null;
          let order = null;
          if (lot.status === 'sold' && winner) {
            order = this.ensurePendingOrderForWonLot(lot, winner.bidderId);
            this.notifyAuctionWon(lot, order);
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
          this.pushActivity(activityEntry);
          this.saveState();
          this.broadcast('lot_settled', {
            lot: sanitizeLotForClient(lot),
            winnerId: lot.status === 'sold' ? winner?.bidderId : null,
            activity: activityEntry,
          });
          return jsonResp({ lot: sanitizeLotForClient(lot, user.id), order });
        }

        if (method === 'PATCH' && !sub) {
          const body = await request.json().catch(() => ({}));
          if (typeof body.featured === 'boolean') {
            if (body.featured) for (const l of db.lots) l.featured = false;
            lot.featured = body.featured;
          }
          if (body.status === 'live' || body.status === 'unsold' || body.status === 'sold') {
            lot.status = body.status;
          }
          if (Number.isFinite(Number(body.extendHours)) && Number(body.extendHours) > 0) {
            const base = Math.max(Date.now(), lot.endTime || Date.now());
            lot.endTime = base + Number(body.extendHours) * 60 * 60 * 1000;
            lot.status = 'live';
          }
          this.saveState();
          this.broadcast('reset', { time: Date.now() });
          return jsonResp({ lot: sanitizeLotForClient(lot, user.id) });
        }

        if (method === 'DELETE' && !sub) {
          db.lots.splice(idx, 1);
          this.saveState();
          this.broadcast('reset', { time: Date.now() });
          return jsonResp({ ok: true });
        }
      }
    }

    return jsonResp({ error: 'Not found.' }, 404);
  }
}

const ASSET_REF = '9c4902b15755d0e0880c03776a0dc9d018d7ceb0';
const ASSET_ORIGINS = [
  `https://cdn.jsdelivr.net/gh/ckopop/raw1-auction@${ASSET_REF}/edge-dist`,
  `https://raw.githubusercontent.com/ckopop/raw1-auction/${ASSET_REF}/edge-dist`,
];

function guessContentType(pathname) {
  if (pathname.endsWith('.html')) return 'text/html; charset=utf-8';
  if (pathname.endsWith('.js')) return 'application/javascript; charset=utf-8';
  if (pathname.endsWith('.css')) return 'text/css; charset=utf-8';
  if (pathname.endsWith('.svg')) return 'image/svg+xml';
  if (pathname.endsWith('.png')) return 'image/png';
  if (pathname.endsWith('.jpg') || pathname.endsWith('.jpeg')) return 'image/jpeg';
  if (pathname.endsWith('.webp')) return 'image/webp';
  return 'application/octet-stream';
}

async function serveEdgeAsset(request, ctx) {
  const url = new URL(request.url);
  let assetPath = url.pathname === '/' ? '/index.html' : url.pathname;
  if (!assetPath.includes('.')) assetPath = '/index.html';

  const cache = caches.default;
  const cacheKey = new Request(`https://oction-assets.internal/${ASSET_REF}${assetPath}`, {
    method: 'GET',
  });
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  for (const base of ASSET_ORIGINS) {
    try {
      const upstream = await fetch(`${base}${assetPath}`);
      if (upstream.ok) {
        const isHtml = assetPath.endsWith('.html');
        const headers = new Headers({
          'Content-Type': guessContentType(assetPath),
          'Cache-Control': isHtml
            ? 'public, max-age=300'
            : 'public, max-age=31536000, immutable',
        });
        const resp = new Response(upstream.body, { status: 200, headers });
        ctx.waitUntil(cache.put(cacheKey, resp.clone()));
        return resp;
      }
    } catch {
      // try next origin
    }
  }

  return new Response('Asset not found', { status: 404 });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/')) {
      const stub = env.OCTION_HUB.getByName('main');
      return stub.fetch(request);
    }
    return serveEdgeAsset(request, ctx);
  },
};
