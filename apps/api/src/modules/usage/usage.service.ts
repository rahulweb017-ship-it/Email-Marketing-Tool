import { db } from '../../config/database.js';
import { redis } from '../../config/redis.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { effectiveModules, type ModuleMap } from '../organization/modules.config.js';
import { applyTopups, billingState, mergePlanLimits, periodEnd, topupPeriod, LIMIT_KEYS, type BillingState, type LimitKey } from '../billing/billing.utils.js';

export interface OrgBillingInfo {
  state: BillingState;
  cycle: string | null;
  plan_id: string | null;
  plan_name: string | null;
  plan_display_name: string | null;
  addon_plan_ids: string[];
  addon_names: string[];
  trial_ends_at: string | null;
  plan_expires_at: string | null;
  /** End of the current trial or paid period (null = doesn't end) */
  period_end: string | null;
}

type NumericLimits = Omit<Record<LimitKey, number>, 'max_campaigns' | 'max_automations'>;

export interface OrgLimits extends NumericLimits {
  max_campaigns: number | null;
  max_automations: number | null;
  features: Record<string, boolean>;
  /** Which app modules the org can use (plan) and has switched on (organizations.settings.modules) */
  modules: ModuleMap;
  billing: OrgBillingInfo;
}

function getCurrentPeriod(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

const UNLIMITED = 1_000_000_000_000;
const parseJson = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : (v || {}));

export async function getOrgLimits(orgId: string): Promise<OrgLimits> {
  const cacheKey = `org:limits:${orgId}`;
  const cached = await redis.get(cacheKey);
  if (cached) {
    return JSON.parse(cached);
  }

  const org = await db('organizations').where('id', orgId)
    .first('plan_id', 'addon_plan_ids', 'plan_cycle', 'plan_expires_at', 'trial_ends_at', 'limits_override', 'settings');
  if (!org) {
    throw new AppError(404, 'Organization not found');
  }

  // The base plan plus any module plans picked with "Build your own"
  const addonIds: string[] = Array.isArray(org.addon_plan_ids) ? org.addon_plan_ids : [];
  const planIds = [org.plan_id, ...addonIds].filter(Boolean) as string[];
  const plans = planIds.length ? await db('plans').whereIn('id', planIds) : [];
  const basePlan = plans.find((p: any) => p.id === org.plan_id) || null;
  const addons = addonIds.map((id) => plans.find((p: any) => p.id === id)).filter(Boolean) as any[];

  const now = new Date();
  const state = billingState(org, now);
  // Top-up packs bought for this month add to AI credits / call minutes
  const packs = await db('plan_requests').where({ org_id: orgId, kind: 'topup', status: 'approved', topup_period: topupPeriod(now) })
    .select('topup_ai_credits', 'topup_call_minutes');
  const merged = applyTopups(mergePlanLimits(plans, parseJson(org.limits_override), state), packs, state);
  const end = periodEnd(org);
  const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null);

  // Callers compare against numbers: "unlimited" (null) becomes a very large number, except campaigns / automations
  const numeric = { ...merged } as Record<string, unknown>;
  for (const k of LIMIT_KEYS) {
    if (k !== 'max_campaigns' && k !== 'max_automations' && numeric[k] === null) numeric[k] = UNLIMITED;
  }
  const limits: OrgLimits = {
    ...(numeric as unknown as OrgLimits),
    modules: {} as ModuleMap,
    billing: {
      state,
      cycle: org.plan_cycle ?? null,
      plan_id: org.plan_id ?? null,
      plan_name: basePlan?.name ?? null,
      plan_display_name: basePlan?.display_name ?? null,
      addon_plan_ids: addonIds,
      addon_names: addons.map((p) => p.display_name),
      trial_ends_at: iso(org.trial_ends_at),
      plan_expires_at: iso(org.plan_expires_at),
      period_end: end ? end.toISOString() : null,
    },
  };
  limits.modules = effectiveModules(limits.features, parseJson(org.settings));

  // Cache for 5 minutes, or until the trial / paid period ends if that's sooner
  const ttl = end && end > now ? Math.max(1, Math.min(300, Math.ceil((end.getTime() - now.getTime()) / 1000))) : 300;
  await redis.set(cacheKey, JSON.stringify(limits), 'EX', ttl);
  return limits;
}

export async function getOrgUsage(orgId: string) {
  const period = getCurrentPeriod();

  // Get email count from Redis (fast path)
  const redisEmailKey = `org:emails:${orgId}:${period}`;
  const emailsSentRedis = parseInt(await redis.get(redisEmailKey) || '0');

  // Get DB usage record
  const usage = await db('usage_tracking')
    .where({ org_id: orgId, period })
    .first();

  // Get live counts
  const [contactCount] = await db('contacts').where('org_id', orgId).count('id as count');
  const [userCount] = await db('users').where('org_id', orgId).where('is_active', true).count('id as count');

  return {
    period,
    emails_sent: Math.max(emailsSentRedis, usage?.emails_sent || 0),
    contacts_stored: parseInt(String(contactCount?.count || '0')),
    campaigns_created: usage?.campaigns_created || 0,
    automations_created: usage?.automations_created || 0,
    active_users: parseInt(String(userCount?.count || '0')),
  };
}

