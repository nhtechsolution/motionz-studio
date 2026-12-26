import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import cors from 'cors';

import authRoutes from './routes/auth.js';
import orderRoutes from './routes/orders.js';
import deviceRoutes from './routes/devices.js';
import quotaRoutes from './routes/quota.js';
import brandkitRoutes from './routes/brandkit.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = (process.env.PORT && Number(process.env.PORT) > 0) ? Number(process.env.PORT) : 3002;

app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

app.use('/api/auth', authRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/devices', deviceRoutes);
app.use('/api/quota', quotaRoutes);
app.use('/api/brandkit', brandkitRoutes);

app.get('/api/health', (req, res) => res.json({ ok: true }));

const distDir = path.join(__dirname, '..', 'dist');
app.use(express.static(distDir));
app.use((req, res) => {
  if (req.path.startsWith('/api')) return res.status(404).json({ ok: false, error: 'not_found' });
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`MotionZ Pro backend listening on http://127.0.0.1:${PORT}`);
});
