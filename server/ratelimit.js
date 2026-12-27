// Simple in-memory rate limiter (per key + time window).
const buckets = new Map();

export function rateLimit({ windowMs = 60000, max = 10, key = (req) => req.ip, message = 'অনেকবার চেষ্টা হয়েছে। একটু পরে চেষ্টা করো।' } = {}) {
  return (req, res, next) => {
    const k = key(req);
    const t = Date.now();
    let b = buckets.get(k);
    if (!b || b.reset < t) {
      b = { count: 0, reset: t + windowMs };
      buckets.set(k, b);
    }
    b.count += 1;
    if (b.count > max) {
      res.set('Retry-After', String(Math.ceil((b.reset - t) / 1000)));
      return res.status(429).json({ ok: false, reason: 'rate_limit', error: message });
    }
    next();
  };
}

// Keep the map from growing forever.
setInterval(() => {
  const t = Date.now();
  for (const [k, b] of buckets) if (b.reset < t) buckets.delete(k);
}, 10 * 60 * 1000).unref?.();
