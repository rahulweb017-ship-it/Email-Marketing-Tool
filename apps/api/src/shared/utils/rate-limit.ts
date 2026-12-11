import type { Request } from 'express';
import { redis } from '../../config/redis.js';

/**
 * The web app reaches the API through the Vite proxy (xfwd on), which appends the
 * caller's address last; earlier entries are client-supplied and can be forged.
 */
export function clientIp(req: Request): string | null {
  const fwd = req.headers['x-forwarded-for'];
  const raw = Array.isArray(fwd) ? fwd.join(',') : fwd;
  const last = raw?.split(',').map((s) => s.trim()).filter(Boolean).pop();
  return (last || req.ip || null)?.slice(0, 64) ?? null;
}

/** Counts one hit on `key`; true once more than `max` hits happened within `windowSeconds`. */
export async function hitLimit(key: string, max: number, windowSeconds = 3600): Promise<boolean> {
  try {
    const n = await redis.incr(key);
    if (n === 1) await redis.expire(key, windowSeconds);
    return n > max;
  } catch {
    // Redis being down should not stop real submissions from being saved
    return false;
  }
}
