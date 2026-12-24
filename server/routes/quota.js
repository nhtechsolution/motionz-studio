import express from 'express';
import { db, authFromReq, getEntitlement } from '../db.js';

const router = express.Router();

router.get('/', (req, res) => {
  const { user } = authFromReq(req);
  if (!user) return res.status(401).json({ ok: false, error: 'not_logged_in' });
  const deviceId = req.query.deviceId || null;
  const ent = getEntitlement(user, deviceId);
  if (ent.entitled) return res.json({ ok: true, canExport: true, reason: 'lifetime', count: 0, limit: null });
  const date = new Date();
  const key = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  const row = db.prepare('SELECT count FROM quota WHERE user_id = ? AND date = ?').get(user.id, key);
  const count = row ? row.count : 0;
  res.json({ ok: true, canExport: count < 1, reason: count < 1 ? 'free' : 'daily_limit', count, limit: 1 });
});

router.post('/export', (req, res) => {
  const { user } = authFromReq(req);
  if (!user) return res.status(401).json({ ok: false, error: 'not_logged_in' });
  const { deviceId } = req.body || {};
  const ent = getEntitlement(user, deviceId);
  if (ent.plan === 'lifetime' && !ent.deviceOk) {
    return res.status(403).json({ ok: false, reason: 'device_limit', message: 'এই ডিভাইসে প্ল্যান চালু নয় (২ ডিভাইস লিমিট)।' });
  }
  if (ent.entitled) {
    return res.json({ ok: true, reason: 'lifetime' });
  }
  const date = new Date();
  const key = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  const row = db.prepare('SELECT count FROM quota WHERE user_id = ? AND date = ?').get(user.id, key);
  const count = row ? row.count : 0;
  if (count >= 1) {
    return res.status(429).json({ ok: false, reason: 'daily_limit', message: 'ফ্রি প্ল্যানে প্রতিদিন ১টা ভিডিও।' });
  }
  if (row) db.prepare('UPDATE quota SET count = count + 1 WHERE user_id = ? AND date = ?').run(user.id, key);
  else db.prepare('INSERT INTO quota (user_id, date, count) VALUES (?,?,1)').run(user.id, key);
  res.json({ ok: true, reason: 'free' });
});

export default router;
