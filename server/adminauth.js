import { authFromReq, safeEqual } from './db.js';
import { getAdminToken } from './config.js';

// Admin access: valid x-admin-token header OR a logged-in owner/admin session.
export function requireAdmin(req, res, next) {
  const tok = req.headers['x-admin-token'];
  if (tok && safeEqual(String(tok), getAdminToken())) return next();
  const { user } = authFromReq(req);
  if (user && (user.role === 'owner' || user.role === 'admin')) return next();
  return res.status(401).json({ ok: false, reason: 'admin_only', error: 'অ্যাডমিন অ্যাক্সেস দরকার।' });
}

export function actorOf(req) {
  const { user } = authFromReq(req);
  if (user) return user.email;
  return 'admin-token';
}
