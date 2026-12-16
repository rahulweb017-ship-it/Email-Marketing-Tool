// Plans and billing: the public price list, 14-day trials, plan requests paid by UPI / bank transfer
// (a super-admin approves them), and reminders when a trial or paid period is about to end.
import { db } from '../../config/database.js';
import { env } from '../../config/env.js';
import { redis } from '../../config/redis.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { createNotification } from '../notifications/notification.service.js';
import { getCallMinutesUsage, getOrgLimits, getWhatsAppUsage, invalidateLimitsCache } from '../usage/usage.service.js';
import { razorpayEnabled } from './billing-razorpay.service.js';
import { upiUri } from '../whatsapp/whatsapp-payment.utils.js';
import {
  billingState, daysLeft, nextExpiry, periodEnd, quoteFor, reminderDue, trialEnd, topupPack, topupPeriod, topupPrice, topupPacksFor, isFreePlan, type Cycle,
} from './billing.utils.js';

const PLAN_COLUMNS = [
  'id', 'name', 'display_name', 'kind', 'module_key', 'price_monthly', 'price_yearly', 'currency', 'tagline', 'highlights', 'sort_order',
  'max_contacts', 'max_emails_per_month', 'max_users', 'max_whatsapp_messages_per_month', 'max_whatsapp_accounts',
  'max_ai_credits_per_month', 'max_call_minutes_per_month', 'max_concurrent_calls', 'max_voice_numbers', 'features',
];

const DEFAULT_TRIAL_PLAN = 'pro';
const period = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const json = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : v);
const shapePlan = (p: any) => p && ({ ...p, price_monthly: Number(p.price_monthly), price_yearly: Number(p.price_yearly), highlights: json(p.highlights) || [], features: json(p.features) || {} });

/** Plans on the pricing page: bundles (Starter / Pro / Enterprise) and single modules */
export async function listPublicPlans() {
  const rows = await db('plans').where({ is_active: true, is_public: true }).whereIn('kind', ['bundle', 'module'])
    .orderBy('sort_order').select(PLAN_COLUMNS);
  return rows.map(shapePlan);
}

export interface Selection { bundle: any | null; modules: any[] }

/** A bundle (by id or name) or module plans (by module key), all active and on sale. */
export async function resolveSelection(input: { bundle_plan_id?: string; plan?: string; modules?: string[] }, opts: { allowHidden?: boolean } = {}): Promise<Selection> {
  const base = () => {
    const q = db('plans').where('is_active', true);
    if (!opts.allowHidden) q.where('is_public', true);
    return q;
  };
  if (input.bundle_plan_id || input.plan) {
    const q = base().where('kind', 'bundle');
    if (input.bundle_plan_id) q.where('id', input.bundle_plan_id); else q.where('name', input.plan!);
    const bundle = await q.first();
    if (!bundle) throw new AppError(400, 'That plan is not available');
    return { bundle, modules: [] };
  }
  const keys = [...new Set(input.modules || [])];
  const modules = keys.length ? await base().where('kind', 'module').whereIn('module_key', keys).orderBy('sort_order') : [];
  if (!modules.length || modules.length !== keys.length) throw new AppError(400, 'Choose at least one available module');
  return { bundle: null, modules };
}

/** Columns for an organization starting its 14-day trial of the chosen plan or modules. */
/** Columns for an organization on the Free plan: no trial, no end date. */
export function freeColumns(plan: { id: string }, now = new Date()) {
  return {
    plan_id: plan.id,
    addon_plan_ids: [],
    plan_cycle: 'free',
    trial_ends_at: null,
    plan_started_at: now,
    plan_expires_at: null,
    plan_reminded_at: null,
  };
}

export function trialColumns(sel: Selection, now = new Date()) {
  if (sel.bundle && isFreePlan(sel.bundle)) return freeColumns(sel.bundle, now);
  return {
    plan_id: sel.bundle?.id ?? null,
    addon_plan_ids: sel.bundle ? [] : sel.modules.map((m) => m.id),
    plan_cycle: 'trial',
    trial_ends_at: trialEnd(now),
    plan_started_at: now,
    plan_expires_at: null,
    plan_reminded_at: null,
  };
}

