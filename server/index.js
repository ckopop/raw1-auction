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
  executeBuyNow,
  getMinIncrement,
  getNextMinimumBid,
  sanitizeLotForClient,
} from './biddingEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const PUBLIC_LOTS_DIR = path.join(ROOT_DIR, 'client', 'public');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const app = express();
const PORT = Number(process.env.PORT || 4000);

app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));
if (fs.existsSync(PUBLIC_LOTS_DIR)) {
  app.use(express.static(PUBLIC_LOTS_DIR));
}

// Configure multer for real image uploads during piece consignment
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '.png').toLowerCase() || '.png';
    const safeExt = ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext) ? ext : '.png';
    cb(null, `piece-${Date.now()}-${crypto.randomUUID().slice(0, 6)}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files (PNG, JPG, WebP) are supported.'));
    }
  },
});

// ---- Server-Sent Events (SSE) for real-time bidding ----
const sseClients = new Set();

function broadcast(eventName, payload) {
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
  // Sometimes rival places a bold +1 step jump
  const jump = Math.random() < 0.28 ? inc : 0;
  const amount = nextMin + jump;

  // Keep rival bids below Buy Now price so they don't accidentally surpass it
  if (lot.buyNowPrice && amount >= lot.buyNowPrice) {
    return null;
  }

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
    message: `${lastBid.paddle} (${lastBid.bidderName}) bid $${lastBid.amount.toLocaleString()} on ${lot.lotNumber} · ${lot.title}`,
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

      // Occasionally drop realistic street-crowd chat hype on a live lot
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
            ? `SOLD! ${lot.lotNumber} · ${lot.title} hammered at $${lot.currentBid.toLocaleString()} to ${winner.paddle}`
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

// ---- REST API Routes ----

app.get('/api/meta', (_req, res) => {
  res.json({
    categories: CATEGORIES,
    liveFloorEnabled,
    serverTime: Date.now(),
  });
});

app.get('/api/lots', (req, res) => {
  const db = getDb();
  const { category, status, q, sort, collectorId } = req.query;
  const cid = typeof collectorId === 'string' ? collectorId : '';

  let list = db.lots.map((l) => sanitizeLotForClient(l, cid));

  if (category && category !== 'All') {
    list = list.filter((l) => l.category === category);
  }

  if (status === 'live') {
    list = list.filter((l) => l.status === 'live');
  } else if (status === 'ending-soon') {
    const twoHours = 2 * 60 * 60 * 1000;
    list = list.filter((l) => l.status === 'live' && l.endTime - Date.now() <= twoHours);
  } else if (status === 'buy-now') {
    list = list.filter((l) => l.status === 'live' && l.buyNowPrice != null);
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
    // Curated default: featured first, then live ending soonest, then archive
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
  const cid = typeof req.query.collectorId === 'string' ? req.query.collectorId : '';
  res.json({ lot: sanitizeLotForClient(lot, cid), serverTime: Date.now() });
});

app.post('/api/lots', upload.single('image'), (req, res) => {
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

  const buyNowRaw = body.buyNowPrice ? Math.round(Number(body.buyNowPrice)) : null;
  const buyNowPrice =
    buyNowRaw && Number.isFinite(buyNowRaw) && buyNowRaw > startingPrice
      ? buyNowRaw
      : null;

  const durationMinutes = Math.max(
    5,
    Math.min(10080, Math.round(Number(body.durationMinutes || 180)))
  );

  let imageUrl = '/lots/street-jacket.svg';
  if (req.file) {
    imageUrl = `/uploads/${req.file.filename}`;
  } else if (body.imageUrl && typeof body.imageUrl === 'string' && body.imageUrl.trim()) {
    imageUrl = body.imageUrl.trim();
  }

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
    event: `Verified & dropped directly on RAW1 // 1OF1 Floor (${body.consignorName || 'Independent Creator'})`,
  });

  const newLot = {
    id: `lot-${padded}-${crypto.randomUUID().slice(0, 4)}`,
    lotNumber: `DROP ${padded}`,
    title,
    creator,
    origin: String(body.origin || 'East London / Lagos').trim(),
    year: String(body.year || '2026').trim(),
    category,
    edition: String(body.edition || '1 OF 1 — NO COPIES').trim(),
    imageUrl,
    featured: false,
    description:
      String(body.description || '').trim() ||
      'A raw one-of-one piece verified for uniqueness and dropped live on the RAW1 street auction floor.',
    materials: String(body.materials || 'Custom hand-worked materials').trim(),
    dimensions: String(body.dimensions || '1-of-1 custom sizing').trim(),
    condition: String(body.condition || 'DS / Fresh Off Studio Wall').trim(),
    certificateId: `RAW1-2026-NEW-${padded}`,
    provenance: provenanceList,
    shippingNote:
      String(body.shippingNote || '').trim() ||
      'Ships worldwide in custom archive packaging with 1/1 Authenticity Tag.',
    startingPrice,
    currentBid: startingPrice,
    reservePrice,
    buyNowPrice,
    startTime: now,
    endTime: now + durationMinutes * 60 * 1000,
    extensionsCount: 0,
    status: 'live',
    consignorId: String(body.consignorId || 'collector-you'),
    consignorName: String(body.consignorName || 'Private Collector'),
    watchers: [String(body.consignorId || 'collector-you')],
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

  const sanitized = sanitizeLotForClient(newLot, newLot.consignorId);
  broadcast('lot_created', { lot: sanitized, activity: activityEntry });

  res.status(201).json({ lot: sanitized });
});

