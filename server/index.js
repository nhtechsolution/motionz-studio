import './env.js';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import cors from 'cors';

import authRoutes from './routes/auth.js';
import orderRoutes from './routes/orders.js';
import deviceRoutes from './routes/devices.js';
import quotaRoutes from './routes/quota.js';
import brandkitRoutes from './routes/brandkit.js';
import adminRoutes from './routes/admin.js';
import keyRoutes from './routes/keys.js';
import projectRoutes from './routes/projects.js';
import paymentRoutes from './routes/payments.js';
import { promoteOwner } from './db.js';
import { getAdminToken, adminTokenFile, publicConfig } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = (process.env.PORT && Number(process.env.PORT) > 0) ? Number(process.env.PORT) : 3002;

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

app.use('/api/auth', authRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/devices', deviceRoutes);
app.use('/api/quota', quotaRoutes);
app.use('/api/brandkit', brandkitRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/keys', keyRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/payments', paymentRoutes);

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.get('/api/config', (req, res) => res.json({ ok: true, ...publicConfig(req) }));

const distDir = path.join(__dirname, '..', 'dist');
app.use(express.static(distDir));
app.use((req, res) => {
  if (req.path.startsWith('/api')) return res.status(404).json({ ok: false, error: 'not_found' });
  res.sendFile(path.join(distDir, 'index.html'));
});

// JSON/body errors → JSON response
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err && err.type === 'entity.too.large') return res.status(413).json({ ok: false, error: 'ডেটা অনেক বড়।' });
  if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) return res.status(400).json({ ok: false, error: 'অনুরোধ ঠিক নয়।' });
  console.error(err);
  res.status(500).json({ ok: false, error: 'সার্ভার ত্রুটি।' });
});

promoteOwner();
getAdminToken();

app.listen(PORT, '127.0.0.1', () => {
  console.log(`MotionZ Pro backend listening on http://127.0.0.1:${PORT}`);
  if (!process.env.ADMIN_TOKEN) console.log(`Admin token file: ${adminTokenFile()}`);
});
