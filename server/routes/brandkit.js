import express from 'express';
import { db, authFromReq, getOrCreateUser } from '../db.js';

const router = express.Router();

router.get('/', (req, res) => {
  const { user } = authFromReq(req);
  if (!user) return res.status(401).json({ ok: false, error: 'not_logged_in' });
  const row = db.prepare('SELECT logo, accent, font, updated_at FROM brand_kits WHERE user_id = ?').get(user.id);
  res.json({ ok: true, brandKit: row ? { logo: row.logo, accent: row.accent, font: row.font, updatedAt: row.updated_at } : null });
});

router.post('/', (req, res) => {
  const { user } = authFromReq(req);
  if (!user) return res.status(401).json({ ok: false, error: 'not_logged_in' });
  const { logo, accent, font } = req.body || {};
  const t = Date.now();
  db.prepare('INSERT INTO brand_kits (user_id, logo, accent, font, updated_at) VALUES (?,?,?, ?,?) ON CONFLICT(user_id) DO UPDATE SET logo=excluded.logo, accent=excluded.accent, font=excluded.font, updated_at=excluded.updated_at').run(
    user.id, logo || null, accent || null, font || null, t
  );
  res.json({ ok: true, brandKit: { logo: logo || null, accent: accent || null, font: font || null, updatedAt: t } });
});

export default router;
