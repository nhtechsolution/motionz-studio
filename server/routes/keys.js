import express from 'express';
import {
  db, authFromReq, getPlanRecord, addDevice, now, audit, normalizeSerialKey,
} from '../db.js';
import { cleanDeviceId, uaLabel } from '../util.js';
import { rateLimit } from '../ratelimit.js';

const router = express.Router();
const limiter = rateLimit({
  windowMs: 10 * 60 * 1000, max: 25,
  key: (req) => 'keyact:' + req.ip,
  message: 'অনেকবার ভুল কী চেষ্টা হয়েছে। একটু পরে চেষ্টা করো।',
});
const KEY_RE = /^MZP-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

function applyKeyPlan(user, k, deviceId) {
  const t = now();
  addDevice(user.id, deviceId, uaLabel(null));
  const cur = getPlanRecord(user.id);
  // Do not downgrade an existing order/admin lifetime plan to a key plan.
  if (!(cur && cur.plan === 'lifetime' && cur.source && cur.source !== 'key')) {
    db.prepare(`INSERT INTO plans (user_id, plan, activated_at, order_id, source, expires_at) VALUES (?, 'lifetime', ?, ?, 'key', NULL)
      ON CONFLICT(user_id) DO UPDATE SET plan='lifetime', activated_at=excluded.activated_at, order_id=excluded.order_id, source='key', expires_at=NULL`)
      .run(user.id, k.activated_at || t, 'key:' + k.id);
  }
  db.prepare('UPDATE serial_keys SET activated_at = COALESCE(activated_at, ?) WHERE id = ?').run(t, k.id);
}

router.post('/activate', limiter, (req, res) => {
  const { user, session } = authFromReq(req);
  if (!user) return res.status(401).json({ ok: false, error: 'আগে লগইন করো।' });
  const deviceId = cleanDeviceId(req.body && req.body.deviceId);
  if (!deviceId) return res.status(400).json({ ok: false, error: 'ডিভাইস আইডি পাওয়া যায়নি। পেজ রিফ্রেশ করো।' });
  if (session && session.device_id && session.device_id !== deviceId) {
    return res.status(403).json({ ok: false, reason: 'device_mismatch', error: 'ডিভাইস মিলছে না। আবার লগইন করো।' });
  }
  const keyStr = normalizeSerialKey(req.body && req.body.key);
  if (!KEY_RE.test(keyStr)) {
    return res.status(400).json({ ok: false, error: 'সিরিয়াল কী-এর ফরম্যাট সঠিক নয় (MZP-XXXX-XXXX-XXXX-XXXX)।' });
  }
  const k = db.prepare('SELECT * FROM serial_keys WHERE key = ?').get(keyStr);
  if (!k) return res.status(404).json({ ok: false, error: 'এই সিরিয়াল কী পাওয়া যায়নি।' });
  if (k.status === 'revoked') return res.status(403).json({ ok: false, reason: 'key_revoked', error: 'এই সিরিয়াল কী বাতিল করা হয়েছে।' });
  if (k.expires_at && k.expires_at < now()) return res.status(410).json({ ok: false, reason: 'key_expired', error: 'এই সিরিয়াল কী-এর মেয়াদ শেষ।' });

  if (k.status === 'bound') {
    if (k.bound_device_id !== deviceId) {
      audit(user.email, 'key.locked_attempt', k.key, { deviceId });
      return res.status(409).json({ ok: false, reason: 'key_device_locked', error: 'এই কী শুধু যে পিসিতে চালু হয়েছে সেখানেই কাজ করে। অন্য পিসিতে চলবে না।' });
    }
    if (k.bound_user_id !== user.id) {
      return res.status(409).json({ ok: false, reason: 'key_other_user', error: 'এই কী অন্য অ্যাকাউন্টের সাথে বাঁধা।' });
    }
    applyKeyPlan(user, k, deviceId);
    return res.json({ ok: true, plan: 'lifetime', reason: 'already_bound' });
  }

  // Unused key: bind to this account + device.
  const existing = db.prepare('SELECT 1 FROM devices WHERE user_id = ? AND device_id = ?').get(user.id, deviceId);
  if (!existing) {
    const count = db.prepare('SELECT COUNT(*) AS c FROM devices WHERE user_id = ?').get(user.id).c;
    if (count >= 2) {
      const oldest = db.prepare('SELECT device_id FROM devices WHERE user_id = ? ORDER BY created_at ASC LIMIT 1').get(user.id);
      if (oldest) db.prepare('DELETE FROM devices WHERE user_id = ? AND device_id = ?').run(user.id, oldest.device_id);
    }
  }

  const t = now();
  const bind = db.transaction(() => {
    const upd = db.prepare("UPDATE serial_keys SET status = 'bound', bound_user_id = ?, bound_device_id = ?, bound_at = ?, activated_at = ? WHERE id = ? AND status = 'unused'")
      .run(user.id, deviceId, t, t, k.id);
    if (upd.changes !== 1) throw new Error('key_already_used');
  });
  try { bind(); } catch {
    return res.status(409).json({ ok: false, reason: 'key_already_used', error: 'এই কী এইমাত্র অন্য কেউ ব্যবহার করেছে।' });
  }
  addDevice(user.id, deviceId, uaLabel(req.headers['user-agent']));
  applyKeyPlan(user, k, deviceId);
  audit(user.email, 'key.activate', k.key, { deviceId, maxDevices: k.max_devices });
  res.json({ ok: true, plan: 'lifetime', reason: 'activated' });
});

export default router;
