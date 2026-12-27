// Shared plan activation helpers (payment orders).
import { db, getOrCreateUser, addDevice, now, audit } from './db.js';

export function activateOrder(order, { by = 'system', deviceId = null } = {}) {
  const t = now();
  db.prepare("UPDATE orders SET status = 'verified', verified_at = ?, verified_by = ? WHERE id = ?").run(t, String(by), order.id);
  const user = getOrCreateUser(order.email);
  db.prepare("UPDATE orders SET user_id = COALESCE(user_id, ?) WHERE id = ?").run(user.id, order.id);
  db.prepare(`INSERT INTO plans (user_id, plan, activated_at, order_id, source, expires_at) VALUES (?, 'lifetime', ?, ?, 'order', NULL)
    ON CONFLICT(user_id) DO UPDATE SET plan='lifetime', activated_at=excluded.activated_at, order_id=excluded.order_id, source=excluded.source, expires_at=NULL`)
    .run(user.id, t, order.id);
  const did = deviceId || order.device_id;
  if (did) addDevice(user.id, did, null);
  audit(by, 'order.verify', order.id, { email: order.email, deviceId: did });
  return user;
}

export function rejectOrder(order, { by = 'system' } = {}) {
  db.prepare("UPDATE orders SET status = 'rejected', verified_at = ?, verified_by = ? WHERE id = ?").run(now(), String(by), order.id);
  audit(by, 'order.reject', order.id, { email: order.email });
}
