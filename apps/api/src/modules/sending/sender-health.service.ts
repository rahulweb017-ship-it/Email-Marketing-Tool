import { v4 as uuidv4 } from 'uuid';
import { db } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { createNotification } from '../notifications/notification.service.js';
import {
  assessWindows, worstLevel, mayAutoTrust, measureAudience, audienceProblems, pct,
  NEW_ACCOUNT_REVIEW_OVER, type SendCounts, type HealthIssue, type HealthKind,
} from './sender-health.utils.js';

/**
 * Sender health (every 15 minutes, `sender-health` job): bounce, spam-complaint and block rates
 * per account. Super admins get an alert (Super admin → Sender health) at "warning"; at "critical"
 * the account's email sending is also paused (organizations.email_hold) until a super admin
 * resumes it. New accounts (email_trusted_at null) are reviewed before big sends.
 */

export type AlertKind = HealthKind | 'new_account_review' | 'list_quality';
const HEALTH_KINDS: HealthKind[] = ['bounce_rate', 'complaint_rate', 'block_rate'];

interface OrgHold { reason: string; at: string; by: string }

function parseJson<T>(v: unknown): T | null {
  if (v == null) return null;
  if (typeof v === 'string') { try { return JSON.parse(v) as T; } catch { return null; } }
  return v as T;
}

const contactLine = () => (env.BILLING_CONTACT_EMAIL ? ` Contact ${env.BILLING_CONTACT_EMAIL} for help.` : ' Contact support for help.');

// ---------------------------------------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------------------------------------

interface OrgCounts { day: SendCounts; week: SendCounts }

/**
 * Emails sent per account in the last 24 hours and 7 days, with how many bounced, were reported
 * as spam or were blocked. Emails sent before a pause was lifted aren't counted.
 */
