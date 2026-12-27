// MotionZ Pro — auth / plan / quota / device / project module (backed by real backend API).
const API = '/api';
const TOKEN_KEY = 'mzp-token';
const DEVICE_KEY = 'mzp-device-id';
const MAX_DEVICES = 2;

let cachedUser = null;
let cachedPlan = null; // { plan, deviceOk, entitled, devices, devicesMeta, activatedAt, orderId, source, role }
let devicePromise = null;

/* ---------- device fingerprint ---------- */
function simpleHash(str) {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 ^= c; h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i; h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

function deviceTraits() {
  const parts = [];
  try {
    const n = navigator;
    parts.push('ua:' + (n.userAgent || ''));
    parts.push('plat:' + (n.platform || ''));
    parts.push('cpu:' + (n.hardwareConcurrency || 0));
    parts.push('mem:' + (n.deviceMemory || 0));
    parts.push('lang:' + ((n.languages && n.languages.join(',')) || n.language || ''));
    parts.push('screen:' + screen.width + 'x' + screen.height + 'x' + (screen.colorDepth || 0) + 'x' + (window.devicePixelRatio || 1));
    parts.push('tz:' + new Date().getTimezoneOffset() + ':' + (Intl.DateTimeFormat().resolvedOptions().timeZone || ''));
    parts.push('touch:' + (n.maxTouchPoints || 0));
    const cv = document.createElement('canvas');
    cv.width = 240; cv.height = 60;
    const g = cv.getContext('2d');
    if (g) {
      g.textBaseline = 'top';
      g.font = '16px Arial';
      g.fillStyle = '#f60'; g.fillRect(0, 0, 120, 24);
      g.fillStyle = '#069'; g.fillText('MotionZ-Device-2026', 4, 4);
      parts.push('cv:' + cv.toDataURL());
    }
    const wc = document.createElement('canvas');
    const gl = wc.getContext('webgl') || wc.getContext('experimental-webgl');
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) parts.push('gl:' + gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) + '/' + gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL));
    }
  } catch { /* partial traits are still useful */ }
  return parts.join('|');
}

async function computeFingerprint() {
  const traits = deviceTraits();
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(traits));
    const hex = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    return 'fp_' + hex.slice(0, 32);
  } catch {
    const h = simpleHash(traits) + simpleHash(traits.split('').reverse().join('')) + simpleHash(String(traits.length));
    return 'fp_' + h.slice(0, 32);
  }
}

// Stable browser/device fingerprint (canvas + WebGL + hardware + locale traits).
export async function ensureDeviceId() {
  if (!devicePromise) {
    devicePromise = (async () => {
      const fp = await computeFingerprint();
      localStorage.setItem(DEVICE_KEY, fp);
      return fp;
    })().catch(() => {
      let id = localStorage.getItem(DEVICE_KEY);
      if (!id) {
        id = 'dev_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36);
        localStorage.setItem(DEVICE_KEY, id);
      }
      return id;
    });
  }
  return devicePromise;
}

