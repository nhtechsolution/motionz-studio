import express from 'express';
import crypto from 'crypto';
import {
  db, getOrCreateUser, createSession, deleteSession, authFromReq, getEntitlement,
  normalizeEmail, saveEmailCode, getLastCodeAge, verifyEmailCode, now, addDevice, touchDevice, getPlanRecord,
} from '../db.js';
import { sendOtpEmail } from '../mail.js';
import { allowDevOtp } from '../config.js';
import { rateLimit } from '../ratelimit.js';
import { cleanDeviceId, uaLabel } from '../util.js';

const router = express.Router();

function pubUser(u) {
  return { id: u.id, email: u.email, name: u.name, role: u.role || 'user' };
}

const ipLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, max: 40,
  key: (req) => 'otp-ip:' + req.ip,
});
const emailLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, max: 10,
  key: (req) => 'otp-em:' + (normalizeEmail(req.body && req.body.email) || String((req.body && req.body.email) || '').toLowerCase()),
  message: 'এই ইমেইলে অনেকবার কোড চাওয়া হয়েছে। এক ঘণ্টা পরে চেষ্টা করো।',
});

router.post('/request-code', ipLimiter, emailLimiter, async (req, res) => {
  const email = normalizeEmail(req.body && req.body.email);
  if (!email) {
    return res.status(400).json({ ok: false, reason: 'gmail_only', error: 'শুধু আসল Gmail (@gmail.com) দিয়ে লগইন করা যায়। Temp mail চলবে না।' });
  }
  if (getLastCodeAge(email) < 30 * 1000) {
    return res.status(429).json({ ok: false, reason: 'cooldown', error: 'কোড এইমাত্র পাঠানো হয়েছে। ৩০ সেকেন্ড পরে আবার চেষ্টা করো।' });
  }
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  saveEmailCode(email, code, 'login', 10 * 60 * 1000);
  const mail = await sendOtpEmail(email, code);
  const devMode = allowDevOtp(req);
  const body = { ok: true, email, sent: !!mail.sent, devMode: !mail.sent && devMode, expiresIn: 600 };
  if (!mail.sent) {
    if (!devMode) return res.status(502).json({ ok: false, reason: 'mail_failed', error: 'কোড মেইলে পাঠানো যায়নি। পরে চেষ্টা করো।' });
    body.devCode = code;
  }
  res.json(body);
});

router.post('/verify-code', ipLimiter, (req, res) => {
  const { code } = req.body || {};
  const email = normalizeEmail(req.body && req.body.email);
  if (!email) {
    return res.status(400).json({ ok: false, reason: 'gmail_only', error: 'শুধু আসল Gmail (@gmail.com) দিয়ে লগইন করা যায়।' });
  }
  if (!/^\d{6}$/.test(String(code || '').trim())) {
    return res.status(400).json({ ok: false, error: '৬ ডিজিটের কোড দাও।' });
  }
  const v = verifyEmailCode(email, String(code).trim());
  if (!v.ok) return res.status(400).json({ ok: false, error: v.error });

  const user = getOrCreateUser(email);
  db.prepare('UPDATE users SET email_verified = 1, email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?').run(now(), now(), user.id);

  const did = cleanDeviceId(req.body && req.body.deviceId);
  const planRow = getPlanRecord(user.id);
  if (planRow && planRow.plan === 'lifetime' && did) {
    const keyLocked = planRow.source === 'key' && planRow.order_id && String(planRow.order_id).startsWith('key:');
    if (!keyLocked) addDevice(user.id, did, uaLabel(req.headers['user-agent']));
  }

  const token = createSession(user.id, did);
  const ent = getEntitlement(user, did);
  res.json({ ok: true, token, user: pubUser(user), plan: ent });
});

// Plain email login is disabled — Gmail OTP is required.
router.post('/login', (req, res) => {
  res.status(400).json({ ok: false, reason: 'otp_required', error: 'লগইনের জন্য Gmail কোড দরকার। আগে কোড পাঠাও।' });
});

router.post('/logout', (req, res) => {
  const { token } = authFromReq(req);
  if (token) deleteSession(token);
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  const { user, session } = authFromReq(req);
  if (!user) return res.status(401).json({ ok: false, error: 'not_logged_in' });
  const given = cleanDeviceId(req.query.deviceId);
  if (session && session.device_id && given && session.device_id !== given) {
    return res.status(401).json({ ok: false, reason: 'device_changed', error: 'ডিভাইস বদলেছে, আবার লগইন করো।' });
  }
  const did = (session && session.device_id) || given || null;
  if (did) touchDevice(user.id, did);
  const ent = getEntitlement(user, did);
  res.json({ ok: true, user: pubUser(user), plan: ent });
});

export default router;
