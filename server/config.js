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

// Show the OTP on screen only when mail delivery is not configured and dev OTP is not disabled.
export function allowDevOtp() {
  return !process.env.RESEND_API_KEY && process.env.DISABLE_DEV_OTP !== '1';
}

export function publicConfig() {
  return {
    planPrice: 899,
    devOtp: allowDevOtp(),
    paymentNumbers: {
      bkash: process.env.PAYMENT_BKASH || '',
      nagad: process.env.PAYMENT_NAGAD || '',
      rocket: process.env.PAYMENT_ROCKET || '',
      bank: process.env.PAYMENT_BANK || '',
    },
    autoVerifyConfigured: !!process.env.PAYMENT_VERIFY_URL || !!process.env.BKASH_APP_KEY,
    webhookConfigured: !!process.env.PAYMENT_WEBHOOK_SECRET,
  };
}
