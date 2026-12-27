import express from 'express';
import { db, now, audit, safeEqual } from '../db.js';
import { activateOrder } from '../activation.js';

const router = express.Router();

// Payment gateway webhook. Set PAYMENT_WEBHOOK_SECRET and send it in x-webhook-secret.
router.post('/webhook', (req, res) => {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret) return res.status(503).json({ ok: false, error: 'webhook_not_configured' });
  const given = String(req.headers['x-webhook-secret'] || (req.body && req.body.secret) || '');
  if (!safeEqual(given, secret)) return res.status(401).json({ ok: false, error: 'bad_secret' });

  const { orderId, txn, status, amount } = req.body || {};
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(String(orderId || ''));
  if (!order) return res.status(404).json({ ok: false, error: 'order_not_found' });
  if (txn && String(txn).trim().toUpperCase() !== order.txn) return res.status(400).json({ ok: false, error: 'txn_mismatch' });
  if (amount && Number(amount) < order.amount) return res.status(400).json({ ok: false, error: 'amount_mismatch' });

  const st = String(status || '').toLowerCase();
  if (['success', 'verified', 'completed', 'paid'].includes(st)) {
    if (order.status === 'verified') return res.json({ ok: true, already: true });
    activateOrder(order, { by: 'webhook' });
    return res.json({ ok: true, activated: true });
  }
  if (['failed', 'cancelled', 'canceled', 'rejected'].includes(st)) {
    db.prepare("UPDATE orders SET status = 'rejected', verified_at = ?, verified_by = 'webhook' WHERE id = ?").run(now(), order.id);
    audit('webhook', 'order.reject', order.id, { status: st });
    return res.json({ ok: true, rejected: true });
  }
  res.json({ ok: true, ignored: true });
});

export default router;
