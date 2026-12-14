import { describe, expect, it } from 'vitest';
import { applyTopups, billingState, daysLeft, isFreePlan, mergePlanLimits, nextExpiry, quoteFor, reminderDue, topupPack, topupPacksFor, topupPeriod, topupPrice } from './billing.utils.js';

const now = new Date('2026-12-10T10:00:00Z');

describe('billingState', () => {
  it('reads trial, active, paused and legacy', () => {
    expect(billingState({ plan_cycle: 'trial', trial_ends_at: '2026-12-20T00:00:00Z', plan_expires_at: null }, now)).toBe('trial');
    expect(billingState({ plan_cycle: 'trial', trial_ends_at: '2026-12-01T00:00:00Z', plan_expires_at: null }, now)).toBe('paused');
    expect(billingState({ plan_cycle: 'monthly', trial_ends_at: null, plan_expires_at: '2027-01-10T00:00:00Z' }, now)).toBe('active');
    expect(billingState({ plan_cycle: 'yearly', trial_ends_at: null, plan_expires_at: '2026-12-09T00:00:00Z' }, now)).toBe('paused');
    expect(billingState({ plan_cycle: null, trial_ends_at: null, plan_expires_at: null }, now)).toBe('legacy');
  });
});

describe('mergePlanLimits', () => {
  const email = { max_contacts: 10000, max_emails_per_month: 50000, max_whatsapp_messages_per_month: 0, max_campaigns: null, features: { email: true, whatsapp: false } };
  const wa = { max_contacts: 10000, max_emails_per_month: 0, max_whatsapp_messages_per_month: 10000, max_campaigns: 5, features: { whatsapp: true, email: false } };

  it('takes the largest limit of each plan, unlimited wins, and combines features', () => {
    const m = mergePlanLimits([email, wa]);
    expect(m.max_emails_per_month).toBe(50000);
    expect(m.max_whatsapp_messages_per_month).toBe(10000);
    expect(m.max_campaigns).toBeNull();
    expect(m.features.email).toBe(true);
    expect(m.features.whatsapp).toBe(true);
  });
  it('caps costly limits during a trial', () => {
    const m = mergePlanLimits([{ max_whatsapp_messages_per_month: 200000, max_call_minutes_per_month: 1000, max_ai_credits_per_month: null, max_contacts: 200000 }], {}, 'trial');
    expect(m.max_whatsapp_messages_per_month).toBe(500);
    expect(m.max_call_minutes_per_month).toBe(15);
    expect(m.max_ai_credits_per_month).toBe(200);
    expect(m.max_contacts).toBe(200000);
  });
  it('lets the per-org override win, even over trial caps', () => {
    const m = mergePlanLimits([email], { max_contacts: 999, max_ai_credits_per_month: 5000, features: { voice: true } }, 'trial');
    expect(m.max_contacts).toBe(999);
    expect(m.max_ai_credits_per_month).toBe(5000);
    expect(m.features.voice).toBe(true);
  });
  it('gives a paused org nothing', () => {
    const m = mergePlanLimits([email, wa], { max_contacts: 999 }, 'paused');
    expect(m.max_contacts).toBe(0);
    expect(m.max_campaigns).toBe(0);
    expect(m.features.email).toBe(false);
    expect(m.features.whatsapp).toBe(false);
  });
});

describe('quoteFor', () => {
  const pro = { id: 'p', kind: 'bundle', price_monthly: '4999.00', price_yearly: '49990.00' };
  const mods = [
    { id: 'e', kind: 'module', price_monthly: 799, price_yearly: 7990 },
    { id: 'w', kind: 'module', price_monthly: 999, price_yearly: 9990 },
  ];
  it('prices a bundle or adds up modules', () => {
    expect(quoteFor({ bundle: pro }, 'monthly')).toBe(4999);
    expect(quoteFor({ bundle: pro }, 'yearly')).toBe(49990);
    expect(quoteFor({ modules: mods }, 'monthly')).toBe(1798);
    expect(quoteFor({ modules: mods }, 'yearly')).toBe(17980);
  });
});