export function getDeviceId() {
  return localStorage.getItem(DEVICE_KEY) || '';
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
    const err = new Error((data && (data.error || data.message || data.reason)) || ('HTTP ' + res.status));
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export async function bootstrap() {
  const deviceId = await ensureDeviceId();
  const token = getToken();
  if (!token) { cachedUser = null; cachedPlan = null; return { user: null, plan: null }; }
  try {
    const data = await api('/auth/me?deviceId=' + encodeURIComponent(deviceId));
    cachedUser = data.user;
    cachedPlan = data.plan;
    return { user: cachedUser, plan: cachedPlan };
  } catch (e) {
    if (e.status === 401) {
      // invalid/expired token or device changed → require fresh OTP login
      setToken(null);
      cachedUser = null;
      cachedPlan = null;
    }
    return { user: cachedUser, plan: cachedPlan };
  }
}

export function getUser() { return cachedUser; }

export function getRole() { return (cachedUser && cachedUser.role) || 'guest'; }
export function isOwner() { return getRole() === 'owner'; }
export function isAdmin() { const r = getRole(); return r === 'owner' || r === 'admin'; }

export function getPlan() {
  const user = cachedUser;
  if (!user) return { plan: 'guest', user: null, record: null, deviceOk: true, role: 'guest' };
  const p = cachedPlan || { plan: 'free', deviceOk: true, entitled: false, devices: [], devicesMeta: [], activatedAt: null, orderId: null, source: null, role: user.role || 'user' };
  const record = {
    plan: p.plan,
    activatedAt: p.activatedAt ? Number(p.activatedAt) : null,
    email: user.email,
    devices: p.devices || [],
    devicesMeta: p.devicesMeta || [],
    orderId: p.orderId || null,
    source: p.source || null,
  };
  return { plan: p.plan || 'free', user, record, deviceOk: p.deviceOk !== false, role: p.role || user.role || 'user' };
}

export function isPaid() { return getPlan().plan === 'lifetime'; }
export function isEntitled() {
  const p = cachedPlan;
  if (!p) return false;
  return p.plan === 'lifetime' && p.deviceOk !== false;
}

/* ---------- Gmail OTP login ---------- */
const GMAIL_RE = /^[a-zA-Z0-9][a-zA-Z0-9._%+-]{1,62}[a-zA-Z0-9]@(gmail\.com|googlemail\.com)$/i;

export function isGmailAddress(email) {
  return GMAIL_RE.test(String(email || '').trim());
}

export async function requestCode(email) {
  try {
    const data = await api('/auth/request-code', { method: 'POST', body: JSON.stringify({ email }) });
    return Object.assign({ ok: true }, data);
  } catch (e) {
    return { ok: false, error: e.message || 'কোড পাঠানো যায়নি', reason: e.data && e.data.reason };
  }
}

export async function verifyCode(email, code) {
  try {
    const deviceId = await ensureDeviceId();
    const data = await api('/auth/verify-code', { method: 'POST', body: JSON.stringify({ email, code, deviceId }) });
    setToken(data.token);
    cachedUser = data.user;
    cachedPlan = data.plan;
    return { ok: true, user: data.user };
  } catch (e) {
    return { ok: false, error: e.message || 'লগইন ব্যর্থ', reason: e.data && e.data.reason };
  }
}

// Legacy helper: plain email login is no longer allowed; a code is required.
export async function login(email, code) {
  if (code) return verifyCode(email, code);
  return { ok: false, needCode: true, error: 'আগে Gmail কোড পাঠাও।' };
}

export async function logout() {
  try { await api('/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
  setToken(null);
  cachedUser = null;
  cachedPlan = null;
}

/* ---------- devices ---------- */
export async function registerDevice() {
  const user = cachedUser;
  if (!user) return { ok: false, reason: 'not_logged_in', error: 'আগে লগইন করো।' };
  const p = cachedPlan;
  if (!p || p.plan !== 'lifetime') return { ok: true, reason: 'not_paid' };
  const deviceId = await ensureDeviceId();
  try {
    const data = await api('/devices/register', { method: 'POST', body: JSON.stringify({ deviceId }) });
    await bootstrap();
    return data;
  } catch (e) {
    return { ok: false, reason: (e.data && e.data.reason) || 'error', error: e.message || 'ডিভাইস যোগ করা যায়নি' };
  }
}

export async function removeDevice(devId) {
  const user = cachedUser;
  if (!user) return { ok: false, error: 'আগে লগইন করো।' };
  try {
    await api('/devices/remove', { method: 'POST', body: JSON.stringify({ deviceId: devId }) });
    await bootstrap();
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: (e.data && e.data.reason) || 'error', error: e.message || 'সরানো যায়নি' };
  }
}

/* ---------- orders ---------- */
export async function addOrder(order) {
  const deviceId = await ensureDeviceId();
  const data = await api('/orders', { method: 'POST', body: JSON.stringify(Object.assign({}, order || {}, { deviceId })) });
  return data; // { ok, order, autoActivated }
}

// Start SSLCommerz hosted checkout (bKash / Nagad / cards). Returns { ok, gatewayUrl }.
export async function startGatewayPayment(phone) {
  try {
    const user = cachedUser;
    if (!user) return { ok: false, error: 'আগে Gmail দিয়ে লগইন করো।' };
    const deviceId = await ensureDeviceId();
    const data = await api('/payments/sslcommerz/start', { method: 'POST', body: JSON.stringify({ phone: phone || '', deviceId }) });
    return Object.assign({ ok: true }, data);
  } catch (e) {
    return { ok: false, reason: e.data && e.data.reason, error: e.message || 'পেমেন্ট শুরু করা যায়নি' };
  }
}

export async function getOrders() {
  try {
    const data = await api('/orders');
    return data.orders || [];
  } catch { return []; }
}

/* ---------- serial keys ---------- */
export async function activateSerialKey(key) {
  try {
    const deviceId = await ensureDeviceId();
    const data = await api('/keys/activate', { method: 'POST', body: JSON.stringify({ key, deviceId }) });
    await bootstrap();
    return Object.assign({ ok: true }, data);
  } catch (e) {
    return { ok: false, error: e.message || 'কী চালু করা যায়নি', reason: e.data && e.data.reason };
  }
}

/* ---------- quota ---------- */
export async function canExport() {
  const user = cachedUser;
  if (!user) return { ok: false, reason: 'not_logged_in' };
  const deviceId = await ensureDeviceId();
  try {
    const data = await api('/quota?deviceId=' + encodeURIComponent(deviceId));
    return { ok: !!data.canExport, reason: data.reason };
  } catch (e) {
    return { ok: false, reason: (e.data && e.data.reason) || 'error', error: e.message };
  }
}

export async function recordExport() {
  const user = cachedUser;
  if (!user) return;
  const deviceId = await ensureDeviceId();
  try {
    await api('/quota/export', { method: 'POST', body: JSON.stringify({ deviceId }) });
  } catch { /* ignore */ }
}

/* ---------- cloud project sync ---------- */
export async function listProjects() {
  try {
    const data = await api('/projects');
    return data.projects || [];
  } catch { return []; }
}

export async function saveProject(project) {
  try {
    const data = await api('/projects', { method: 'POST', body: JSON.stringify(project || {}) });
    return { ok: true, project: data.project };
  } catch (e) {
    return { ok: false, error: e.message || 'সেভ ব্যর্থ' };
  }
}

export async function loadProject(id) {
  try {
    const data = await api('/projects/' + encodeURIComponent(id));
    return { ok: true, project: data.project };
  } catch (e) {
    return { ok: false, error: e.message || 'লোড ব্যর্থ' };
  }
}

export async function deleteProject(id) {
  try {
    await api('/projects/' + encodeURIComponent(id), { method: 'DELETE' });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message || 'ডিলিট ব্যর্থ' };
  }
}

/* ---------- brand kit ---------- */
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