/** The plan a new sign-up tries: what they picked, else Pro. A bad choice falls back to Pro rather than failing sign-up. */
export async function signupTrial(input: { plan?: string; modules?: string[] }) {
  try {
    if (input.plan || input.modules?.length) return trialColumns(await resolveSelection(input));
  } catch { /* fall through to the default */ }
  const fallback = await db('plans').where({ name: DEFAULT_TRIAL_PLAN, is_active: true }).first()
    || await db('plans').where('is_default', true).first();
  return trialColumns({ bundle: fallback || null, modules: [] });
}

/** While still in the trial, try a different plan instead (same end date). */
export async function switchTrial(orgId: string, input: { bundle_plan_id?: string; plan?: string; modules?: string[] }) {
  const org = await db('organizations').where('id', orgId).first();
  if (!org || billingState(org) !== 'trial') throw new AppError(400, 'You can only switch plans during the free trial');
  const sel = await resolveSelection(input);
  if (sel.bundle && isFreePlan(sel.bundle)) return switchToFree(orgId);
  await db('organizations').where('id', orgId).update({
    plan_id: sel.bundle?.id ?? null,
    addon_plan_ids: sel.bundle ? [] : sel.modules.map((m) => m.id),
    updated_at: new Date(),
  });
  await invalidateLimitsCache(orgId);
  return getBilling(orgId);
}

/**
 * Move to the Free plan straight away (no payment). Allowed from a trial, a paused account or Free
 * itself; a running paid plan isn't cut short (it moves to Free by itself only if you ask us).
 */
export async function switchToFree(orgId: string) {
  const org = await db('organizations').where('id', orgId).first();
  if (!org) throw new AppError(404, 'Organization not found');
  const state = billingState(org);
  if (state === 'active' || state === 'legacy') {
    throw new AppError(400, 'Your paid plan is still running. You can move to Free after it ends.');
  }
  const free = await db('plans').where({ is_active: true, is_public: true, kind: 'bundle' })
    .where('price_monthly', 0).where('price_yearly', 0).orderBy('sort_order').first();
  if (!free) throw new AppError(400, 'The Free plan is not available');
  await db('organizations').where('id', orgId).update({ ...freeColumns(free), updated_at: new Date() });
  await db('plan_requests').where({ org_id: orgId, status: 'pending', kind: 'plan' }).update({ status: 'cancelled', updated_at: new Date() });
  await invalidateLimitsCache(orgId);
  return getBilling(orgId);
}

export function paymentInstructions(amount: number, ref: string) {
  return {
    upi_id: env.BILLING_UPI_ID || null,
    payee: env.BILLING_PAYEE_NAME,
    upi_uri: env.BILLING_UPI_ID ? upiUri({ vpa: env.BILLING_UPI_ID, payee: env.BILLING_PAYEE_NAME, amount, note: `Plan ${ref}`, ref }) : null,
    bank_details: env.BILLING_BANK_DETAILS || null,
    contact_email: env.BILLING_CONTACT_EMAIL || null,
    reference: ref,
  };
}

const requestRef = (id: string) => `RG-${id.slice(0, 8).toUpperCase()}`;

async function shapeRequest(r: any) {
  if (!r) return null;
  if (r.kind === 'topup') {
    const amount = Number(r.amount);
    return {
      ...r,
      amount,
      reference: requestRef(r.id),
      plan_names: [topupPack(r.topup_key)?.label || 'Top-up'],
      payment: r.status === 'pending' ? paymentInstructions(amount, requestRef(r.id)) : null,
    };
  }
  const ids = [r.bundle_plan_id, ...(r.module_plan_ids || [])].filter(Boolean);
  const plans = ids.length ? await db('plans').whereIn('id', ids).select('id', 'display_name', 'kind') : [];
  const amount = Number(r.amount);
  return {
    ...r,
    amount,
    reference: requestRef(r.id),
    plan_names: ids.map((id: string) => plans.find((p: any) => p.id === id)?.display_name).filter(Boolean),
    payment: r.status === 'pending' ? paymentInstructions(amount, requestRef(r.id)) : null,
  };
}

