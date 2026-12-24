import express from 'express';
import { getOrCreateUser, createSession, deleteSession, authFromReq, getEntitlement } from '../db.js';
import { db } from '../db.js';

const router = express.Router();

router.post('/login', (req, res) => {
  const { email, deviceId } = req.body || {};
  const clean = String(email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) {
    return res.status(400).json({ ok: false, error: 'সঠিক Gmail দিন' });
  }
  const user = getOrCreateUser(clean);
  const ent = getEntitlement(user, deviceId);
  if (ent.plan === 'lifetime' && deviceId && !ent.devices.includes(deviceId) && ent.devices.length < 2) {
    db.prepare('INSERT OR IGNORE INTO devices (user_id, device_id, created_at) VALUES (?,?,?)').run(user.id, deviceId, Date.now());
  }
  const token = createSession(user.id, deviceId);
  const ent2 = getEntitlement(user, deviceId);
  res.json({
    ok: true,
    token,
    user: { id: user.id, email: user.email, name: user.name },
    plan: { plan: ent2.plan, deviceOk: ent2.deviceOk, entitled: ent2.entitled, devices: ent2.devices, activatedAt: ent2.activatedAt, orderId: ent2.orderId },
  });
});

router.post('/logout', (req, res) => {
  const { token } = authFromReq(req);
  if (token) deleteSession(token);
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  const { user } = authFromReq(req);
  if (!user) return res.status(401).json({ ok: false, error: 'not_logged_in' });
  const deviceId = req.query.deviceId || null;
  const ent = getEntitlement(user, deviceId);
  res.json({
    ok: true,
    user: { id: user.id, email: user.email, name: user.name },
    plan: { plan: ent.plan, deviceOk: ent.deviceOk, entitled: ent.entitled, devices: ent.devices, activatedAt: ent.activatedAt, orderId: ent.orderId },
  });
});

export default router;