export async function checkContactLimit(orgId: string): Promise<void> {
  const limits = await getOrgLimits(orgId);
  const [result] = await db('contacts').where('org_id', orgId).count('id as count');
  const currentCount = parseInt(String(result?.count || '0'));

  if (currentCount >= limits.max_contacts) {
    throw new AppError(402, `Contact limit reached (${limits.max_contacts}). Upgrade your plan to add more contacts.`);
  }
}

export async function checkEmailLimit(orgId: string, additionalCount: number = 0): Promise<void> {
  const limits = await getOrgLimits(orgId);
  const period = getCurrentPeriod();
  const redisKey = `org:emails:${orgId}:${period}`;
  const currentCount = parseInt(await redis.get(redisKey) || '0');

  if (currentCount + additionalCount > limits.max_emails_per_month) {
    throw new AppError(402, `Monthly email limit reached (${limits.max_emails_per_month}). Upgrade your plan to send more emails.`);
  }
}

export async function checkUserLimit(orgId: string): Promise<void> {
  const limits = await getOrgLimits(orgId);
  const [result] = await db('users').where('org_id', orgId).where('is_active', true).count('id as count');
  const currentCount = parseInt(String(result?.count || '0'));

  if (currentCount >= limits.max_users) {
    throw new AppError(402, `User limit reached (${limits.max_users}). Upgrade your plan to add more users.`);
  }
}

export async function incrementEmailCounter(orgId: string, count: number = 1): Promise<void> {
  const period = getCurrentPeriod();
  const redisKey = `org:emails:${orgId}:${period}`;
  await redis.incrby(redisKey, count);
  // Set TTL of 40 days if not already set
  const ttl = await redis.ttl(redisKey);
  if (ttl === -1) {
    await redis.expire(redisKey, 40 * 24 * 60 * 60);
  }
}

export async function getWhatsAppUsage(orgId: string): Promise<number> {
  return parseInt(await redis.get(`org:wa:${orgId}:${getCurrentPeriod()}`) || '0');
}

export async function checkWhatsAppLimit(orgId: string, additionalCount: number = 0): Promise<void> {
  const limits = await getOrgLimits(orgId);
  const currentCount = await getWhatsAppUsage(orgId);
  if (currentCount + additionalCount > limits.max_whatsapp_messages_per_month) {
    throw new AppError(402, `Monthly WhatsApp message limit reached (${limits.max_whatsapp_messages_per_month}). Upgrade your plan to send more messages.`);
  }
}

export async function incrementWhatsAppCounter(orgId: string, count: number = 1): Promise<void> {
  const redisKey = `org:wa:${orgId}:${getCurrentPeriod()}`;
  await redis.incrby(redisKey, count);
  const ttl = await redis.ttl(redisKey);
  if (ttl === -1) {
    await redis.expire(redisKey, 40 * 24 * 60 * 60);
  }
}

// ─── AI voice calls: minutes per month ───

export async function getCallMinutesUsage(orgId: string): Promise<number> {
  return parseInt(await redis.get(`org:voice:${orgId}:${getCurrentPeriod()}`) || '0');
}

/** Throws 402 once the month's call minutes are used up. */
export async function checkCallMinutes(orgId: string): Promise<void> {
  const limits = await getOrgLimits(orgId);
  const used = await getCallMinutesUsage(orgId);
  if (used >= limits.max_call_minutes_per_month) {
    throw new AppError(402, `Monthly AI call minutes used up (${limits.max_call_minutes_per_month}). Upgrade your plan to make more calls.`);
  }
}

export async function incrementCallMinutes(orgId: string, minutes: number): Promise<void> {
  if (minutes <= 0) return;
  const redisKey = `org:voice:${orgId}:${getCurrentPeriod()}`;
  await redis.incrby(redisKey, minutes);
  const ttl = await redis.ttl(redisKey);
  if (ttl === -1) await redis.expire(redisKey, 40 * 24 * 60 * 60);
}

export async function syncUsageToDB(): Promise<void> {
  const period = getCurrentPeriod();

  // Get all active orgs
  const orgs = await db('organizations').where('status', 'active').select('id');

  for (const org of orgs) {
    const redisKey = `org:emails:${org.id}:${period}`;
    const emailsSent = parseInt(await redis.get(redisKey) || '0');

    // Count contacts
    const [contactResult] = await db('contacts').where('org_id', org.id).count('id as count');
    const contactsStored = parseInt(String(contactResult?.count || '0'));

    // Upsert usage_tracking
    const existing = await db('usage_tracking').where({ org_id: org.id, period }).first();
    if (existing) {
      await db('usage_tracking').where('id', existing.id).update({
        emails_sent: Math.max(emailsSent, existing.emails_sent),
        contacts_stored: contactsStored,
        updated_at: new Date(),
      });
    } else {
      await db('usage_tracking').insert({
        org_id: org.id,
        period,
        emails_sent: emailsSent,
        contacts_stored: contactsStored,
      });
    }
  }
}

/** Invalidate cached limits (call after super admin updates plan/limits) */
export async function invalidateLimitsCache(orgId: string): Promise<void> {
  await redis.del(`org:limits:${orgId}`);
}

/** Invalidate cached status (call after super admin changes org status) */
export async function invalidateStatusCache(orgId: string): Promise<void> {
  await redis.del(`org:status:${orgId}`);
}
