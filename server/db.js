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
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS plans (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT 'free',
  activated_at INTEGER,
  order_id TEXT
);

CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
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
`);

const MAX_DEVICES = 2;
const PLAN_PRICE = 899;

function now() { return Date.now(); }

function getUserByEmail(email) {
  return db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).toLowerCase());
}

function getOrCreateUser(email) {
  const clean = String(email || '').trim().toLowerCase();
  let u = getUserByEmail(clean);
  if (!u) {
    const t = now();
    const info = db.prepare('INSERT INTO users (email, name, created_at, updated_at) VALUES (?,?,?,?)').run(clean, clean.split('@')[0], t, t);
    u = { id: info.lastInsertRowid, email: clean, name: clean.split('@')[0], created_at: t, updated_at: t };
    db.prepare('INSERT INTO plans (user_id, plan) VALUES (?, ?)').run(u.id, 'free');
  }
  return u;
}

function getPlanRecord(userId) {
  return db.prepare('SELECT * FROM plans WHERE user_id = ?').get(userId);
}

function getDevices(userId) {
  return db.prepare('SELECT device_id FROM devices WHERE user_id = ? ORDER BY created_at').all(userId).map((r) => r.device_id);
}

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
  if (existing) {
    db.prepare('UPDATE quota SET count = count + 1 WHERE user_id = ? AND date = ?').run(userId, date);
  } else {
    db.prepare('INSERT INTO quota (user_id, date, count) VALUES (?,?,1)').run(userId, date);
  }
}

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

function getEntitlement(user, deviceId) {
  if (!user) return { entitled: false, plan: 'guest', deviceOk: true, devices: [], activatedAt: null, orderId: null };
  const plan = getPlanRecord(user.id);
  const planName = plan ? plan.plan : 'free';
  const devices = getDevices(user.id);
  if (planName !== 'lifetime') return { entitled: false, plan: planName, deviceOk: true, devices, activatedAt: plan && plan.activated_at, orderId: plan && plan.order_id };
  const deviceOk = !deviceId || devices.includes(deviceId);
  return { entitled: deviceOk, plan: planName, deviceOk, devices, activatedAt: plan && plan.activated_at, orderId: plan && plan.order_id };
}

export {
  db, MAX_DEVICES, PLAN_PRICE, now,
  getUserByEmail, getOrCreateUser, getPlanRecord, getDevices,
  todayKey, getQuotaCount, incQuota,
  createSession, getSession, deleteSession, authFromReq,
  getEntitlement,
};
