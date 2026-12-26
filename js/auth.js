// MotionZ Pro — auth / plan / quota module (backed by real backend API).
const API = '/api';
const TOKEN_KEY = 'mzp-token';
const DEVICE_KEY = 'mzp-device-id';
const MAX_DEVICES = 2;

let cachedUser = null;
let cachedPlan = null; // { plan, deviceOk, entitled, devices, activatedAt, orderId }

export function getDeviceId() {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = 'dev_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36);
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

function getToken() { return localStorage.getItem(TOKEN_KEY); }
function setToken(t) { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); }

async function api(path, opts = {}) {
  const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
  const t = getToken();
  if (t) headers['Authorization'] = 'Bearer ' + t;
  const res = await fetch(API + path, Object.assign({}, opts, { headers }));
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) {
    const err = new Error((data && (data.error || data.message)) || ('HTTP ' + res.status));
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export async function bootstrap() {
  const token = getToken();
  if (!token) { cachedUser = null; cachedPlan = null; return { user: null, plan: null }; }
  try {
    const deviceId = getDeviceId();
    const data = await api('/auth/me?deviceId=' + encodeURIComponent(deviceId));
    cachedUser = data.user;
    cachedPlan = data.plan;
    return { user: cachedUser, plan: cachedPlan };
  } catch (e) {
    // invalid/expired token
    setToken(null);
    cachedUser = null;
    cachedPlan = null;
    return { user: null, plan: null };
  }
}

export function getUser() { return cachedUser; }

export function getPlan() {
  const user = cachedUser;
  if (!user) return { plan: 'guest', user: null, record: null, deviceOk: true };
  const p = cachedPlan || { plan: 'free', deviceOk: true, entitled: false, devices: [], activatedAt: null, orderId: null };
  const record = {
    plan: p.plan,
    activatedAt: p.activatedAt ? Number(p.activatedAt) : null,
    email: user.email,
    devices: p.devices || [],
    orderId: p.orderId || null,
  };
  return { plan: p.plan || 'free', user, record, deviceOk: p.deviceOk !== false };
}

export function isPaid() { return getPlan().plan === 'lifetime'; }
export function isEntitled() {
  const p = cachedPlan;
  if (!p) return false;
  return p.plan === 'lifetime' && p.deviceOk !== false;
}

export async function login(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) return { ok: false, error: 'সঠিক Gmail দিন' };
  try {
    const deviceId = getDeviceId();
    const data = await api('/auth/login', { method: 'POST', body: JSON.stringify({ email: clean, deviceId }) });
    setToken(data.token);
    cachedUser = data.user;
    cachedPlan = data.plan;
    return { ok: true, user: data.user };
  } catch (e) {
    return { ok: false, error: e.message || 'লগইন ব্যর্থ' };
  }
}

export async function logout() {
  try { await api('/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
  setToken(null);
  cachedUser = null;
  cachedPlan = null;
}

export async function registerDevice() {
  const user = cachedUser;
  if (!user) return { ok: false, reason: 'not_logged_in' };
  const p = cachedPlan;
  if (!p || p.plan !== 'lifetime') return { ok: true, reason: 'not_paid' };
  const deviceId = getDeviceId();
  try {
    const data = await api('/devices/register', { method: 'POST', body: JSON.stringify({ deviceId }) });
    // refresh plan
    await bootstrap();
    return data;
  } catch (e) {
    if (e.status === 409) return { ok: false, reason: 'device_limit' };
    return { ok: false, reason: e.message };
  }
}

export async function removeDevice(devId) {
  const user = cachedUser;
  if (!user) return;
  try {
    await api('/devices/remove', { method: 'POST', body: JSON.stringify({ deviceId: devId }) });
    await bootstrap();
  } catch { /* ignore */ }
}

export async function addOrder(order) {
  try {
    const deviceId = getDeviceId();
    const data = await api('/orders', { method: 'POST', body: JSON.stringify(Object.assign({}, order || {}, { deviceId })) });
    return data.order;
  } catch (e) {
    // fallback local-shaped
    return Object.assign({ id: 'ord_' + Date.now().toString(36), createdAt: Date.now(), status: 'pending' }, order || {});
  }
}

export async function getOrders() {
  try {
    const data = await api('/orders');
    return data.orders || [];
  } catch {
    return [];
  }
}

// Admin/demo activation: verify an order by id
export async function activatePlan(email, orderId) {
  // Try server verify endpoint
  try {
    const deviceId = getDeviceId();
    await api('/orders/' + encodeURIComponent(orderId) + '/verify', {
      method: 'POST',
      body: JSON.stringify({ status: 'verified', deviceId }),
    });
    await bootstrap();
    return getPlan().record;
  } catch (e) {
    // fallback: nothing
    return null;
  }
}

export async function canExport() {
  const user = cachedUser;
  if (!user) {
    // guest treated as free? guests no server record; allow 1/day via local? Keep simple: require login
    return { ok: true, reason: 'free' };
  }
  const deviceId = getDeviceId();
  try {
    const data = await api('/quota?deviceId=' + encodeURIComponent(deviceId));
    return { ok: !!data.canExport, reason: data.reason };
  } catch {
    return { ok: true, reason: 'free' };
  }
}

export async function recordExport() {
  const user = cachedUser;
  if (!user) return;
  const deviceId = getDeviceId();
  try {
    await api('/quota/export', { method: 'POST', body: JSON.stringify({ deviceId }) });
  } catch { /* ignore */ }
}

export async function getBrandKit() {
  try {
    const data = await api('/brandkit');
    return (data && data.brandKit) || null;
  } catch { return null; }
}

export async function saveBrandKit(kit) {
  try {
    const data = await api('/brandkit', { method: 'POST', body: JSON.stringify(kit || {}) });
    return data && data.brandKit;
  } catch { return null; }
}

export function removeDeviceLocal(devId) { /* compat */ }

export function formatPlanName(plan) {
  if (plan === 'lifetime') return 'লাইফটাইম';
  if (plan === 'free') return 'ফ্রি';
  return 'গেস্ট';
}

export { MAX_DEVICES };
