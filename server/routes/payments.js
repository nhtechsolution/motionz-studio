import express from 'express';
import { db, now, audit, safeEqual, authFromReq, getPlanRecord, PLAN_PRICE } from '../db.js';
import { activateOrder } from '../activation.js';
import { sendPaymentSuccessEmail } from '../mail.js';
import { cleanDeviceId } from '../util.js';
import {
  sslConfigured, newGatewayOrderId, createGatewaySession, validatePayment, queryByOrderId,
} from '../sslcommerz.js';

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

/* ---------- SSLCommerz hosted checkout (bKash / Nagad / cards) ---------- */

function publicBase(req) {
  const env = String(process.env.PUBLIC_URL || process.env.APP_URL || '').trim().replace(/\/$/, '');
  if (env) return env;
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  return `${proto}://${req.get('host')}`;
}

function markRejected(order, by) {
  if (!order || order.status === 'verified') return;
  db.prepare("UPDATE orders SET status = 'rejected', verified_at = ?, verified_by = ? WHERE id = ?").run(now(), by, order.id);
  audit(by, 'order.reject', order.id, null);
}

function completeIfValid(order, by) {
  if (!order || order.status === 'verified') return true;
  activateOrder(order, { by, deviceId: order.device_id || null });
  sendPaymentSuccessEmail(order.email, order.id).catch(() => {});
  return true;
}

// Start an online payment: creates a pending order and returns the gateway URL.
router.post('/sslcommerz/start', async (req, res) => {
  const { user } = authFromReq(req);
  if (!user) return res.status(401).json({ ok: false, reason: 'not_logged_in', error: 'আগে Gmail দিয়ে লগইন করো।' });
  if (!sslConfigured()) return res.status(503).json({ ok: false, reason: 'gateway_not_configured', error: 'অনলাইন পেমেন্ট এখনো চালু হয়নি।' });
  const plan = getPlanRecord(user.id);
  if (plan && plan.plan === 'lifetime') return res.status(409).json({ ok: false, reason: 'already_paid', error: 'তোমার লাইফটাইম প্ল্যান আগেই চালু আছে।' });

  const body = req.body || {};
  const rawPhone = String(body.phone || '').replace(/[\s-]/g, '');
  const phone = /^[0-9+]{6,20}$/.test(rawPhone) ? rawPhone : '01700000000';
  const deviceId = cleanDeviceId(body.deviceId) || null;
  const id = newGatewayOrderId();

  db.prepare('INSERT INTO orders (id, user_id, email, method, phone, txn, amount, status, created_at, device_id) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(id, user.id, user.email, 'online', phone, id, PLAN_PRICE, 'pending', now(), deviceId);
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);

  const s = await createGatewaySession({ order, publicBase: publicBase(req) });
  if (!s.ok) {
    markRejected(order, 'gateway_start_failed');
    audit('system', 'order.gateway_start_failed', id, { error: s.error });
    return res.status(502).json({ ok: false, reason: 'gateway_error', error: 'পেমেন্ট পেজ খোলা যায়নি। একটু পরে চেষ্টা করো।' });
  }
  // Refresh in case the order was completed in the meantime.
  audit(user.email, 'order.gateway_start', id, { sandbox: !!process.env.SSLCOMMERZ_SANDBOX });
  res.json({ ok: true, orderId: id, gatewayUrl: s.gatewayUrl });
});

// Shared handler for gateway return + IPN. Never trusts the payload alone:
// every success is re-checked with SSLCommerz validation API.
async function handleGatewayNotify(req, res, kind) {
  const b = Object.assign({}, req.query || {}, req.body || {});
  const tranId = String(b.tran_id || b.value_a || '').trim();
  const order = tranId ? db.prepare('SELECT * FROM orders WHERE id = ?').get(tranId) : null;

  if (kind === 'success') {
    if (!order) return res.redirect('/account.html?payment=unknown');
    let paid = false;
    const st = String(b.status || '').toUpperCase();
    if (st === 'VALID' || st === 'VALIDATED' || b.val_id) {
      const v = await validatePayment(b.val_id || '');
      if (v.ok && v.data) {
        const vTran = String(v.data.tran_id || '');
        const vAmt = Number(v.data.amount || 0);
        const vCur = String(v.data.currency || 'BDT').toUpperCase();
        if ((!vTran || vTran === order.id) && vAmt + 0.5 >= Number(order.amount) && vCur === 'BDT') paid = true;
      }
    }
    if (paid) {
      completeIfValid(order, 'sslcommerz');
      return res.redirect('/account.html?payment=success');
    }
    markRejected(order, 'sslcommerz_invalid');
    return res.redirect('/account.html?payment=failed');
  }
  if (kind === 'fail' || kind === 'cancel') {
    if (order) markRejected(order, 'sslcommerz_' + kind);
    return res.redirect('/account.html?payment=' + kind);
  }
  // IPN
  if (!order) return res.status(404).send('order not found');
  if (order.status === 'verified') return res.status(200).send('already');
  const valId = b.val_id || '';
  const v = await validatePayment(valId);
  if (v.ok && v.data) {
    const vTran = String(v.data.tran_id || '');
    const vAmt = Number(v.data.amount || 0);
    if ((!vTran || vTran === order.id) && vAmt + 0.5 >= Number(order.amount)) {
      completeIfValid(order, 'sslcommerz_ipn');
      return res.status(200).send('OK');
    }
  }
  audit('system', 'order.ipn_unverified', order.id, { status: String(b.status || '') });
  return res.status(200).send('not verified');
}

router.post('/sslcommerz/success', (req, res) => { handleGatewayNotify(req, res, 'success').catch(() => res.redirect('/account.html?payment=error')); });
router.post('/sslcommerz/fail', (req, res) => { handleGatewayNotify(req, res, 'fail').catch(() => res.redirect('/account.html?payment=fail')); });
router.post('/sslcommerz/cancel', (req, res) => { handleGatewayNotify(req, res, 'cancel').catch(() => res.redirect('/account.html?payment=cancel')); });
router.post('/sslcommerz/ipn', (req, res) => { handleGatewayNotify(req, res, 'ipn').catch(() => res.status(200).send('error')); });
router.get('/sslcommerz/ipn', (req, res) => { handleGatewayNotify(req, res, 'ipn').catch(() => res.status(200).send('error')); });

// Called from the orders list and account refresh to catch late completions.
export async function reconcilePendingGatewayOrders(userId) {
  if (!sslConfigured()) return;
  const rows = db.prepare("SELECT * FROM orders WHERE method = 'online' AND status = 'pending' AND created_at > ?").all(now() - 7 * 86400000);
  for (const order of rows) {
    if (userId && order.user_id !== userId) continue;
    const q = await queryByOrderId(order.id);
    if (q.ok) completeIfValid(order, 'sslcommerz_query');
  }
}

export default router;
