// Payment auto-verification hooks.
// - bKash PGW transaction search (when BKASH_* env vars are set)
// - Generic provider check URL (PAYMENT_VERIFY_URL with {method}, {txn}, {amount}, {phone})
// When neither is configured, orders stay pending for admin verification or a webhook.
import { db, audit } from './db.js';
import { activateOrder } from './activation.js';

async function verifyBkash(order) {
  if (order.method !== 'bkash') return { attempted: false, verified: false };
  const base = (process.env.BKASH_API_BASE || '').replace(/\/$/, '');
  const appKey = process.env.BKASH_APP_KEY;
  const appSecret = process.env.BKASH_APP_SECRET;
  const username = process.env.BKASH_USERNAME;
  const password = process.env.BKASH_PASSWORD;
  if (!base || !appKey || !appSecret || !username || !password) return { attempted: false, verified: false };
  try {
    const tr = await fetch(base + '/tokenized/checkout/token/grant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', username, password },
      body: JSON.stringify({ app_key: appKey, app_secret: appSecret }),
    });
    const td = await tr.json().catch(() => ({}));
    if (!tr.ok || !td.id_token) return { attempted: true, verified: false };
    const qr = await fetch(base + '/tokenized/checkout/transaction?trxID=' + encodeURIComponent(order.txn), {
      headers: { Accept: 'application/json', Authorization: td.id_token, 'X-APP-Key': appKey },
    });
    const qd = await qr.json().catch(() => ({}));
    const amt = Number(qd.amount);
    const status = String(qd.transactionStatus || '').toLowerCase();
    const ok = qr.ok && status === 'completed' && (!amt || Math.round(amt) >= Number(order.amount));
    return { attempted: true, verified: ok };
  } catch {
    return { attempted: true, verified: false };
  }
}

async function verifyGeneric(order) {
  const tpl = process.env.PAYMENT_VERIFY_URL;
  if (!tpl) return { attempted: false, verified: false };
  const url = tpl
    .replaceAll('{method}', encodeURIComponent(order.method))
    .replaceAll('{txn}', encodeURIComponent(order.txn))
    .replaceAll('{amount}', String(order.amount))
    .replaceAll('{phone}', encodeURIComponent(order.phone || ''));
  try {
    const headers = {};
    if (process.env.PAYMENT_VERIFY_KEY) {
      headers.Authorization = 'Bearer ' + process.env.PAYMENT_VERIFY_KEY;
      headers['x-api-key'] = process.env.PAYMENT_VERIFY_KEY;
    }
    const r = await fetch(url, { headers });
    const d = await r.json().catch(() => ({}));
    const st = String(d.status || '').toLowerCase();
    const ok = r.ok && (d.valid === true || d.paid === true || ['success', 'verified', 'completed'].includes(st));
    return { attempted: true, verified: ok };
  } catch {
    return { attempted: true, verified: false };
  }
}

export async function tryAutoVerify(order) {
  if (!order) return { verified: false, attempted: false };
  const bk = await verifyBkash(order);
  if (bk.verified) {
    const fresh = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
    if (fresh && fresh.status !== 'verified') activateOrder(fresh, { by: 'bkash_auto' });
    return { verified: true, via: 'bkash_auto' };
  }
  const g = await verifyGeneric(order);
  if (g.verified) {
    const fresh = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
    if (fresh && fresh.status !== 'verified') activateOrder(fresh, { by: 'payment_provider' });
    return { verified: true, via: 'payment_provider' };
  }
  if (bk.attempted || g.attempted) audit('system', 'order.auto_verify_miss', order.id, { method: order.method });
  return { verified: false, attempted: bk.attempted || g.attempted };
}