/** Everything the Plan & billing page shows. */
export async function getBilling(orgId: string) {
  const limits = await getOrgLimits(orgId);
  const org = await db('organizations').where('id', orgId).first('plan_id', 'addon_plan_ids');
  const ids = [org?.plan_id, ...(org?.addon_plan_ids || [])].filter(Boolean);
  const [plans, contacts, users, pending, recent, emails, ai, wa, minutes] = await Promise.all([
    ids.length ? db('plans').whereIn('id', ids).select(PLAN_COLUMNS) : Promise.resolve([]),
    db('contacts').where('org_id', orgId).count('id as n').first(),
    db('users').where({ org_id: orgId, is_active: true }).count('id as n').first(),
    db('plan_requests').where({ org_id: orgId, status: 'pending', kind: 'plan' }).first(),
    db('plan_requests').where('org_id', orgId).whereNot('status', 'pending').orderBy('created_at', 'desc').limit(5),
    redis.get(`org:emails:${orgId}:${period()}`),
    redis.get(`org:ai:${orgId}:${period()}`),
    getWhatsAppUsage(orgId),
    getCallMinutesUsage(orgId),
  ]);
  const b = limits.billing;
  return {
    razorpay_enabled: await razorpayEnabled(),
    state: b.state,
    cycle: b.cycle,
    period_end: b.period_end,
    days_left: daysLeft(b.period_end),
    trial_ends_at: b.trial_ends_at,
    plan_expires_at: b.plan_expires_at,
    plans: ids.map((id: string) => shapePlan(plans.find((p: any) => p.id === id))).filter(Boolean),
    modules: limits.modules,
    usage: {
      contacts: { used: Number(contacts?.n || 0), limit: limits.max_contacts },
      users: { used: Number(users?.n || 0), limit: limits.max_users },
      emails: { used: Number(emails || 0), limit: limits.max_emails_per_month },
      whatsapp: { used: wa, limit: limits.max_whatsapp_messages_per_month },
      ai_credits: { used: Number(ai || 0), limit: limits.max_ai_credits_per_month },
      call_minutes: { used: minutes, limit: limits.max_call_minutes_per_month },
    },
    pending_request: await shapeRequest(pending),
    topup_packs: topupPacksFor(limits.billing.plan_name),
    pending_topup: await shapeRequest(await db('plan_requests').where({ org_id: orgId, status: 'pending', kind: 'topup' }).first()),
    topups_this_month: (await db('plan_requests').where({ org_id: orgId, kind: 'topup', status: 'approved', topup_period: topupPeriod() })
      .select('topup_key', 'topup_ai_credits', 'topup_call_minutes', 'handled_at')).map((t: any) => ({ ...t, label: topupPack(t.topup_key)?.label || 'Top-up' })),
    recent_requests: await Promise.all(recent.map(shapeRequest)),
    payment_configured: !!(env.BILLING_UPI_ID || env.BILLING_BANK_DETAILS),
  };
}

/** Ask for a plan. A newer request replaces an older unpaid one. */
export async function createRequest(orgId: string, userId: string, input: { bundle_plan_id?: string; plan?: string; modules?: string[]; cycle: Cycle; note?: string }) {
  const sel = await resolveSelection(input);
  if (sel.bundle && isFreePlan(sel.bundle)) throw new AppError(400, 'The Free plan needs no payment. Choose "Switch to Free" instead.');
  const amount = quoteFor({ bundle: sel.bundle, modules: sel.modules }, input.cycle);
  const row = await db.transaction(async (trx) => {
    await trx('plan_requests').where({ org_id: orgId, status: 'pending', kind: 'plan' }).update({ status: 'cancelled', updated_at: new Date() });
    const [r] = await trx('plan_requests').insert({
      org_id: orgId, user_id: userId,
      bundle_plan_id: sel.bundle?.id ?? null,
      module_plan_ids: sel.bundle ? [] : sel.modules.map((m) => m.id),
      cycle: input.cycle, amount, customer_note: input.note || null,
    }).returning('*');
    return r;
  });
  return shapeRequest(row);
}

export function listTopupPacks() {
  return topupPacksFor(null);
}