app.post('/api/lots/:id/bids', (req, res) => {
  const db = getDb();
  const lot = db.lots.find((l) => l.id === req.params.id);
  if (!lot) return res.status(404).json({ error: 'Lot not found.' });

  const { bidderId, bidderName, paddle, amount, mode } = req.body || {};
  if (!bidderId || !bidderName || !paddle) {
    return res.status(400).json({ error: 'Missing collector paddle details.' });
  }

  const result = executeBid(lot, {
    bidderId: String(bidderId),
    bidderName: String(bidderName),
    paddle: String(paddle),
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
      message: `${lastBid.paddle} (${lastBid.bidderName}) bid $${lastBid.amount.toLocaleString()} on ${lot.lotNumber} · ${lot.title}`,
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
    lot: sanitizeLotForClient(lot, String(bidderId)),
    extended: result.extended,
    callerWonLead: result.callerWonLead ?? true,
    statusMessage: result.statusMessage,
  });
});

app.post('/api/lots/:id/buy-now', (req, res) => {
  const db = getDb();
  const lot = db.lots.find((l) => l.id === req.params.id);
  if (!lot) return res.status(404).json({ error: 'Lot not found.' });

  const { bidderId, bidderName, paddle } = req.body || {};
  if (!bidderId || !bidderName || !paddle) {
    return res.status(400).json({ error: 'Missing collector paddle details.' });
  }

  const result = executeBuyNow(lot, {
    bidderId: String(bidderId),
    bidderName: String(bidderName),
    paddle: String(paddle),
  });

  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }

  const activityEntry = {
    id: `act-${crypto.randomUUID().slice(0, 8)}`,
    type: 'settled',
    lotId: lot.id,
    lotNumber: lot.lotNumber,
    lotTitle: lot.title,
    paddle: String(paddle),
    bidderName: String(bidderName),
    amount: lot.currentBid,
    message: `SOLD (Buy Now)! ${lot.lotNumber} · ${lot.title} acquired by ${paddle} for $${lot.currentBid.toLocaleString()}`,
    timestamp: Date.now(),
  };
  pushActivity(activityEntry);
  saveDb();

  broadcast('lot_settled', {
    lot: sanitizeLotForClient(lot),
    winnerId: String(bidderId),
    outbidUserIds: result.outbidUserIds,
    activity: activityEntry,
  });

  res.json({
    lot: sanitizeLotForClient(lot, String(bidderId)),
    statusMessage: result.statusMessage,
  });
});

app.post('/api/lots/:id/watch', (req, res) => {
  const db = getDb();
  const lot = db.lots.find((l) => l.id === req.params.id);
  if (!lot) return res.status(404).json({ error: 'Lot not found.' });

  const collectorId = String(req.body?.collectorId || '');
  if (!collectorId) return res.status(400).json({ error: 'collectorId is required.' });

  if (!Array.isArray(lot.watchers)) lot.watchers = [];
  const idx = lot.watchers.indexOf(collectorId);
  if (idx >= 0) {
    lot.watchers.splice(idx, 1);
  } else {
    lot.watchers.push(collectorId);
  }
  saveDb();

  res.json({ lot: sanitizeLotForClient(lot, collectorId) });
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

  const cid = String(req.body?.collectorId || '');
  res.json({
    lot: sanitizeLotForClient(lot, cid),
    rival: outcome.rival,
    extended: outcome.result.extended,
  });
});

app.post('/api/lots/:id/chat', (req, res) => {
  const db = getDb();
  const lot = db.lots.find((l) => l.id === req.params.id);
  if (!lot) return res.status(404).json({ error: 'Lot not found.' });

  const { senderId, senderName, paddle, text } = req.body || {};
  const cleanText = String(text || '').trim().slice(0, 240);
  if (!cleanText) {
    return res.status(400).json({ error: 'Message cannot be empty.' });
  }

  if (!Array.isArray(lot.comments)) lot.comments = [];
  const comment = {
    id: `c-${crypto.randomUUID().slice(0, 8)}`,
    senderId: String(senderId || 'guest'),
    senderName: String(senderName || '@guest'),
    paddle: String(paddle || '#000'),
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
    paddle: String(req.body?.paddle || '#000'),
    senderName: String(req.body?.senderName || '@collector'),
  };

  broadcast('reaction', payload);
  res.json(payload);
});

app.get('/api/activity', (_req, res) => {
  const db = getDb();
  res.json({ activity: db.activity.slice(0, 30) });
});

app.post('/api/floor-mode', (req, res) => {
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

app.post('/api/reset-demo', (_req, res) => {
  const fresh = resetDb();
  broadcast('reset', { time: Date.now() });
  res.json({ ok: true, count: fresh.lots.length });
});

// Serve built frontend in production mode
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

// Multer & general error handler
app.use((err, _req, res, _next) => {
  res.status(400).json({ error: err?.message || 'Unexpected server error.' });
});

app.listen(PORT, '127.0.0.1', () => {
  getDb();
  console.log(`RAW1™ 1OF1 Auction API listening on http://127.0.0.1:${PORT}`);
});
