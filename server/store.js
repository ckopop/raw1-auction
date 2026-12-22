import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSeedData } from './seed.js';
import { createSeedUsers } from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

let db = null;

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function hydrateCollections(store) {
  let dirty = false;
  if (!Array.isArray(store.users) || store.users.length === 0) {
    store.users = createSeedUsers();
    dirty = true;
  }
  if (!Array.isArray(store.orders)) {
    store.orders = [];
    dirty = true;
  }
  return dirty;
}

export function loadDb() {
  ensureDir();
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.lots) && parsed.lots.length > 0) {
        db = parsed;
        if (hydrateCollections(db)) saveDb();
        return db;
      }
    } catch (err) {
      console.error('Failed to read db.json, reseeding:', err.message);
    }
  }
  db = {
    ...createSeedData(),
    users: createSeedUsers(),
    orders: [],
  };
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
  const existingUsers = db?.users && db.users.length > 0 ? db.users : createSeedUsers();
  db = {
    ...createSeedData(),
    users: existingUsers,
    orders: [],
  };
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
