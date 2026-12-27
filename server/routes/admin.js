import express from 'express';
import { db, normalizeEmail, createSerialKeys, now, audit } from '../db.js';
import { requireAdmin, actorOf } from '../adminauth.js';
import { allowDevOtp, mailProvider } from '../config.js';

const router = express.Router();
router.use(requireAdmin);

function safeParse(s) { try { return JSON.parse(s); } catch { return s; } }

router.get('/me', (req, res) => res.json({ ok: true, admin: true }));

router.get('/stats', (req, res) => {
  const one = (sql) => db.prepare(sql).get();
  res.json({
    ok: true,
    stats: {
      users: one('SELECT COUNT(*) AS c FROM users').c,
      lifetime: one("SELECT COUNT(*) AS c FROM plans WHERE plan = 'lifetime'").c,
      ordersPending: one("SELECT COUNT(*) AS c FROM orders WHERE status = 'pending'").c,
      ordersVerified: one("SELECT COUNT(*) AS c FROM orders WHERE status = 'verified'").c,
      revenue: one("SELECT COALESCE(SUM(amount), 0) AS s FROM orders WHERE status = 'verified'").s,
      keys: one('SELECT COUNT(*) AS c FROM serial_keys').c,
      keysUnused: one("SELECT COUNT(*) AS c FROM serial_keys WHERE status = 'unused'").c,
      projects: one('SELECT COUNT(*) AS c FROM projects').c,
      devOtp: allowDevOtp(req),
      mailProvider: mailProvider() || 'none',
      gatewayConfigured: !!(process.env.SSLCOMMERZ_STORE_ID && process.env.SSLCOMMERZ_STORE_PASSWD),
    },
  });
});

router.get('/users', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const rows = db.prepare(`SELECT u.id, u.email, u.name, u.role, u.email_verified, u.created_at,
      IFNULL(p.plan, 'free') AS plan, p.source, p.activated_at,
      (SELECT COUNT(*) FROM devices d WHERE d.user_id = u.id) AS devices,
      (SELECT COUNT(*) FROM orders o WHERE o.email = u.email) AS orders
    FROM users u LEFT JOIN plans p ON p.user_id = u.id
    ${q ? 'WHERE u.email LIKE ?' : ''}
    ORDER BY u.created_at DESC LIMIT 300`).all(...(q ? ['%' + q + '%'] : []));
  res.json({
    ok: true,
    users: rows.map((r) => ({
      id: r.id, email: r.email, name: r.name, role: r.role, verified: !!r.email_verified,
      plan: r.plan, source: r.source, devices: r.devices, orders: r.orders, createdAt: r.created_at,
    })),
  });
});

router.post('/users/:id/plan', (req, res) => {
  const id = Number(req.params.id);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!u) return res.status(404).json({ ok: false, error: 'user not found' });
  const plan = String((req.body && req.body.plan) || '');
  if (!['free', 'lifetime'].includes(plan)) return res.status(400).json({ ok: false, error: 'plan must be free or lifetime' });
  if (plan === 'free') {
    db.prepare("UPDATE plans SET plan = 'free', source = 'admin', activated_at = NULL, order_id = NULL, expires_at = NULL WHERE user_id = ?").run(id);
  } else {
    db.prepare(`INSERT INTO plans (user_id, plan, activated_at, order_id, source, expires_at) VALUES (?, 'lifetime', ?, NULL, 'admin', NULL)
      ON CONFLICT(user_id) DO UPDATE SET plan='lifetime', activated_at=excluded.activated_at, order_id=NULL, source='admin', expires_at=NULL`).run(id, now());
  }
  audit(actorOf(req), 'admin.set_plan', u.email, { plan });
  res.json({ ok: true, plan });
});

router.post('/users/:id/role', (req, res) => {
  const id = Number(req.params.id);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!u) return res.status(404).json({ ok: false, error: 'user not found' });
  const role = String((req.body && req.body.role) || '');
  if (!['user', 'admin', 'owner'].includes(role)) return res.status(400).json({ ok: false, error: 'invalid role' });
  const ownerEmail = normalizeEmail(process.env.OWNER_EMAIL || '');
  if (ownerEmail && u.email === ownerEmail && role !== 'owner') {
    return res.status(409).json({ ok: false, error: 'OWNER_EMAIL-কে ডিমোট করা যাবে না।' });
  }
  db.prepare('UPDATE users SET role = ?, updated_at = ? WHERE id = ?').run(role, now(), id);
  audit(actorOf(req), 'admin.set_role', u.email, { role });
  res.json({ ok: true, role });
});

router.post('/users/:id/reset-devices', (req, res) => {
  const id = Number(req.params.id);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!u) return res.status(404).json({ ok: false, error: 'user not found' });
  db.prepare('DELETE FROM devices WHERE user_id = ?').run(id);
  audit(actorOf(req), 'admin.reset_devices', u.email, null);
  res.json({ ok: true });
});

router.get('/keys', (req, res) => {
  const rows = db.prepare(`SELECT k.*, u.email AS bound_email FROM serial_keys k LEFT JOIN users u ON u.id = k.bound_user_id ORDER BY k.id DESC LIMIT 300`).all();
  res.json({
    ok: true,
    keys: rows.map((k) => ({
      id: k.id, key: k.key, plan: k.plan, maxDevices: k.max_devices, status: k.status, note: k.note,
      createdBy: k.created_by, createdAt: k.created_at, expiresAt: k.expires_at,
      boundUserId: k.bound_user_id, boundEmail: k.bound_email, boundDeviceId: k.bound_device_id,
      boundAt: k.bound_at, activatedAt: k.activated_at,
    })),
  });
});

router.post('/keys', (req, res) => {
  const { count, note, maxDevices, expiresInDays } = req.body || {};
  const n = Math.max(1, Math.min(50, Number(count) || 1));
  const md = Math.max(1, Math.min(2, Number(maxDevices) || 1));
  const days = Number(expiresInDays) || 0;
  const expiresAt = days > 0 ? now() + days * 86400000 : null;
  const keys = createSerialKeys({
    count: n, maxDevices: md,
    note: note ? String(note).slice(0, 200) : null,
    expiresAt, createdBy: actorOf(req),
  });
  audit(actorOf(req), 'admin.create_keys', null, { count: n, maxDevices: md, note: note || null });
  res.json({ ok: true, keys });
});

router.post('/keys/:id/revoke', (req, res) => {
  const id = Number(req.params.id);
  const k = db.prepare('SELECT * FROM serial_keys WHERE id = ?').get(id);
  if (!k) return res.status(404).json({ ok: false, error: 'key not found' });
  db.prepare("UPDATE serial_keys SET status = 'revoked' WHERE id = ?").run(id);
  if (k.bound_user_id) {
    const plan = db.prepare('SELECT * FROM plans WHERE user_id = ?').get(k.bound_user_id);
    if (plan && plan.order_id === 'key:' + id) {
      db.prepare("UPDATE plans SET plan = 'free', source = NULL, order_id = NULL, activated_at = NULL WHERE user_id = ?").run(k.bound_user_id);
    }
  }
  audit(actorOf(req), 'admin.revoke_key', k.key, { id });
  res.json({ ok: true });
});

router.get('/audit', (req, res) => {
  const rows = db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 100').all();
  res.json({
    ok: true,
    log: rows.map((r) => ({ id: r.id, actor: r.actor, action: r.action, target: r.target, meta: r.meta ? safeParse(r.meta) : null, createdAt: r.created_at })),
  });
});

export default router;
