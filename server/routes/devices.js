import express from 'express';
import {
  db, authFromReq, MAX_DEVICES, getPlanRecord, addDevice, now,
  logDeviceEvent, countDeviceEvents, touchDevice, audit,
} from '../db.js';
import { cleanDeviceId, uaLabel } from '../util.js';

const router = express.Router();
const CHANGE_WINDOW = 30 * 86400000;
const MAX_REMOVES = 4;
const MAX_REGISTERS = 6;

function keyLockedDevice(user) {
  const p = getPlanRecord(user.id);
  if (!p || p.source !== 'key' || !p.order_id || !String(p.order_id).startsWith('key:')) return null;
  const k = db.prepare('SELECT * FROM serial_keys WHERE id = ?').get(Number(String(p.order_id).slice(4)));
  if (k && Number(k.max_devices) === 1) return k;
  return null;
}

router.get('/', (req, res) => {
  const { user } = authFromReq(req);
  if (!user) return res.status(401).json({ ok: false, error: 'not_logged_in' });
  const rows = db.prepare('SELECT device_id, label, created_at, last_seen_at FROM devices WHERE user_id = ? ORDER BY created_at').all(user.id);
  res.json({
    ok: true,
    devices: rows.map((d) => ({
      id: d.device_id,
      label: d.label || 'ডিভাইস',
      createdAt: d.created_at,
      lastSeenAt: d.last_seen_at || d.created_at,
    })),
  });
});

router.post('/register', (req, res) => {
  const { user, session } = authFromReq(req);
  if (!user) return res.status(401).json({ ok: false, error: 'not_logged_in' });
  const deviceId = cleanDeviceId(req.body && req.body.deviceId);
  if (!deviceId) return res.status(400).json({ ok: false, error: 'deviceId required' });
  if (session && session.device_id && session.device_id !== deviceId) {
    return res.status(403).json({ ok: false, reason: 'device_mismatch', error: 'ডিভাইস মিলছে না। আবার লগইন করো।' });
  }

  const plan = getPlanRecord(user.id);
  if (!plan || plan.plan !== 'lifetime') return res.json({ ok: true, reason: 'not_paid' });

  const locked = keyLockedDevice(user);
  if (locked && locked.bound_device_id !== deviceId) {
    return res.status(409).json({ ok: false, reason: 'key_device_locked', error: 'এই সিরিয়াল কী শুধু যে পিসিতে চালু হয়েছে সেখানেই কাজ করে।' });
  }

  const existing = db.prepare('SELECT 1 FROM devices WHERE user_id = ? AND device_id = ?').get(user.id, deviceId);
  if (existing) {
    touchDevice(user.id, deviceId);
    return res.json({ ok: true, reason: 'already' });
  }

  const count = db.prepare('SELECT COUNT(*) AS c FROM devices WHERE user_id = ?').get(user.id).c;
  if (count >= MAX_DEVICES) return res.status(409).json({ ok: false, reason: 'device_limit', error: '২ ডিভাইস লিমিট পূর্ণ। আগে পুরনো একটা ডিভাইস সরাও।' });

  if (countDeviceEvents(user.id, 'register', now() - CHANGE_WINDOW) >= MAX_REGISTERS) {
    return res.status(429).json({ ok: false, reason: 'device_change_limit', error: 'এক মাসে অনেকবার ডিভাইস যোগ করা হয়েছে। পরে চেষ্টা করো বা সাপোর্টে যোগাযোগ করো।' });
  }

  const r = addDevice(user.id, deviceId, uaLabel(req.headers['user-agent']));
  if (!r.ok) return res.status(409).json({ ok: false, reason: r.reason, error: 'ডিভাইস যোগ করা যায়নি।' });
  logDeviceEvent(user.id, deviceId, 'register');
  audit(user.email, 'device.register', deviceId, null);
  res.json({ ok: true, reason: 'added' });
});

router.post('/remove', (req, res) => {
  const { user, session } = authFromReq(req);
  if (!user) return res.status(401).json({ ok: false, error: 'not_logged_in' });
  const deviceId = cleanDeviceId(req.body && req.body.deviceId);
  if (!deviceId) return res.status(400).json({ ok: false, error: 'deviceId required' });

  if (session && session.device_id && session.device_id === deviceId) {
    return res.status(409).json({ ok: false, reason: 'current_device', error: 'বর্তমান ডিভাইস সরানো যাবে না। অন্য ডিভাইস সরাও।' });
  }
  const locked = keyLockedDevice(user);
  if (locked && locked.bound_device_id === deviceId) {
    return res.status(409).json({ ok: false, reason: 'key_device_locked', error: 'এই পিসি সিরিয়াল কী-এর সাথে বাঁধা, সরানো যাবে না।' });
  }
  const target = db.prepare('SELECT 1 FROM devices WHERE user_id = ? AND device_id = ?').get(user.id, deviceId);
  if (!target) return res.json({ ok: true, reason: 'not_found' });

  if (countDeviceEvents(user.id, 'remove', now() - CHANGE_WINDOW) >= MAX_REMOVES) {
    return res.status(429).json({ ok: false, reason: 'device_change_limit', error: 'এক মাসে অনেকবার ডিভাইস সরানো হয়েছে। পরে চেষ্টা করো।' });
  }

  db.prepare('DELETE FROM devices WHERE user_id = ? AND device_id = ?').run(user.id, deviceId);
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND device_id = ?').run(user.id, deviceId);
  logDeviceEvent(user.id, deviceId, 'remove');
  audit(user.email, 'device.remove', deviceId, null);
  res.json({ ok: true });
});

export default router;