export async function sendCountsByOrg(now = new Date(), orgId?: string): Promise<Map<string, OrgCounts>> {
  const day = new Date(now.getTime() - 86_400_000);
  const week = new Date(now.getTime() - 7 * 86_400_000);
  const q = db('mailing_traces as t')
    .join('campaigns as c', 'c.id', 't.campaign_id')
    .join('organizations as o', 'o.id', 'c.org_id')
    .whereNotNull('t.sent_at')
    .where('t.sent_at', '>=', week)
    .whereRaw('(o.email_hold_cleared_at IS NULL OR t.sent_at >= o.email_hold_cleared_at)')
    .groupBy('c.org_id')
    .select('c.org_id')
    .select(db.raw('COUNT(*) AS week_sent'))
    .select(db.raw(`COUNT(*) FILTER (WHERE t.failure_type IN ('email_invalid','smtp_error')) AS week_bounced`))
    .select(db.raw(`COUNT(*) FILTER (WHERE t.failure_type = 'complaint') AS week_complaints`))
    .select(db.raw(`COUNT(*) FILTER (WHERE t.failure_type = 'blocked') AS week_blocked`))
    .select(db.raw('COUNT(*) FILTER (WHERE t.sent_at >= ?) AS day_sent', [day]))
    .select(db.raw(`COUNT(*) FILTER (WHERE t.sent_at >= ? AND t.failure_type IN ('email_invalid','smtp_error')) AS day_bounced`, [day]))
    .select(db.raw(`COUNT(*) FILTER (WHERE t.sent_at >= ? AND t.failure_type = 'complaint') AS day_complaints`, [day]))
    .select(db.raw(`COUNT(*) FILTER (WHERE t.sent_at >= ? AND t.failure_type = 'blocked') AS day_blocked`, [day]));
  if (orgId) q.where('c.org_id', orgId);
  const rows = await q as Array<Record<string, string | number>>;
  const out = new Map<string, OrgCounts>();
  for (const r of rows) {
    const n = (k: string) => Number(r[k] || 0);
    out.set(String(r.org_id), {
      day: { sent: n('day_sent'), bounced: n('day_bounced'), complaints: n('day_complaints'), blocked: n('day_blocked') },
      week: { sent: n('week_sent'), bounced: n('week_bounced'), complaints: n('week_complaints'), blocked: n('week_blocked') },
    });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Alerts
// ---------------------------------------------------------------------------------------------

/** One open alert per account and kind: a new finding updates it instead of adding another. */
export async function raiseAlert(orgId: string, kind: AlertKind, level: 'warning' | 'critical', message: string, metrics: unknown) {
  const open = await db('sender_alerts').where({ org_id: orgId, kind, status: 'open' }).first();
  if (open) {
    await db('sender_alerts').where('id', open.id).update({
      // A warning doesn't downgrade a critical alert nobody has looked at yet.
      level: open.level === 'critical' && level === 'warning' ? 'critical' : level,
      message, metrics: JSON.stringify(metrics), updated_at: new Date(),
    });
    return { id: open.id as string, created: false };
  }
  const id = uuidv4();
  await db('sender_alerts').insert({ id, org_id: orgId, kind, level, message, metrics: JSON.stringify(metrics), status: 'open' });
  return { id, created: true };
}

async function resolveAlerts(orgId: string, kinds: AlertKind[], by: string | null = null) {
  if (!kinds.length) return;
  await db('sender_alerts').where({ org_id: orgId, status: 'open' }).whereIn('kind', kinds)
    .update({ status: 'resolved', closed_at: new Date(), closed_by: by, updated_at: new Date() });
}

// ---------------------------------------------------------------------------------------------
// Pausing
// ---------------------------------------------------------------------------------------------

export async function holdOrg(orgId: string, reason: string, by: string) {
  const hold: OrgHold = { reason, at: new Date().toISOString(), by };
  await db('organizations').where('id', orgId).update({ email_hold: JSON.stringify(hold), updated_at: new Date() });
  await createNotification(orgId, {
    title: 'Email sending is paused',
    body: `${reason}. Campaigns and automation emails won't go out until our team has checked your account.${contactLine()}`,
    type: 'warning',
    link: '/campaigns',
  }).catch(() => undefined);
}

export async function releaseOrg(orgId: string, by: string) {
  const org = await db('organizations').where('id', orgId).select('email_hold').first();
  if (!org) throw new AppError(404, 'Organization not found');
  await db('organizations').where('id', orgId).update({
    email_hold: null, email_hold_cleared_at: new Date(), updated_at: new Date(),
  });
  await resolveAlerts(orgId, HEALTH_KINDS, by);
  if (org.email_hold) {
    await createNotification(orgId, {
      title: 'Email sending is back on',
      body: 'You can send campaigns again. Please remove addresses that bounce and only email people who asked to hear from you.',
      type: 'success',
      link: '/campaigns',
    }).catch(() => undefined);
  }
}

export async function trustOrg(orgId: string, by: string) {
  const n = await db('organizations').where('id', orgId).update({ email_trusted_at: new Date(), updated_at: new Date() });
  if (!n) throw new AppError(404, 'Organization not found');
  await resolveAlerts(orgId, ['new_account_review', 'list_quality'], by);
  await createNotification(orgId, {
    title: 'Your account is approved for bigger sends',
    body: 'You can now send campaigns to your whole list.',
    type: 'success',
    link: '/campaigns',
  }).catch(() => undefined);
}

/** Refuses email sending for a paused account (campaigns, A/B tests, transactional API). */
export async function assertNotHeld(orgId: string) {
  const org = await db('organizations').where('id', orgId).select('email_hold').first();
  const hold = parseJson<OrgHold>(org?.email_hold);
  if (hold) throw new AppError(403, `Email sending is paused for your account: ${hold.reason}.${contactLine()}`);
}

export function holdOf(org: { email_hold?: unknown } | null | undefined): OrgHold | null {
  return parseJson<OrgHold>(org?.email_hold);
}

// ---------------------------------------------------------------------------------------------
// Before a campaign goes out
// ---------------------------------------------------------------------------------------------

const AUDIENCE_SAMPLE = 20_000;

/**
 * Checks before a campaign (or A/B test) to these lists is sent:
 * - the account isn't paused;
 * - a new account's campaign to more than NEW_ACCOUNT_REVIEW_OVER people waits for a super admin;
 * - the list doesn't look bought or scraped (refused for new accounts; super admins are told either way).
 */
export async function checkCampaignAudience(orgId: string, listIds: string[], recipientCount?: number) {
  await assertNotHeld(orgId);
  const org = await db('organizations').where('id', orgId).select('name', 'email_trusted_at').first();
  if (!org) throw new AppError(404, 'Organization not found');
  const trusted = !!org.email_trusted_at;

  const audience = () => db('contacts')
    .join('subscriptions', 'contacts.id', 'subscriptions.contact_id')
    .whereIn('subscriptions.list_id', listIds)
    .where('subscriptions.opt_out', false)
    .where('subscriptions.status', 'active')
    .where('contacts.org_id', orgId)
    .where('contacts.is_blacklisted', false);

  let total = recipientCount;
  if (total === undefined) {
    const row = await audience().countDistinct('contacts.id as count').first();
    total = Number(row?.count || 0);
  }

  if (!trusted && total > NEW_ACCOUNT_REVIEW_OVER) {
    await raiseAlert(orgId, 'new_account_review', 'warning',
      `New account wants to send a campaign to ${total.toLocaleString('en-IN')} people`, { recipients: total, list_ids: listIds });
    throw new AppError(403,
      `New accounts can send to up to ${NEW_ACCOUNT_REVIEW_OVER.toLocaleString('en-IN')} people per campaign until our team has had a quick look at the account (usually within a working day). We've been told; you'll get a notification when you can send to everyone. Meanwhile you can send to a smaller list.`);
  }

  const emails = (await audience().distinct('contacts.email as email').limit(AUDIENCE_SAMPLE) as { email: string }[]).map((r) => r.email);
  const quality = measureAudience(emails);
  const problems = audienceProblems(quality);
  if (problems.length) {
    await raiseAlert(orgId, 'list_quality', trusted ? 'warning' : 'critical',
      `List looks bought or scraped: ${problems.join('; ')}`, { ...quality, recipients: total, list_ids: listIds });
    if (!trusted) {
      throw new AppError(403,
        `This list can't be sent from a new account: ${problems.join('; ')}. Lists like this get emails marked as spam and blocked. Remove those addresses, or wait for our team to review your account.`);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// The 15-minute check
// ---------------------------------------------------------------------------------------------

export async function runSenderHealthCheck(now = new Date()) {
  const counts = await sendCountsByOrg(now);
  const orgs = await db('organizations').whereIn('id', [...counts.keys()])
    .select('id', 'name', 'created_at', 'email_hold', 'email_trusted_at');
  let alerted = 0;
  let paused = 0;
  for (const org of orgs) {
    const c = counts.get(org.id)!;
    const issues = assessWindows(c.day, c.week);
    for (const issue of issues) {
      await raiseAlert(org.id, issue.kind, issue.level, issue.message, { day: c.day, week: c.week, rate: issue.rate });
      alerted++;
    }
    // Healthy again: alerts of that kind close by themselves (unless the account is paused,
    // where a super admin closes them by resuming).
    const healthy = HEALTH_KINDS.filter((k) => !issues.some((i) => i.kind === k));
    if (!holdOf(org)) await resolveAlerts(org.id, healthy);

    if (worstLevel(issues) === 'critical' && !holdOf(org)) {
      const worst = issues.find((i) => i.level === 'critical') as HealthIssue;
      await holdOrg(org.id, `Too many problems with recent emails: ${worst.message}`, 'auto');
      paused++;
      console.warn(`[sender-health] paused email for ${org.name} (${org.id}): ${worst.message}`);
    }

    if (!org.email_trusted_at && mayAutoTrust(new Date(org.created_at), now, c.week, issues)) {
      await db('organizations').where('id', org.id).update({ email_trusted_at: now });
      await resolveAlerts(org.id, ['new_account_review', 'list_quality']);
    }
  }
  if (alerted || paused) console.log(`[sender-health] ${orgs.length} accounts checked, ${alerted} alerts, ${paused} paused`);
}

// ---------------------------------------------------------------------------------------------
// Super admin views
// ---------------------------------------------------------------------------------------------

export async function openAlertCount() {
  const row = await db('sender_alerts').where('status', 'open').count('* as n').first();
  return Number(row?.n || 0);
}

export async function listAlerts(status?: string) {
  const q = db('sender_alerts as a').join('organizations as o', 'o.id', 'a.org_id')
    .select('a.*', 'o.name as org_name', 'o.email_hold', 'o.email_trusted_at')
    .orderByRaw(`CASE a.level WHEN 'critical' THEN 0 ELSE 1 END`)
    .orderBy('a.updated_at', 'desc')
    .limit(200);
  if (status) q.where('a.status', status);
  return (await q).map((r) => ({ ...r, metrics: parseJson(r.metrics), email_hold: holdOf(r) }));
}

export async function closeAlert(id: string, by: string) {
  const n = await db('sender_alerts').where({ id, status: 'open' })
    .update({ status: 'dismissed', closed_at: new Date(), closed_by: by, updated_at: new Date() });
  if (!n) throw new AppError(404, 'Alert not found or already closed');
}

/** Every account that sent email in the last 7 days (or is paused / under review), worst first. */
export async function healthOverview(now = new Date()) {
  const counts = await sendCountsByOrg(now);
  const orgs = await db('organizations')
    .where((q) => q.whereIn('id', [...counts.keys()]).orWhereNotNull('email_hold').orWhereNull('email_trusted_at'))
    .select('id', 'name', 'status', 'created_at', 'email_hold', 'email_trusted_at', 'email_hold_cleared_at');
  const rank = { critical: 0, warning: 1, ok: 2 };
  return orgs.map((o) => {
    const c = counts.get(o.id) || { day: { sent: 0, bounced: 0, complaints: 0, blocked: 0 }, week: { sent: 0, bounced: 0, complaints: 0, blocked: 0 } };
    const issues = assessWindows(c.day, c.week);
    const rate = (n: number) => (c.week.sent ? n / c.week.sent : 0);
    return {
      org_id: o.id,
      org_name: o.name,
      org_status: o.status,
      created_at: o.created_at,
      trusted: !!o.email_trusted_at,
      hold: holdOf(o),
      level: worstLevel(issues),
      issues: issues.map((i) => ({ kind: i.kind, level: i.level, message: i.message })),
      day: c.day,
      week: c.week,
      bounce_rate: pct(rate(c.week.bounced)),
      complaint_rate: pct(rate(c.week.complaints)),
      block_rate: pct(rate(c.week.blocked)),
    };
  }).sort((a, b) => (Number(!a.hold) - Number(!b.hold)) || rank[a.level] - rank[b.level] || b.week.sent - a.week.sent);
}