/** Ask for a top-up pack (paid by UPI / bank like a plan). A newer one replaces an older unpaid one. */
export async function createTopupRequest(orgId: string, userId: string, input: { pack: string; note?: string }) {
  const pack = topupPack(input.pack);
  if (!pack) throw new AppError(400, 'That top-up is not available');
  const org = await db('organizations').where('id', orgId).first();
  if (!org || billingState(org) === 'paused') throw new AppError(400, 'Choose a plan first; top-ups add to an active plan');
  const limits = await getOrgLimits(orgId);
  if (pack.call_minutes > 0 && !limits.features?.voice) throw new AppError(400, 'Your plan does not include AI calling');
  if (pack.ai_credits > 0 && limits.billing.state === 'free') throw new AppError(400, 'Top-ups are for paid plans. Choose a plan to get more AI credits.');
  const price = topupPrice(pack, limits.billing.plan_name);
  const row = await db.transaction(async (trx) => {
    await trx('plan_requests').where({ org_id: orgId, status: 'pending', kind: 'topup' }).update({ status: 'cancelled', updated_at: new Date() });
    const [r] = await trx('plan_requests').insert({
      org_id: orgId, user_id: userId, kind: 'topup', topup_key: pack.key,
      topup_ai_credits: pack.ai_credits, topup_call_minutes: pack.call_minutes,
      cycle: null, amount: price, customer_note: input.note || null,
    }).returning('*');
    return r;
  });
  return shapeRequest(row);
}

export async function markRequestPaid(orgId: string, id: string, paymentRef: string) {
  const n = await db('plan_requests').where({ id, org_id: orgId, status: 'pending' })
    .update({ payment_ref: paymentRef, paid_marked_at: new Date(), updated_at: new Date() });
  if (!n) throw new AppError(404, 'Request not found');
  return shapeRequest(await db('plan_requests').where('id', id).first());
}

export async function cancelRequest(orgId: string, id: string) {
  const n = await db('plan_requests').where({ id, org_id: orgId, status: 'pending' }).update({ status: 'cancelled', updated_at: new Date() });
  if (!n) throw new AppError(404, 'Request not found');
}

// ---------- Super-admin ----------

export async function listRequests(status?: string) {
  const q = db('plan_requests as r').join('organizations as o', 'o.id', 'r.org_id').leftJoin('users as u', 'u.id', 'r.user_id')
    .orderBy('r.created_at', 'desc').limit(200)
    .select('r.*', 'o.name as org_name', 'o.plan_cycle as org_cycle', 'o.plan_expires_at as org_expires_at', 'o.trial_ends_at as org_trial_ends_at',
      'u.name as user_name', 'u.email as user_email');
  if (status) q.where('r.status', status);
  return Promise.all((await q).map(shapeRequest));
}

export async function pendingRequestCount() {
  const r = await db('plan_requests').where('status', 'pending').count('id as n').first();
  return Number(r?.n || 0);
}

/** Payment received: switch the plan on for a month / year (paying early extends from the current end). */
export async function approveRequest(adminId: string | null, id: string, input: { payment_ref?: string; cycle?: Cycle; admin_note?: string }) {
  const req = await db('plan_requests').where('id', id).first();
  if (!req) throw new AppError(404, 'Request not found');
  if (req.status !== 'pending') throw new AppError(400, `This request is already ${req.status}`);
  const org = await db('organizations').where('id', req.org_id).first();
  if (!org) throw new AppError(404, 'Organization not found');
  if (req.kind === 'topup') return approveTopup(adminId, req, input);
  const cycle: Cycle = input.cycle || req.cycle;
  const now = new Date();
  const currentEnd = billingState(org, now) === 'active' ? org.plan_expires_at : null;
  const expires = nextExpiry(currentEnd, cycle, now);
  await db.transaction(async (trx) => {
    // Only one approval wins (Razorpay's browser callback and webhook can arrive together)
    const claimed = await trx('plan_requests').where({ id, status: 'pending' }).update({
      status: 'approved', cycle, payment_ref: input.payment_ref || req.payment_ref, admin_note: input.admin_note || null,
      handled_by: adminId, handled_at: now, updated_at: now,
    });
    if (!claimed) throw new AppError(409, 'This request was already handled');
    await trx('organizations').where('id', org.id).update({
      plan_id: req.bundle_plan_id,
      addon_plan_ids: req.bundle_plan_id ? [] : req.module_plan_ids,
      plan_cycle: cycle,
      plan_started_at: currentEnd ? org.plan_started_at : now,
      plan_expires_at: expires,
      plan_reminded_at: null,
      updated_at: now,
    });
  });
  await invalidateLimitsCache(org.id);
  const shaped = await shapeRequest(await db('plan_requests').where('id', id).first());
  await createNotification(org.id, {
    title: `Payment received. ${shaped!.plan_names.join(' + ')} is active`,
    body: `Your plan runs until ${expires.toLocaleDateString('en-IN', { dateStyle: 'medium' })}. Thank you!`,
    type: 'success',
    link: '/settings?tab=billing',
  }).catch(() => undefined);
  return shaped;
}

