import { db } from '../../config/database.js';
import { redis } from '../../config/redis.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { RAMP_STEPS, dailyCap, rampDay, rampFinished, istDay, type MailboxProvider } from './ramp.utils.js';

const PROVIDERS: Exclude<MailboxProvider, 'other'>[] = ['gmail', 'yahoo', 'outlook'];

async function readSettings(orgId: string): Promise<Record<string, any>> {
  const org = await db('organizations').where({ id: orgId }).select('settings').first();
  if (!org) throw new AppError(404, 'Organization not found');
  return typeof org.settings === 'string' ? JSON.parse(org.settings) : (org.settings || {});
}

/** The account's warm-up status: today's limit and how much of it is used, per mailbox provider. */
export async function getWarmUp(orgId: string) {
  const settings = await readSettings(orgId);
  const r = settings.sending_ramp as { enabled?: boolean; started_at?: string } | undefined;
  const now = new Date();
  const enabled = !!(r?.enabled && r.started_at);
  const finished = enabled ? rampFinished(r!.started_at!, now) : false;
  const today = await Promise.all(PROVIDERS.map(async (provider) => ({
    provider,
    cap: enabled && !finished ? dailyCap(r!.started_at!, now, provider) : null,
    sent: Number(await redis.get(`org:ramp:${orgId}:${provider}:${istDay(now)}`)) || 0,
  })));

  // Bounces caught in the last 30 days, by kind (filled in by bounce notices and provider webhooks)
  const rows = await db('mailing_traces as t').join('campaigns as c', 'c.id', 't.campaign_id')
    .where('c.org_id', orgId).where('t.trace_status', 'bounced')
    .where('t.bounced_at', '>', new Date(Date.now() - 30 * 86_400_000))
    .groupBy('t.failure_type').select('t.failure_type').count('* as n');
  const bounces = { invalid: 0, blocked: 0, other: 0 };
  for (const row of rows as Array<{ failure_type: string | null; n: string | number }>) {
    const n = Number(row.n);
    if (row.failure_type === 'email_invalid') bounces.invalid += n;
    else if (row.failure_type === 'blocked') bounces.blocked += n;
    else bounces.other += n;
  }
  const suppressed = await db('email_blacklist').where({ org_id: orgId, added_by: 'bounce', is_active: true })
    .count('* as n').first();

  return {
    enabled,
    started_at: enabled ? r!.started_at : null,
    day: enabled ? rampDay(r!.started_at!, now) : null,
    finished,
    steps: RAMP_STEPS,
    today,
    bounces: { ...bounces, suppressed_total: Number(suppressed?.n || 0) },
  };
}

/** Switches warm-up on (starting again from day 1) or off. */
export async function setWarmUp(orgId: string, enabled: boolean) {
  const settings = await readSettings(orgId);
  settings.sending_ramp = enabled
    ? { enabled: true, started_at: new Date().toISOString() }
    : { enabled: false };
  await db('organizations').where({ id: orgId }).update({ settings: JSON.stringify(settings), updated_at: new Date() });
  return getWarmUp(orgId);
}
