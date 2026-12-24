import express from 'express';
import { db, authFromReq, MAX_DEVICES } from '../db.js';

const router = express.Router();

router.get('/', (req, res) => {
  const { user } = authFromReq(req);
  if (!user) return res.status(401).json({ ok: false, error: 'not_logged_in' });
  const devices = db.prepare('SELECT device_id, created_at FROM devices WHERE user_id = ? ORDER BY created_at').all(user.id);
  res.json({ ok: true, devices: devices.map((d) => ({ id: d.device_id, createdAt: d.created_at })) });
});

router.post('/register', (req, res) => {
  const { user } = authFromReq(req);
  if (!user) return res.status(401).json({ ok: false, error: 'not_logged_in' });
  const { deviceId } = req.body || {};
  if (!deviceId) return res.status(400).json({ ok: false, error: 'deviceId required' });
  const plan = db.prepare('SELECT plan FROM plans WHERE user_id = ?').get(user.id);
  if (!plan || plan.plan !== 'lifetime') return res.json({ ok: true, reason: 'not_paid' });
  const existing = db.prepare('SELECT 1 FROM devices WHERE user_id = ? AND device_id = ?').get(user.id, deviceId);
  if (existing) return res.json({ ok: true, reason: 'already' });
  const count = db.prepare('SELECT COUNT(*) AS c FROM devices WHERE user_id = ?').get(user.id).c;
  if (count >= MAX_DEVICES) return res.status(409).json({ ok: false, reason: 'device_limit' });
  db.prepare('INSERT INTO devices (user_id, device_id, created_at) VALUES (?,?,?)').run(user.id, deviceId, Date.now());
  res.json({ ok: true, reason: 'added' });
});

router.post('/remove', (req, res) => {
  const { user } = authFromReq(req);
  if (!user) return res.status(401).json({ ok: false, error: 'not_logged_in' });
  const { deviceId } = req.body || {};
  if (!deviceId) return res.status(400).json({ ok: false, error: 'deviceId required' });
  db.prepare('DELETE FROM devices WHERE user_id = ? AND device_id = ?').run(user.id, deviceId);
  res.json({ ok: true });
});

export default router;
