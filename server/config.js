// Server configuration helpers.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, '..', 'data');

let cachedAdminToken = null;

// Admin token: ADMIN_TOKEN env, else a generated token kept in data/admin-token.txt.
export function getAdminToken() {
  if (process.env.ADMIN_TOKEN) return process.env.ADMIN_TOKEN;
  if (cachedAdminToken) return cachedAdminToken;
  fs.mkdirSync(dataDir, { recursive: true });
  const p = path.join(dataDir, 'admin-token.txt');
  if (fs.existsSync(p)) cachedAdminToken = fs.readFileSync(p, 'utf8').trim();
  if (!cachedAdminToken) {
    cachedAdminToken = 'adm_' + crypto.randomBytes(24).toString('hex');
    fs.writeFileSync(p, cachedAdminToken + '\n');
  }
  return cachedAdminToken;
}

export function adminTokenFile() {
  return path.join(dataDir, 'admin-token.txt');
}

// Which mail service sends the OTP: resend, smtp or none.
export function mailProvider() {
  if (process.env.RESEND_API_KEY) return 'resend';
  if (process.env.SMTP_HOST) return 'smtp';
  return null;
}

function isLoopbackAddr(addr) {
  let a = String(addr || '').trim();
  if (!a) return false;
  a = a.replace(/^::ffff:/i, '');
  const m = a.match(/^\[(.*)\](:\d+)?$/); // [::1]:1234
  if (m) a = m[1];
  a = a.replace(/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/, '$1'); // 127.0.0.1:1234
  return a === '::1' || a === '0:0:0:0:0:0:0:1' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(a);
}

// Values a proxy or tunnel adds when the request comes from outside this computer.
function forwardedAddresses(req) {
  const h = req.headers || {};
  const vals = [];
  for (const name of ['x-forwarded-for', 'x-real-ip', 'cf-connecting-ip', 'true-client-ip', 'x-client-ip', 'x-forwarded-host', 'x-original-host']) {
    if (h[name]) vals.push(...String(h[name]).split(','));
  }
  if (h.forwarded) {
    for (const part of String(h.forwarded).split(/[;,]/)) {
      const m = part.match(/for\s*=\s*"?([^;",]+)"?/i);
      if (m && m[1]) vals.push(m[1]);
    }
  }
  return vals.map((v) => v.trim()).filter(Boolean);
}

function isLocalHostHeader(host) {
  const h = String(host || '').trim().toLowerCase();
  if (!h) return false;
  const name = h.replace(/:\d+$/, '');
  return name === 'localhost' || name === '[::1]' || name === '::1' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(name);
}

// True only for a direct request from this computer (127.0.0.1 / localhost).
// Any public hostname, tunnel header or non-loopback address returns false.
export function isLocalRequest(req) {
  if (!req) return false;
  const h = req.headers || {};
  if (!isLocalHostHeader(h.host || h[':authority'])) return false;
  for (const v of forwardedAddresses(req)) {
    // x-forwarded-host / x-original-host hold a hostname, other headers hold IPs.
    if (/^[0-9a-fA-F:.\[\]]+$/.test(v)) {
      if (!isLoopbackAddr(v)) return false;
    } else if (v && !isLocalHostHeader(v)) {
      return false;
    }
  }
  const raw = (req.socket && req.socket.remoteAddress) || req.ip || '';
  return isLoopbackAddr(raw);
}

// Show the OTP on screen only when no mail provider is set, dev OTP is not disabled,
// and the request comes from localhost. Public visitors never get the code.
export function allowDevOtp(req) {
  if (mailProvider()) return false;
  if (process.env.DISABLE_DEV_OTP === '1') return false;
  return isLocalRequest(req);
}

export function publicConfig(req) {
  return {
    planPrice: 899,
    devOtp: allowDevOtp(req),
    mailProvider: mailProvider() || 'none',
    paymentNumbers: {
      bkash: process.env.PAYMENT_BKASH || '',
      nagad: process.env.PAYMENT_NAGAD || '',
      rocket: process.env.PAYMENT_ROCKET || '',
      bank: process.env.PAYMENT_BANK || '',
    },
    autoVerifyConfigured: !!process.env.PAYMENT_VERIFY_URL || !!process.env.BKASH_APP_KEY || !!(process.env.SSLCOMMERZ_STORE_ID && process.env.SSLCOMMERZ_STORE_PASSWD),
    webhookConfigured: !!process.env.PAYMENT_WEBHOOK_SECRET,
    gatewayConfigured: !!(process.env.SSLCOMMERZ_STORE_ID && process.env.SSLCOMMERZ_STORE_PASSWD),
    gatewaySandbox: !['0', 'false', 'live'].includes(String(process.env.SSLCOMMERZ_SANDBOX || '').trim().toLowerCase()),
  };
}
