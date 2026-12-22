import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSeedData } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

let db = null;

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadDb() {
  ensureDir();
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.lots) && parsed.lots.length > 0) {
        db = parsed;
        return db;
      }
    } catch (err) {
      console.error('Failed to read db.json, reseeding:', err.message);
    }
  }
  db = createSeedData();
  saveDb();
  return db;
}

export function getDb() {
  if (!db) return loadDb();
  return db;
}

export function saveDb() {
  ensureDir();
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

export function resetDb() {
  db = createSeedData();
  saveDb();
  return db;
}

export function pushActivity(entry) {
  const store = getDb();
  store.activity.unshift(entry);
  if (store.activity.length > 60) {
    store.activity.length = 60;
  }
}
