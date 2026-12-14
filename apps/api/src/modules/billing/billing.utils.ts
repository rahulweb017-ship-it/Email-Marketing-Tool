// Billing maths with no I/O (unit tested): plan state, merging plans into limits, quotes and expiry dates.

export const TRIAL_DAYS = 14;

export const LIMIT_KEYS = [
  'max_contacts', 'max_emails_per_month', 'max_campaigns', 'max_automations', 'max_sending_configs', 'max_users', 'max_lists',
  'max_whatsapp_messages_per_month', 'max_whatsapp_accounts', 'max_ai_credits_per_month',
  'max_call_minutes_per_month', 'max_concurrent_calls', 'max_voice_numbers',
] as const;
export type LimitKey = typeof LIMIT_KEYS[number];
export type Limits = Record<LimitKey, number | null>;

/** During a free trial, things that cost real money are capped whatever the plan. */
export const TRIAL_CAPS: Partial<Record<LimitKey, number>> = {
  max_whatsapp_messages_per_month: 500,
  max_call_minutes_per_month: 15,
  max_ai_credits_per_month: 200,
};

/** Used where a plan doesn't set a value (and as the floor for an org without any plan). */
export const DEFAULT_LIMITS: Limits = {
  max_contacts: 500, max_emails_per_month: 1000, max_campaigns: null, max_automations: null, max_sending_configs: 1,
  max_users: 1, max_lists: 5, max_whatsapp_messages_per_month: 0, max_whatsapp_accounts: 0, max_ai_credits_per_month: 0,
  max_call_minutes_per_month: 0, max_concurrent_calls: 0, max_voice_numbers: 0,
};

export type BillingState = 'trial' | 'active' | 'paused' | 'legacy' | 'free';

export interface OrgBilling {
  plan_cycle: string | null;
  plan_expires_at: Date | string | null;
  trial_ends_at: Date | string | null;
}

/**
 * trial: in the 14 days. active: paid and not ended. paused: trial or paid period over.
 * legacy: a plan given by hand with no end date (never paused). free: on the Free plan (never ends).
 */
export function billingState(org: OrgBilling, now = new Date()): BillingState {
  if (org.plan_cycle === 'free') return 'free';
  if (org.plan_cycle === 'trial') {
    return org.trial_ends_at && new Date(org.trial_ends_at) > now ? 'trial' : 'paused';
  }
  if (!org.plan_expires_at) return 'legacy';
  return new Date(org.plan_expires_at) > now ? 'active' : 'paused';
}

/** When the current period ends (trial end or paid expiry), or null if it doesn't. */
export function periodEnd(org: OrgBilling): Date | null {
  const v = org.plan_cycle === 'trial' ? org.trial_ends_at : org.plan_expires_at;
  return v ? new Date(v) : null;
}

export interface PlanLimitsRow extends Partial<Record<LimitKey, number | null>> {
  features?: Record<string, boolean> | string | null;
}

const parseFeatures = (f: PlanLimitsRow['features']): Record<string, boolean> =>
  (typeof f === 'string' ? JSON.parse(f) : (f || {})) as Record<string, boolean>;

/**
 * The org's limits from its plan(s): each limit is the largest any of its plans gives (null = unlimited wins),
 * features are combined. Trial caps apply next, then the super-admin's per-org override, which always wins.
 * A paused org gets nothing: every limit 0 and every feature off, so sending and workers stop by themselves.
 */
export function mergePlanLimits(
  plans: PlanLimitsRow[],
  override: Partial<Record<LimitKey, number | null>> & { features?: Record<string, boolean> } = {},
  state: BillingState = 'legacy',
): Limits & { features: Record<string, boolean> } {
  const out = { ...DEFAULT_LIMITS } as Limits;
  const features: Record<string, boolean> = {};
  if (plans.length) {
    for (const k of LIMIT_KEYS) {
      let v: number | undefined;
      let unlimited = false;
      for (const p of plans) {
        const pv = p[k];
        if (pv === undefined) continue;
        if (pv === null) { unlimited = true; break; }
        v = v === undefined ? Number(pv) : Math.max(v, Number(pv));
      }
      if (unlimited) out[k] = null;
      else if (v !== undefined) out[k] = v;
    }
    for (const p of plans) {
      for (const [f, on] of Object.entries(parseFeatures(p.features))) if (on) features[f] = true;
      // A flag any plan sets to false stays false unless another plan turns it on
      for (const [f, on] of Object.entries(parseFeatures(p.features))) if (on === false && !(f in features)) features[f] = false;
    }
  }
  if (state === 'trial') {
    for (const [k, cap] of Object.entries(TRIAL_CAPS) as [LimitKey, number][]) {
      out[k] = out[k] === null ? cap : Math.min(out[k] as number, cap);
    }
  }
  for (const k of LIMIT_KEYS) if (override[k] !== undefined) out[k] = override[k] as number | null;
  const merged = { ...features, ...(override.features || {}) };

  if (state === 'paused') {
    for (const k of LIMIT_KEYS) out[k] = 0;
    const off: Record<string, boolean> = {};
    for (const f of new Set([...Object.keys(merged), 'email', 'automations', 'social', 'whatsapp', 'voice'])) off[f] = false;
    return { ...out, features: off };
  }
  return { ...out, features: merged };
}

