import express from 'express';
import crypto from 'crypto';
import { db, authFromReq, now } from '../db.js';

const router = express.Router();
const MAX_PROJECTS = 30;
const MAX_BYTES = 4 * 1024 * 1024;

function authUser(req, res) {
  const { user } = authFromReq(req);
  if (!user) {
    res.status(401).json({ ok: false, error: 'আগে লগইন করো।' });
    return null;
  }
  return user;
}

router.get('/', (req, res) => {
  const user = authUser(req, res);
  if (!user) return;
  const rows = db.prepare('SELECT id, name, LENGTH(data) AS size, created_at, updated_at FROM projects WHERE user_id = ? ORDER BY updated_at DESC').all(user.id);
  res.json({
    ok: true,
    projects: rows.map((r) => ({ id: r.id, name: r.name, size: r.size, createdAt: r.created_at, updatedAt: r.updated_at })),
  });
});

router.get('/:id', (req, res) => {
  const user = authUser(req, res);
  if (!user) return;
  const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id);
  if (!row || row.user_id !== user.id) return res.status(404).json({ ok: false, error: 'প্রজেক্ট পাওয়া যায়নি।' });
  let data = null;
  try { data = JSON.parse(row.data); } catch { data = null; }
  res.json({ ok: true, project: { id: row.id, name: row.name, data, createdAt: row.created_at, updatedAt: row.updated_at } });
});

router.post('/', (req, res) => {
  const user = authUser(req, res);
  if (!user) return;
  const { id, name, data } = req.body || {};
  if (!data || typeof data !== 'object') return res.status(400).json({ ok: false, error: 'প্রজেক্ট ডেটা নেই।' });
  let json;
  try { json = JSON.stringify(data); } catch { return res.status(400).json({ ok: false, error: 'ডেটা সেভ করা যায়নি।' }); }
  if (json.length > MAX_BYTES) return res.status(413).json({ ok: false, error: 'প্রজেক্ট অনেক বড় (৪ MB সীমা)।' });
  const cleanName = String(name || 'আমার প্রজেক্ট').trim().slice(0, 80) || 'আমার প্রজেক্ট';
  const t = now();

  if (id) {
    const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(String(id));
    if (!row || row.user_id !== user.id) return res.status(404).json({ ok: false, error: 'প্রজেক্ট পাওয়া যায়নি।' });
    db.prepare('UPDATE projects SET name = ?, data = ?, updated_at = ? WHERE id = ?').run(cleanName, json, t, row.id);
    return res.json({ ok: true, project: { id: row.id, name: cleanName, updatedAt: t } });
  }

  const count = db.prepare('SELECT COUNT(*) AS c FROM projects WHERE user_id = ?').get(user.id).c;
  if (count >= MAX_PROJECTS) return res.status(409).json({ ok: false, error: 'সর্বোচ্চ ৩০টা প্রজেক্ট রাখা যায়। আগে কিছু ডিলিট করো।' });
  const pid = 'prj_' + crypto.randomBytes(8).toString('hex');
  db.prepare('INSERT INTO projects (id, user_id, name, data, created_at, updated_at) VALUES (?,?,?,?,?,?)').run(pid, user.id, cleanName, json, t, t);
  res.json({ ok: true, project: { id: pid, name: cleanName, updatedAt: t } });
});

router.delete('/:id', (req, res) => {
  const user = authUser(req, res);
  if (!user) return;
  const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id);
  if (!row || row.user_id !== user.id) return res.status(404).json({ ok: false, error: 'প্রজেক্ট পাওয়া যায়নি।' });
  db.prepare('DELETE FROM projects WHERE id = ?').run(row.id);
  res.json({ ok: true });
});

export default router;
