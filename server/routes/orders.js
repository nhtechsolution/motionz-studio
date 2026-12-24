import express from 'express';
import crypto from 'crypto';
import { db, authFromReq, getOrCreateUser, MAX_DEVICES, getEntitlement } from '../db.js';

const router = express.Router();

router.post('/', (req, res) => {
  const { method, phone, txn, email, amount, deviceId } = req.body || {};
  if (!method || !phone || !txn || !email) {
    return res.status(400).json({ ok: false, error: 'সব ফিল্ড পূরণ করো।' });
  }
  const clean = String(email).trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) {
    return res.status(400).json({ ok: false, error: 'সঠিক Gmail দিন' });
  }
  const user = getOrCreateUser(clean);
  const id = 'ord_' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
  db.prepare('INSERT INTO orders (id, user_id, email, method, phone, txn, amount, status, created_at) VALUES (?,?,?,?,?,?,?,?,?)').run(
    id, user.id, clean, method, String(phone).trim(), String(txn).trim(), Number(amount) || 899, 'pending', Date.now()
  );
  res.json({ ok: true, order: { id, method, phone, txn, email: clean, amount: Number(amount) || 899, status: 'pending', createdAt: Date.now() } });
});

router.get('/', (req, res) => {
  const { user } = authFromReq(req);
  if (!user) return res.status(401).json({ ok: false, error: 'not_logged_in' });
  const rows = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC').all(user.id);
  res.json({ ok: true, orders: rows.map((o) => ({ id: o.id, method: o.method, phone: o.phone, txn: o.txn, email: o.email, amount: o.amount, status: o.status, createdAt: o.created_at })) });
});

router.get('/all', (req, res) => {
  const rows = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
  res.json({ ok: true, orders: rows.map((o) => ({ id: o.id, method: o.method, phone: o.phone, txn: o.txn, email: o.email, amount: o.amount, status: o.status, createdAt: o.created_at })) });
});

router.post('/:id/verify', (req, res) => {
  const { id } = req.params;
  const { status, deviceId } = req.body || {};
  const newStatus = status === 'rejected' ? 'rejected' : 'verified';
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!order) return res.status(404).json({ ok: false, error: 'order not found' });
  db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(newStatus, id);
  if (newStatus === 'verified') {
    const user = getOrCreateUser(order.email);
    const t = Date.now();
    db.prepare('INSERT INTO plans (user_id, plan, activated_at, order_id) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET plan=excluded.plan, activated_at=excluded.activated_at, order_id=excluded.order_id').run(user.id, 'lifetime', t, id);
    if (deviceId) {
      const devices = db.prepare('SELECT device_id FROM devices WHERE user_id = ?').all(user.id).map((r) => r.device_id);
      if (!devices.includes(deviceId) && devices.length < MAX_DEVICES) {
        db.prepare('INSERT OR IGNORE INTO devices (user_id, device_id, created_at) VALUES (?,?,?)').run(user.id, deviceId, t);
      }
    }
  }
  res.json({ ok: true, status: newStatus });
});

export default router;
