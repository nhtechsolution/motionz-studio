// MotionZ Pro — SQLite data layer.
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'motionz.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  role TEXT NOT NULL DEFAULT 'user',
  email_verified INTEGER NOT NULL DEFAULT 0,
  email_verified_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS plans (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT 'free',
  activated_at INTEGER,
  order_id TEXT,
  source TEXT,
  expires_at INTEGER
);

CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  label TEXT,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER,
  UNIQUE (user_id, device_id)
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  email TEXT NOT NULL,
  method TEXT NOT NULL,
  phone TEXT NOT NULL,
  txn TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 899,
  status TEXT NOT NULL DEFAULT 'pending',
  device_id TEXT,
  verified_at INTEGER,
  verified_by TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS quota (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, date)
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS brand_kits (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  logo TEXT,
  accent TEXT,
  font TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS email_codes (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'login',
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS serial_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL UNIQUE,
  plan TEXT NOT NULL DEFAULT 'lifetime',
  max_devices INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'unused',
  note TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  bound_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  bound_device_id TEXT,
  bound_at INTEGER,
  activated_at INTEGER
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS device_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id TEXT,
  action TEXT NOT NULL,
  meta TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT,
  action TEXT NOT NULL,
  target TEXT,
  meta TEXT,
  created_at INTEGER NOT NULL
);
`);

/* ---------- migrations for older databases ---------- */
function ensureColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}
ensureColumn('users', 'role', "TEXT NOT NULL DEFAULT 'user'");
ensureColumn('users', 'email_verified', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'email_verified_at', 'INTEGER');
ensureColumn('plans', 'source', 'TEXT');
ensureColumn('plans', 'expires_at', 'INTEGER');
ensureColumn('devices', 'label', 'TEXT');
ensureColumn('devices', 'last_seen_at', 'INTEGER');
ensureColumn('orders', 'device_id', 'TEXT');
ensureColumn('orders', 'verified_at', 'INTEGER');
ensureColumn('orders', 'verified_by', 'TEXT');

const MAX_DEVICES = 2;
const PLAN_PRICE = 899;

function now() { return Date.now(); }

/* ---------- emails: Gmail only ---------- */
// Normalizes Gmail: lowercase, strips +tag and dots in the local part so one inbox = one account.
// Returns '' for any non-Gmail address (temp/disposable domains are rejected too).
export function normalizeEmail(email) {
  const raw = String(email || '').trim().toLowerCase();
  const m = raw.match(/^([a-z0-9][a-z0-9._%+-]{0,62}[a-z0-9])@(gmail\.com|googlemail\.com)$/);
  if (!m) return '';
  const local = m[1].split('+')[0].replace(/\./g, '');
  if (local.length < 3) return '';
  return local + '@gmail.com';
}
export function isGmail(email) { return !!normalizeEmail(email); }

export function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/* ---------- users ---------- */
function getUserByEmail(email) {
  return db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).toLowerCase());
}

function getOrCreateUser(email) {
  const clean = normalizeEmail(email) || String(email || '').trim().toLowerCase();
  const ownerEmail = normalizeEmail(process.env.OWNER_EMAIL || '');
  const isOwner = !!ownerEmail && clean === ownerEmail;
  let u = getUserByEmail(clean);
  if (!u) {
    const t = now();
    const info = db.prepare('INSERT INTO users (email, name, role, created_at, updated_at) VALUES (?,?,?,?,?)').run(
      clean, clean.split('@')[0], isOwner ? 'owner' : 'user', t, t
    );
    db.prepare('INSERT INTO plans (user_id, plan) VALUES (?, ?)').run(info.lastInsertRowid, 'free');
    u = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  } else if (isOwner && u.role !== 'owner') {
    db.prepare('UPDATE users SET role = ?, updated_at = ? WHERE id = ?').run('owner', now(), u.id);
    u = db.prepare('SELECT * FROM users WHERE id = ?').get(u.id);
  }
  return u;
}

function promoteOwner() {
  const ownerEmail = normalizeEmail(process.env.OWNER_EMAIL || '');
  if (!ownerEmail) return;
  const u = getUserByEmail(ownerEmail);
  if (u && u.role !== 'owner') db.prepare("UPDATE users SET role = 'owner', updated_at = ? WHERE id = ?").run(now(), u.id);
}

function getPlanRecord(userId) {
  return db.prepare('SELECT * FROM plans WHERE user_id = ?').get(userId);
}

/* ---------- devices ---------- */
function getDevices(userId) {
  return db.prepare('SELECT device_id FROM devices WHERE user_id = ? ORDER BY created_at').all(userId).map((r) => r.device_id);
}

function getDevicesMeta(userId) {
  return db.prepare('SELECT device_id, label, created_at, last_seen_at FROM devices WHERE user_id = ? ORDER BY created_at').all(userId).map((d) => ({
    id: d.device_id,
    label: d.label || 'ডিভাইস',
    createdAt: d.created_at,
    lastSeenAt: d.last_seen_at || d.created_at,
  }));
}

function addDevice(userId, deviceId, label) {
  const existing = db.prepare('SELECT 1 FROM devices WHERE user_id = ? AND device_id = ?').get(userId, deviceId);
  if (existing) {
    db.prepare('UPDATE devices SET last_seen_at = ? WHERE user_id = ? AND device_id = ?').run(now(), userId, deviceId);
    return { ok: true, reason: 'already' };
  }
  const count = db.prepare('SELECT COUNT(*) AS c FROM devices WHERE user_id = ?').get(userId).c;
  if (count >= MAX_DEVICES) return { ok: false, reason: 'device_limit' };
  db.prepare('INSERT INTO devices (user_id, device_id, label, created_at, last_seen_at) VALUES (?,?,?,?,?)').run(
    userId, deviceId, label || null, now(), now()
  );
  return { ok: true, reason: 'added' };
}

function touchDevice(userId, deviceId) {
  try { db.prepare('UPDATE devices SET last_seen_at = ? WHERE user_id = ? AND device_id = ?').run(now(), userId, deviceId); } catch { /* ignore */ }
}

function logDeviceEvent(userId, deviceId, action, meta = null) {
  db.prepare('INSERT INTO device_events (user_id, device_id, action, meta, created_at) VALUES (?,?,?,?,?)').run(
    userId, deviceId || null, action, meta ? JSON.stringify(meta) : null, now()
  );
}

function countDeviceEvents(userId, action, sinceMs) {
  return db.prepare('SELECT COUNT(*) AS c FROM device_events WHERE user_id = ? AND action = ? AND created_at >= ?').get(userId, action, sinceMs).c;
}

/* ---------- quota ---------- */
function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function getQuotaCount(userId) {
  const row = db.prepare('SELECT count FROM quota WHERE user_id = ? AND date = ?').get(userId, todayKey());
  return row ? row.count : 0;
}

function incQuota(userId) {
  const date = todayKey();
  const existing = db.prepare('SELECT count FROM quota WHERE user_id = ? AND date = ?').get(userId, date);
  if (existing) db.prepare('UPDATE quota SET count = count + 1 WHERE user_id = ? AND date = ?').run(userId, date);
  else db.prepare('INSERT INTO quota (user_id, date, count) VALUES (?,?,1)').run(userId, date);
}

/* ---------- sessions ---------- */
function createSession(userId, deviceId) {
  const token = 'ses_' + crypto.randomBytes(24).toString('hex');
  const t = now();
  const expires = t + 1000 * 60 * 60 * 24 * 30;
  db.prepare('INSERT INTO sessions (token, user_id, device_id, created_at, expires_at) VALUES (?,?,?,?,?)').run(token, userId, deviceId || null, t, expires);
  return token;
}

function getSession(token) {
  if (!token) return null;
  const s = db.prepare('SELECT * FROM sessions WHERE token = ?').get(token);
  if (!s) return null;
  if (s.expires_at < now()) { db.prepare('DELETE FROM sessions WHERE token = ?').run(token); return null; }
  return s;
}

function deleteSession(token) {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

function authFromReq(req) {
  const h = req.headers['authorization'] || '';
  const m = h.match(/^Bearer\s+(.+)$/i);
  const token = m ? m[1] : (req.headers['x-auth-token'] || null);
  const s = getSession(token);
  if (!s) return { token: null, session: null, user: null };
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(s.user_id);
  return { token, session: s, user };
}

/* ---------- entitlement ---------- */
function getEntitlement(user, deviceId) {
  if (!user) {
    return { entitled: false, plan: 'guest', deviceOk: true, devices: [], devicesMeta: [], activatedAt: null, orderId: null, source: null, role: 'guest' };
  }
  const p = getPlanRecord(user.id);
  let planName = p ? p.plan : 'free';
  const source = p ? p.source : null;
  const orderId = p ? p.order_id : null;
  const activatedAt = p ? p.activated_at : null;
  if (planName !== 'free' && p && p.expires_at && p.expires_at < now()) planName = 'free';
  const devices = getDevices(user.id);
  const devicesMeta = getDevicesMeta(user.id);
  const base = { plan: planName, devices, devicesMeta, activatedAt, orderId, source, role: user.role || 'user' };
  // Owner has full access, independent of plan row.
  if (user.role === 'owner') return Object.assign(base, { plan: 'lifetime', deviceOk: true, entitled: true });
  if (planName === 'free') return Object.assign(base, { deviceOk: true, entitled: false });

  // Serial-key plan: a single-device key only works on the bound device.
  if (source === 'key' && orderId && String(orderId).startsWith('key:')) {
    const k = db.prepare('SELECT * FROM serial_keys WHERE id = ?').get(Number(String(orderId).slice(4)));
    if (k && k.status !== 'revoked' && Number(k.max_devices) === 1) {
      const deviceOk = !!deviceId && deviceId === k.bound_device_id;
      return Object.assign(base, { deviceOk, entitled: deviceOk });
    }
  }
  const deviceOk = !!deviceId && devices.includes(deviceId);
  return Object.assign(base, { deviceOk, entitled: deviceOk });
}

/* ---------- email OTP ---------- */
function hashCode(code) { return crypto.createHash('sha256').update(String(code)).digest('hex'); }

function saveEmailCode(email, code, purpose = 'login', ttlMs = 10 * 60 * 1000) {
  const t = now();
  db.prepare(`INSERT INTO email_codes (email, code_hash, purpose, attempts, created_at, expires_at) VALUES (?,?,?,0,?,?)
    ON CONFLICT(email) DO UPDATE SET code_hash=excluded.code_hash, purpose=excluded.purpose, attempts=0, created_at=excluded.created_at, expires_at=excluded.expires_at`)
    .run(email, hashCode(code), purpose, t, t + ttlMs);
}

function getLastCodeAge(email) {
  const r = db.prepare('SELECT created_at FROM email_codes WHERE email = ?').get(email);
  return r ? now() - r.created_at : Infinity;
}

function verifyEmailCode(email, code) {
  const row = db.prepare('SELECT * FROM email_codes WHERE email = ?').get(email);
  if (!row) return { ok: false, error: 'কোড পাওয়া যায়নি। আগে কোড পাঠাও।' };
  if (row.expires_at < now()) { db.prepare('DELETE FROM email_codes WHERE email = ?').run(email); return { ok: false, error: 'কোডের সময় শেষ। আবার কোড পাঠাও।' }; }
  if (row.attempts >= 5) { db.prepare('DELETE FROM email_codes WHERE email = ?').run(email); return { ok: false, error: 'অনেকবার ভুল হয়েছে। আবার কোড পাঠাও।' }; }
  const ok = safeEqual(row.code_hash, hashCode(code));
  if (!ok) {
    db.prepare('UPDATE email_codes SET attempts = attempts + 1 WHERE email = ?').run(email);
    return { ok: false, error: 'কোড ভুল।' };
  }
  db.prepare('DELETE FROM email_codes WHERE email = ?').run(email);
  return { ok: true };
}

/* ---------- serial keys ---------- */
const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateKeyString() {
  const part = () => Array.from({ length: 4 }, () => KEY_ALPHABET[crypto.randomInt(KEY_ALPHABET.length)]).join('');
  return `MZP-${part()}-${part()}-${part()}-${part()}`;
}

function createSerialKeys({ count = 1, maxDevices = 1, note = null, expiresAt = null, createdBy = 'admin' } = {}) {
  const out = [];
  const insert = db.prepare('INSERT INTO serial_keys (key, plan, max_devices, status, note, created_by, created_at, expires_at) VALUES (?,?,?,?,?,?,?,?)');
  const run = db.transaction(() => {
    for (let i = 0; i < count; i++) {
      let key = '';
      for (let tries = 0; tries < 8; tries++) {
        key = generateKeyString();
        const exists = db.prepare('SELECT 1 FROM serial_keys WHERE key = ?').get(key);
        if (!exists) break;
      }
      const info = insert.run(key, 'lifetime', maxDevices, 'unused', note, createdBy, now(), expiresAt);
      out.push({ id: Number(info.lastInsertRowid), key, plan: 'lifetime', maxDevices, status: 'unused', note, expiresAt });
    }
  });
  run();
  return out;
}

function normalizeSerialKey(v) {
  return String(v || '').trim().toUpperCase().replace(/\s+/g, '');
}

/* ---------- audit ---------- */
function audit(actor, action, target = null, meta = null) {
  try {
    db.prepare('INSERT INTO audit_log (actor, action, target, meta, created_at) VALUES (?,?,?,?,?)').run(
      String(actor || 'system'), action, target == null ? null : String(target), meta ? JSON.stringify(meta) : null, now()
    );
  } catch { /* ignore */ }
}

export {
  db, MAX_DEVICES, PLAN_PRICE, now,
  getUserByEmail, getOrCreateUser, promoteOwner, getPlanRecord,
  getDevices, getDevicesMeta, addDevice, touchDevice,
  logDeviceEvent, countDeviceEvents,
  todayKey, getQuotaCount, incQuota,
  createSession, getSession, deleteSession, authFromReq,
  getEntitlement,
  saveEmailCode, getLastCodeAge, verifyEmailCode,
  createSerialKeys, normalizeSerialKey,
  audit,
};