/** A top-up's payment arrived: it adds to this month's allowance (India time). */
async function approveTopup(adminId: string | null, req: any, input: { payment_ref?: string; admin_note?: string }) {
  const now = new Date();
  const claimed = await db('plan_requests').where({ id: req.id, status: 'pending' }).update({
    status: 'approved', topup_period: topupPeriod(now), payment_ref: input.payment_ref || req.payment_ref, admin_note: input.admin_note || null,
    handled_by: adminId, handled_at: now, updated_at: now,
  });
  if (!claimed) throw new AppError(409, 'This request was already handled');
  await invalidateLimitsCache(req.org_id);
  const shaped = await shapeRequest(await db('plan_requests').where('id', req.id).first());
  await createNotification(req.org_id, {
    title: `Payment received. ${shaped!.plan_names[0]} added`,
    body: 'It adds to this month\'s allowance and is available now. Thank you!',
    type: 'success',
    link: '/settings?tab=billing',
  }).catch(() => undefined);
  return shaped;
}

export async function rejectRequest(adminId: string, id: string, adminNote: string) {
  const req = await db('plan_requests').where('id', id).first();
  if (!req) throw new AppError(404, 'Request not found');
  if (req.status !== 'pending') throw new AppError(400, `This request is already ${req.status}`);
  await db('plan_requests').where('id', id).update({ status: 'rejected', admin_note: adminNote, handled_by: adminId, handled_at: new Date(), updated_at: new Date() });
  await createNotification(req.org_id, {
    title: 'Your plan request needs attention',
    body: adminNote,
    type: 'warning',
    link: '/settings?tab=billing',
  }).catch(() => undefined);
  return shapeRequest(await db('plan_requests').where('id', id).first());
}

// ---------- Reminders ----------

/** Hourly: remind 3 days and 1 day before a trial / paid period ends, and say when it has ended. */
export async function billingTick(now = new Date()) {
  const soon = new Date(now.getTime() + 72 * 3_600_000);
  const orgs = await db('organizations').where('status', 'active').whereNotNull('plan_cycle')
    .where((q) => q
      .where((t) => t.where('plan_cycle', 'trial').where('trial_ends_at', '<=', soon))
      .orWhere((t) => t.whereNot('plan_cycle', 'trial').whereNotNull('plan_expires_at').where('plan_expires_at', '<=', soon)))
    .select('id', 'plan_cycle', 'trial_ends_at', 'plan_expires_at', 'plan_reminded_at');
  let sent = 0;
  for (const org of orgs) {
    const end = periodEnd(org);
    if (!end) continue;
    const trial = org.plan_cycle === 'trial';
    const reminded = org.plan_reminded_at ? new Date(org.plan_reminded_at) : null;
    if (end <= now) {
      if (reminded && reminded >= end) continue;
      await db('organizations').where('id', org.id).update({ plan_reminded_at: now });
      await invalidateLimitsCache(org.id);
      await createNotification(org.id, {
        title: trial ? 'Your free trial has ended' : 'Your plan has ended',
        body: 'Choose a plan to continue. Your contacts, chats and campaigns are kept safe.',
        type: 'warning',
        link: '/billing',
      }).catch(() => undefined);
      sent++;
      continue;
    }
    const due = reminderDue(end, reminded, now);
    if (!due) continue;
    await db('organizations').where('id', org.id).update({ plan_reminded_at: now });
    const when = due === '1d' ? 'tomorrow' : 'in 3 days';
    await createNotification(org.id, {
      title: trial ? `Your free trial ends ${when}` : `Your plan ends ${when}`,
      body: trial ? 'Choose a plan to keep everything running.' : 'Renew now to keep everything running without a break.',
      type: 'warning',
      link: '/settings?tab=billing',
    }).catch(() => undefined);
    sent++;
  }
  return sent;
}
