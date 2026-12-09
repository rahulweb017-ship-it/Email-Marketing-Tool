import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { redis } from '../../config/redis.js';
import { db } from '../../config/database.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { getOrgLimits } from '../usage/usage.service.js';
import { MODULES, allowedWhenOff, type ModuleKey } from '../organization/modules.config.js';

export interface AuthUser {
  id: string;
  org_id: string | null;
  role: string;
  is_super_admin: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return next(new AppError(401, 'Missing or invalid authorization header'));
  }

  const token = header.substring(7);
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as {
      sub: string;
      org_id: string | null;
      role: string;
      is_super_admin?: boolean;
    };
    req.user = {
      id: decoded.sub,
      org_id: decoded.org_id,
      role: decoded.role,
      is_super_admin: decoded.is_super_admin || false,
    };
    next();
  } catch {
    next(new AppError(401, 'Invalid or expired token'));
  }
}

export function requireRole(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, 'Authentication required'));
    }
    if (!roles.includes(req.user.role)) {
      return next(new AppError(403, 'Insufficient permissions'));
    }
    next();
  };
}

export function requireSuperAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user?.is_super_admin) {
    return next(new AppError(403, 'Super admin access required'));
  }
  next();
}

/** What a paused organization can still do: sign in, see billing / its org / notifications, and pay. */
export function allowedWhenPaused(method: string, url: string): boolean {
  const path = url.split('?')[0].replace(/^\/api\/v1/, '');
  if (/^\/(auth|billing|notifications)(\/|$)/.test(path)) return true;
  return method === 'GET' && /^\/organization\/?$/.test(path);
}

export async function checkTenantStatus(req: Request, _res: Response, next: NextFunction) {
  // Super admins without org_id skip tenant check
  if (req.user?.is_super_admin && !req.user.org_id) {
    return next();
  }

  const orgId = req.user?.org_id;
  if (!orgId) {
    return next(new AppError(403, 'No organization associated with this account'));
  }

  try {
    // Check Redis cache first (60s TTL)
    const cacheKey = `org:status:${orgId}`;
    let status = await redis.get(cacheKey);

    if (!status) {
      const org = await db('organizations').where('id', orgId).select('status').first();
      if (!org) {
        return next(new AppError(404, 'Organization not found'));
      }
      status = org.status;
      await redis.set(cacheKey, status, 'EX', 60);
    }

    if (status !== 'active') {
      return next(new AppError(403, 'Your organization has been suspended. Contact support.'));
    }

    // Trial or paid period over: only billing (and signing in, reading the org, notifications) still works
    if (!allowedWhenPaused(req.method, req.originalUrl)) {
      const limits = await getOrgLimits(orgId);
      if (limits.billing?.state === 'paused') {
        const msg = limits.billing.cycle === 'trial'
          ? 'Your free trial has ended. Choose a plan in Plan & billing to continue. Your data is safe.'
          : 'Your plan has ended. Renew in Plan & billing to continue. Your data is safe.';
        return next(new AppError(402, msg, { code: 'plan_expired' }));
      }
    }

    next();
  } catch (err) {
    // If Redis/DB fails, allow through (don't block legitimate users on infra failure)
    next();
  }
}

/** Block the route unless the org's plan (or limits_override) enables the named feature flag. */
export function requireFeature(feature: string) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    if (req.user?.is_super_admin && !req.user.org_id) return next();
    const orgId = req.user?.org_id;
    if (!orgId) return next(new AppError(403, 'No organization associated with this account'));
    try {
      const limits = await getOrgLimits(orgId);
      if (!limits.features?.[feature]) {
        return next(new AppError(402, 'This feature is not included in your plan. Upgrade to use it.'));
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Blocks changes in a module the organization has switched off (Settings → Modules).
 * Reads and stop-type actions (pause/cancel/stop…) still work, and nothing already running is touched:
 * public webhooks, API-key sends and the workers don't go through this.
 */
export function requireModule(key: ModuleKey) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const orgId = req.user?.org_id;
    if (!orgId || allowedWhenOff(req.method, req.path)) return next();
    try {
      const limits = await getOrgLimits(orgId);
      const state = limits.modules?.[key];
      if (!state || state.enabled) return next();
      const label = MODULES.find((m) => m.key === key)?.label || key;
      // Reads still work for a module outside the plan (e.g. after a downgrade); changes need an upgrade
      if (!state.in_plan) return next(new AppError(402, `${label} isn't in your plan. Choose a plan that includes it in Settings → Plan & billing.`));
      next(new AppError(403, `${label} is switched off for your organization. An admin can turn it on in Settings → Modules.`));
    } catch (err) {
      next(err);
    }
  };
}
