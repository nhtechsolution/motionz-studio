import express from 'express';
import crypto from 'crypto';
import {
  db, authFromReq, normalizeEmail, PLAN_PRICE, getUserByEmail, now,
} from '../db.js';
import { requireAdmin, actorOf } from '../adminauth.js';
import { activateOrder, rejectOrder } from '../activation.js';
import { tryAutoVerify } from '../payments.js';
import { reconcilePendingGatewayOrders } from './payments.js';
import { cleanDeviceId } from '../util.js';

const router = express.Router();
const METHODS = ['bkash', 'nagad', 'rocket', 'bank'];

function orderOut(o) {
  return {
    id: o.id, method: o.method, phone: o.phone, txn: o.txn, email: o.email,
    amount: o.amount, status: o.status, createdAt: o.created_at,
    verifiedAt: o.verified_at || null, verifiedBy: o.verified_by || null,
  };
}

router.post('/', async (req, res) => {
  const b = req.body || {};
  const method = String(b.method || '').toLowerCase();
  const email = normalizeEmail(b.email);
  const phone = String(b.phone || '').trim();
  const txn = String(b.txn || '').trim().toUpperCase();
  const deviceId = cleanDeviceId(b.deviceId);

  if (!METHODS.includes(method)) return res.status(400).json({ ok: false, error: 'পেমেন্ট মাধ্যম ঠিক নয়।' });
  if (!email) return res.status(400).json({ ok: false, reason: 'gmail_only', error: 'শুধু Gmail (@gmail.com) দিয়ে অর্ডার করা যায়।' });
  if (!/^[0-9+]{6,20}$/.test(phone.replace(/[\s-]/g, ''))) return res.status(400).json({ ok: false, error: 'সঠিক মোবাইল নম্বর দাও।' });
  if (txn.length < 4 || txn.length > 64) return res.status(400).json({ ok: false, error: 'সঠিক Transaction ID দাও।' });

  const dup = db.prepare('SELECT id FROM orders WHERE method = ? AND txn = ?').get(method, txn);
  if (dup) return res.status(409).json({ ok: false, reason: 'duplicate_txn', error: 'এই Transaction ID আগেই জমা হয়েছে।' });

  const existingUser = getUserByEmail(email);
  const id = 'ord_' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
  db.prepare('INSERT INTO orders (id, user_id, email, method, phone, txn, amount, status, created_at, device_id) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(id, existingUser ? existingUser.id : null, email, method, phone, txn, PLAN_PRICE, 'pending', now(), deviceId);

  let order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  let autoActivated = false;
  if (!existingUser) {
    // attach to account if the order email already has an account
  }
  try {
    const auto = await tryAutoVerify(order);
    autoActivated = !!auto.verified;
    if (autoActivated) order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  } catch { /* keep pending */ }

  res.json({ ok: true, order: orderOut(order), autoActivated });
});

router.get('/', async (req, res) => {
  const { user } = authFromReq(req);
  if (!user) return res.status(401).json({ ok: false, error: 'not_logged_in' });
  try { await reconcilePendingGatewayOrders(user.id); } catch { /* keep pending */ }
  const rows = db.prepare('SELECT * FROM orders WHERE user_id = ? OR email = ? ORDER BY created_at DESC').all(user.id, user.email);
  res.json({ ok: true, orders: rows.map(orderOut) });
});

router.get('/all', requireAdmin, (req, res) => {
  const rows = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
  res.json({ ok: true, orders: rows.map(orderOut) });
});

router.post('/:id/verify', requireAdmin, (req, res) => {
  const { id } = req.params;
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!order) return res.status(404).json({ ok: false, error: 'order not found' });
  const newStatus = (req.body && req.body.status) === 'rejected' ? 'rejected' : 'verified';
  if (newStatus === 'rejected') {
    rejectOrder(order, { by: actorOf(req) });
    return res.json({ ok: true, status: 'rejected' });
  }
  if (order.status === 'verified') return res.json({ ok: true, status: 'verified', already: true });
  activateOrder(order, { by: actorOf(req), deviceId: cleanDeviceId(req.body && req.body.deviceId) });
  res.json({ ok: true, status: 'verified' });
});

export default router;
