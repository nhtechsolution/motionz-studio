import express from 'express';
import { db, authFromReq, getEntitlement, todayKey } from '../db.js';
import { cleanDeviceId } from '../util.js';

const router = express.Router();

function deviceForReq(req, res) {
  const { user, session } = authFromReq(req);
  if (!user) {
    res.status(401).json({ ok: false, error: 'আগে লগইন করো।' });
    return null;
  }
  const given = cleanDeviceId(req.body && req.body.deviceId) || cleanDeviceId(req.query.deviceId);
  if (session && session.device_id && given && session.device_id !== given) {
    res.status(403).json({ ok: false, reason: 'device_mismatch', error: 'ডিভাইস মিলছে না। আবার লগইন করো।' });
    return null;
  }
  const deviceId = (session && session.device_id) || given || null;
  return { user, deviceId };
}

function lockedMessage(ent) {
  return ent && ent.source === 'key'
    ? 'এই সিরিয়াল কী শুধু যে পিসিতে চালু হয়েছে সেখানেই কাজ করে।'
    : 'এই ডিভাইসে প্ল্যান চালু নয় (২ ডিভাইস লিমিট)।';
}

router.get('/', (req, res) => {
  const ctx = deviceForReq(req, res);
  if (!ctx) return;
  const { user, deviceId } = ctx;
  const ent = getEntitlement(user, deviceId);
  if (ent.entitled) return res.json({ ok: true, canExport: true, reason: 'lifetime', count: 0, limit: null });
  if (ent.plan === 'lifetime' && !ent.deviceOk) {
    return res.json({ ok: true, canExport: false, reason: 'device_limit', message: lockedMessage(ent), count: 0, limit: null });
  }
  const key = todayKey();
  const row = db.prepare('SELECT count FROM quota WHERE user_id = ? AND date = ?').get(user.id, key);
  const count = row ? row.count : 0;
  res.json({ ok: true, canExport: count < 1, reason: count < 1 ? 'free' : 'daily_limit', count, limit: 1 });
});

router.post('/export', (req, res) => {
  const ctx = deviceForReq(req, res);
  if (!ctx) return;
  const { user, deviceId } = ctx;
  const ent = getEntitlement(user, deviceId);
  if (ent.plan === 'lifetime' && !ent.deviceOk) {
    return res.status(403).json({ ok: false, reason: 'device_limit', message: lockedMessage(ent) });
  }
  if (ent.entitled) return res.json({ ok: true, reason: 'lifetime' });

  const dateKey = todayKey();
  const row = db.prepare('SELECT count FROM quota WHERE user_id = ? AND date = ?').get(user.id, dateKey);
  const count = row ? row.count : 0;
  if (count >= 1) {
    return res.status(429).json({ ok: false, reason: 'daily_limit', message: 'ফ্রি প্ল্যানে প্রতিদিন ১টা ভিডিও।' });
  }
  if (row) db.prepare('UPDATE quota SET count = count + 1 WHERE user_id = ? AND date = ?').run(user.id, dateKey);
  else db.prepare('INSERT INTO quota (user_id, date, count) VALUES (?,?,1)').run(user.id, dateKey);
  res.json({ ok: true, reason: 'free' });
});

export default router;