describe('nextExpiry', () => {
  it('adds a month or a year from today', () => {
    expect(nextExpiry(null, 'monthly', now).toISOString()).toBe('2027-01-10T10:00:00.000Z');
    expect(nextExpiry('2026-11-01T00:00:00Z', 'yearly', now).toISOString()).toBe('2027-12-10T10:00:00.000Z');
  });
  it('extends from a future end so paying early loses nothing', () => {
    expect(nextExpiry('2026-12-20T10:00:00Z', 'monthly', now).toISOString()).toBe('2027-01-20T10:00:00.000Z');
  });
  it('keeps month ends sensible', () => {
    const end = nextExpiry(null, 'monthly', new Date(2027, 0, 31, 12));
    expect(end.getMonth()).toBe(1);
    expect(end.getDate()).toBeGreaterThanOrEqual(28);
  });
});

describe('reminders and days left', () => {
  const end = new Date('2026-12-12T10:00:00Z');
  it('reminds 3 days and 1 day before, once each', () => {
    expect(reminderDue(end, null, now)).toBe('3d');
    expect(reminderDue(end, '2026-12-10T09:00:00Z', now)).toBeNull();
    expect(reminderDue(end, '2026-12-10T09:00:00Z', new Date('2026-12-11T12:00:00Z'))).toBe('1d');
    expect(reminderDue(end, '2026-12-11T12:00:00Z', new Date('2026-12-11T20:00:00Z'))).toBeNull();
    expect(reminderDue(new Date('2026-12-30T00:00:00Z'), null, now)).toBeNull();
  });
  it('counts days left, rounding up', () => {
    expect(daysLeft(end, now)).toBe(2);
    expect(daysLeft('2026-12-01T00:00:00Z', now)).toBe(0);
    expect(daysLeft(null, now)).toBeNull();
  });
});

describe('top-ups', () => {
  it('adds this month\'s packs to AI credits and call minutes', () => {
    const limits = { max_ai_credits_per_month: 1000, max_call_minutes_per_month: 30, max_contacts: 10000 };
    const out = applyTopups(limits, [{ topup_ai_credits: 1000, topup_call_minutes: 0 }, { topup_ai_credits: '0', topup_call_minutes: '100' }], 'active');
    expect(out).toEqual({ max_ai_credits_per_month: 2000, max_call_minutes_per_month: 130, max_contacts: 10000 });
  });

  it('keeps unlimited unlimited and gives a paused account nothing', () => {
    expect(applyTopups({ max_ai_credits_per_month: null }, [{ topup_ai_credits: 500 }], 'legacy').max_ai_credits_per_month).toBeNull();
    expect(applyTopups({ max_ai_credits_per_month: 0 }, [{ topup_ai_credits: 500 }], 'paused').max_ai_credits_per_month).toBe(0);
  });

  it('counts the month in India time', () => {
    expect(topupPeriod(new Date('2026-12-31T19:00:00Z'))).toBe('2027-01');
    expect(topupPeriod(new Date('2026-12-31T18:00:00Z'))).toBe('2026-12');
  });

  it('knows the packs', () => {
    expect(topupPack('calls_500')).toMatchObject({ call_minutes: 500, price: 3000 });
    expect(topupPack('nope')).toBeNull();
  });
});

describe('Free plan and per-plan pack prices', () => {
  it('an org on Free is in the free state and never ends', () => {
    expect(billingState({ plan_cycle: 'free', plan_expires_at: null, trial_ends_at: null })).toBe('free');
    expect(billingState({ plan_cycle: 'free', plan_expires_at: '2000-01-01', trial_ends_at: null })).toBe('free');
  });

  it('Free plan limits apply as normal (no trial caps, not zeroed)', () => {
    const out = mergePlanLimits([{ max_contacts: 500, max_emails_per_month: 2000, features: { email: true, whatsapp: false } }], {}, 'free');
    expect(out).toMatchObject({ max_contacts: 500, max_emails_per_month: 2000 });
    expect(out.features).toMatchObject({ email: true, whatsapp: false });
  });

  it('knows a ₹0 plan', () => {
    expect(isFreePlan({ price_monthly: '0.00', price_yearly: 0 })).toBe(true);
    expect(isFreePlan({ price_monthly: 1999, price_yearly: 19990 })).toBe(false);
  });

  it('calling minutes cost more on Starter', () => {
    const pack = topupPack('calls_100')!;
    expect(topupPrice(pack, 'starter')).toBe(700);
    expect(topupPrice(pack, 'pro')).toBe(600);
    expect(topupPrice(pack, null)).toBe(600);
    expect(topupPrice(topupPack('ai_1000')!, 'starter')).toBe(299);
    expect(topupPacksFor('starter').find((p) => p.key === 'calls_500')).toEqual({ key: 'calls_500', label: '500 AI calling minutes', ai_credits: 0, call_minutes: 500, price: 3500 });
  });
});
