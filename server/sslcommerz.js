// SSLCommerz hosted checkout (bKash, Nagad, Rocket, cards, bank).
// Sandbox by default. Set SSLCOMMERZ_SANDBOX=0 for live.
import crypto from 'crypto';

export function sslConfig() {
  const storeId = String(process.env.SSLCOMMERZ_STORE_ID || '').trim();
  const storePasswd = String(process.env.SSLCOMMERZ_STORE_PASSWD || '').trim();
  if (!storeId || !storePasswd) return null;
  const sandbox = !['0', 'false', 'live'].includes(String(process.env.SSLCOMMERZ_SANDBOX || '').trim().toLowerCase());
  const base = sandbox ? 'https://sandbox.sslcommerz.com' : 'https://securepay.sslcommerz.com';
  return { storeId, storePasswd, sandbox, base };
}

export function sslConfigured() { return !!sslConfig(); }

export function newGatewayOrderId() {
  return 'ord_' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
}

// Create a hosted checkout session. Returns { ok, gatewayUrl, error }.
export async function createGatewaySession({ order, publicBase }) {
  const cfg = sslConfig();
  if (!cfg) return { ok: false, error: 'gateway_not_configured' };
  const base = String(publicBase || '').replace(/\/$/, '');
  const cb = `${base}/api/payments/sslcommerz`;
  const form = new URLSearchParams({
    store_id: cfg.storeId,
    store_passwd: cfg.storePasswd,
    total_amount: String(Number(order.amount).toFixed(2)),
    currency: 'BDT',
    tran_id: order.id,
    success_url: `${cb}/success`,
    fail_url: `${cb}/fail`,
    cancel_url: `${cb}/cancel`,
    ipn_url: `${cb}/ipn`,
    cus_name: order.email.split('@')[0].slice(0, 40) || 'Customer',
    cus_email: order.email,
    cus_add1: 'N/A',
    cus_city: 'Dhaka',
    cus_country: 'Bangladesh',
    cus_phone: order.phone || '01700000000',
    shipping_method: 'NO',
    num_of_item: '1',
    product_name: 'MotionZ Pro Lifetime',
    product_category: 'Software',
    product_profile: 'general',
    emi_option: '0',
    value_a: order.id,
  });
  try {
    const r = await fetch(`${cfg.base}/gwprocess/v4/api.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: form.toString(),
    });
    const d = await r.json().catch(() => ({}));
    const url = d.GatewayPageURL || d.storeGatewayPageURL || '';
    if (!r.ok || !url) {
      return { ok: false, error: (d && (d.failedreason || d.status)) || 'session_failed' };
    }
    return { ok: true, gatewayUrl: url };
  } catch (e) {
    return { ok: false, error: 'network_error' };
  }
}

// Authoritative check of a completed payment by val_id. Returns true only on VALID/VALIDATED.
export async function validatePayment(valId) {
  const cfg = sslConfig();
  if (!cfg || !valId) return { ok: false };
  const q = new URLSearchParams({
    val_id: String(valId),
    store_id: cfg.storeId,
    store_passwd: cfg.storePasswd,
    format: 'json',
    v: '1',
  });
  try {
    const r = await fetch(`${cfg.base}/validator/api/validationserverAPI.php?${q.toString()}`, { headers: { Accept: 'application/json' } });
    const d = await r.json().catch(() => ({}));
    const st = String(d.status || '').toUpperCase();
    if (!r.ok || !['VALID', 'VALIDATED'].includes(st)) return { ok: false, status: st };
    return { ok: true, data: d };
  } catch {
    return { ok: false };
  }
}

// Look up a transaction by our order id (used to catch late completions when IPN is missed).
export async function queryByOrderId(tranId) {
  const cfg = sslConfig();
  if (!cfg || !tranId) return { ok: false };
  const q = new URLSearchParams({
    tran_id: String(tranId),
    store_id: cfg.storeId,
    store_passwd: cfg.storePasswd,
    format: 'json',
    v: '1',
  });
  try {
    const r = await fetch(`${cfg.base}/validator/api/merchantTransIDvalidationAPI.php?${q.toString()}`, { headers: { Accept: 'application/json' } });
    const d = await r.json().catch(() => ({}));
    const list = Array.isArray(d.data) ? d.data : (d.data ? [d.data] : []);
    const row = list.find((x) => String(x.tran_id || '') === String(tranId)) || null;
    if (!row) return { ok: false };
    const st = String(row.status || '').toUpperCase();
    if (!['VALID', 'VALIDATED'].includes(st)) return { ok: false, status: st };
    // Re-confirm through validation API with val_id for an authoritative answer.
    if (row.val_id) {
      const v = await validatePayment(row.val_id);
      if (!v.ok) return { ok: false };
      return { ok: true, data: v.data || row };
    }
    return { ok: false };
  } catch {
    return { ok: false };
  }
}