export interface PricedPlan { id: string; kind: string; price_monthly: number | string; price_yearly: number | string; module_key?: string | null; is_active?: boolean }
export type Cycle = 'monthly' | 'yearly';

/** Price of a bundle, or of a set of module plans added together. */
export function quoteFor(selection: { bundle?: PricedPlan | null; modules?: PricedPlan[] }, cycle: Cycle): number {
  const price = (p: PricedPlan) => Number(cycle === 'yearly' ? p.price_yearly : p.price_monthly) || 0;
  if (selection.bundle) return price(selection.bundle);
  return (selection.modules || []).reduce((sum, p) => sum + price(p), 0);
}

/** End of a newly paid period. Paying early extends from the current end instead of losing days. */
export function nextExpiry(currentEnd: Date | string | null | undefined, cycle: Cycle, now = new Date()): Date {
  const start = currentEnd && new Date(currentEnd) > now ? new Date(currentEnd) : new Date(now);
  const end = new Date(start);
  if (cycle === 'yearly') end.setFullYear(end.getFullYear() + 1);
  else {
    const day = end.getDate();
    end.setMonth(end.getMonth() + 1);
    // 31 Jan + 1 month → 28/29 Feb, not 3 March
    if (end.getDate() < day) end.setDate(0);
  }
  return end;
}

export function trialEnd(now = new Date()): Date {
  return new Date(now.getTime() + TRIAL_DAYS * 86_400_000);
}

export function daysLeft(end: Date | string | null | undefined, now = new Date()): number | null {
  if (!end) return null;
  return Math.max(0, Math.ceil((new Date(end).getTime() - now.getTime()) / 86_400_000));
}

/** Which reminder (if any) is due: 3 days and 1 day before the end, once each. */
export function reminderDue(end: Date | null, remindedAt: Date | string | null | undefined, now = new Date()): '3d' | '1d' | null {
  if (!end || end <= now) return null;
  const hours = (end.getTime() - now.getTime()) / 3_600_000;
  const last = remindedAt ? new Date(remindedAt) : null;
  if (hours <= 24) {
    const oneDayMark = new Date(end.getTime() - 24 * 3_600_000);
    return !last || last < oneDayMark ? '1d' : null;
  }
  if (hours <= 72) {
    const threeDayMark = new Date(end.getTime() - 72 * 3_600_000);
    return !last || last < threeDayMark ? '3d' : null;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Top-up packs: extra AI credits / AI calling minutes for the current month, paid like plans.
// ---------------------------------------------------------------------------------------------

export interface TopupPack { key: string; label: string; ai_credits: number; call_minutes: number; price: number; price_starter?: number }

export const TOPUP_PACKS: TopupPack[] = [
  { key: 'ai_1000', label: '1,000 AI credits', ai_credits: 1000, call_minutes: 0, price: 299 },
  { key: 'ai_5000', label: '5,000 AI credits', ai_credits: 5000, call_minutes: 0, price: 999 },
  // Calling minutes cost more on Starter (₹7 a minute) than on Pro / Enterprise / the AI calling module (₹6)
  { key: 'calls_100', label: '100 AI calling minutes', ai_credits: 0, call_minutes: 100, price: 600, price_starter: 700 },
  { key: 'calls_500', label: '500 AI calling minutes', ai_credits: 0, call_minutes: 500, price: 3000, price_starter: 3500 },
];

export function topupPack(key: string): TopupPack | null {
  return TOPUP_PACKS.find((p) => p.key === key) ?? null;
}

/** What a pack costs an org whose bundle is `bundleName` (null for module plans). */
export function topupPrice(pack: TopupPack, bundleName: string | null | undefined): number {
  return bundleName === 'starter' && pack.price_starter ? pack.price_starter : pack.price;
}

/** The packs with the price this org pays. */
export function topupPacksFor(bundleName: string | null | undefined) {
  return TOPUP_PACKS.map(({ price_starter: _s, ...p }) => ({ ...p, price: topupPrice({ ...p, price_starter: _s }, bundleName) }));
}

/** A ₹0 plan (Free) is switched to straight away, never paid for. */
export function isFreePlan(p: { price_monthly: number | string; price_yearly: number | string } | null | undefined): boolean {
  return !!p && Number(p.price_monthly) === 0 && Number(p.price_yearly) === 0;
}

/** "YYYY-MM" in India time: the month a top-up approved at `now` counts towards. */
export function topupPeriod(now = new Date()): string {
  const ist = new Date(now.getTime() + 330 * 60_000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Adds this month's approved packs to the limits. Unlimited (null) stays unlimited; a paused account gets nothing. */
export function applyTopups<T extends Partial<Limits>>(limits: T, packs: { topup_ai_credits?: number | string; topup_call_minutes?: number | string }[], state: BillingState): T {
  if (state === 'paused' || packs.length === 0) return limits;
  const sum = (k: 'topup_ai_credits' | 'topup_call_minutes') => packs.reduce((n, p) => n + Number(p[k] || 0), 0);
  const out = { ...limits };
  const add = (key: 'max_ai_credits_per_month' | 'max_call_minutes_per_month', extra: number) => {
    if (extra > 0 && out[key] !== null) (out as Partial<Limits>)[key] = Number(out[key] || 0) + extra;
  };
  add('max_ai_credits_per_month', sum('topup_ai_credits'));
  add('max_call_minutes_per_month', sum('topup_call_minutes'));
  return out;
}
