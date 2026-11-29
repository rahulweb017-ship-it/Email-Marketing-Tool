// Worker: turns queued calls into real phone calls, within each org's concurrency cap, each campaign's
// cap and calling window, and the month's minutes. Also sweeps calls the provider never reported back on.
import { db } from '../../config/database.js';
import { createNotification } from '../notifications/notification.service.js';
import { getCallMinutesUsage, getOrgLimits } from '../usage/usage.service.js';
import { TelephonyError } from './providers/types.js';
import { maybeCompleteVoiceCampaign, providerForCall, queuePostCall, setCallStatus, voiceUrls } from './voice.shared.js';
import { LIVE_STATUSES, clampWindow, withinWindow } from './voice.utils.js';

const BATCH = 100;
/** Calls outside their window are looked at again after this long, so they don't crowd the queue head. */
const WINDOW_RECHECK_MS = 10 * 60_000;

interface Claimed { id: string; org_id: string; campaign_id: string | null; number_id: string | null; to_e164: string; from_e164: string; provider: string; agent_id: string | null }

export async function dialDue(now = new Date()): Promise<number> {
  const claimed: Claimed[] = await db.transaction(async (trx) => {
    const rows = await trx('calls')
      .where('status', 'queued')
      .where((q) => q.whereNull('scheduled_at').orWhere('scheduled_at', '<=', now))
      .where((q) => q.whereNull('campaign_id')
        .orWhereIn('campaign_id', trx('voice_campaigns').where('state', 'running').select('id')))
      .orderBy('scheduled_at', 'asc')
      .limit(BATCH)
      .forUpdate()
      .skipLocked()
      .select('id', 'org_id', 'campaign_id', 'number_id', 'to_e164', 'from_e164', 'provider', 'agent_id', 'source');
    if (!rows.length) return [];

    const orgIds = [...new Set(rows.map((r) => r.org_id))];
    const campaignIds = [...new Set(rows.map((r) => r.campaign_id).filter(Boolean))] as string[];
    const liveByOrg = new Map<string, number>();
    for (const r of await trx('calls').whereIn('org_id', orgIds).whereIn('status', LIVE_STATUSES).groupBy('org_id').select('org_id').count('id as n')) {
      liveByOrg.set(r.org_id as string, Number(r.n));
    }
    const liveByCampaign = new Map<string, number>();
    if (campaignIds.length) {
      for (const r of await trx('calls').whereIn('campaign_id', campaignIds).whereIn('status', LIVE_STATUSES).groupBy('campaign_id').select('campaign_id').count('id as n')) {
        liveByCampaign.set(r.campaign_id as string, Number(r.n));
      }
    }
    const campaigns = new Map((campaignIds.length ? await trx('voice_campaigns').whereIn('id', campaignIds) : []).map((c: any) => [c.id, c]));

    const orgOk = new Map<string, { slots: number; minutesLeft: boolean }>();
    for (const orgId of orgIds) {
      const limits = await getOrgLimits(orgId);
      const used = await getCallMinutesUsage(orgId);
      orgOk.set(orgId, {
        slots: Math.max(0, limits.max_concurrent_calls - (liveByOrg.get(orgId) || 0)),
        minutesLeft: used < limits.max_call_minutes_per_month,
      });
    }

    const take: Claimed[] = [];
    const outOfWindow: string[] = [];
    const noMinutes = new Set<string>();
    for (const row of rows) {
      const org = orgOk.get(row.org_id)!;
      if (!org.minutesLeft) { noMinutes.add(row.org_id); continue; }
      if (org.slots <= 0) continue;
      const campaign = row.campaign_id ? campaigns.get(row.campaign_id) : null;
      if (campaign) {
        if (!withinWindow(now, campaign.window_start, campaign.window_end)) { outOfWindow.push(row.id); continue; }
        const live = liveByCampaign.get(campaign.id) || 0;
        if (live >= campaign.max_concurrent) continue;
        liveByCampaign.set(campaign.id, live + 1);
      } else if (row.source === 'automation' && !withinWindow(now, '09:00', '21:00')) {
        outOfWindow.push(row.id);
        continue;
      }
      org.slots--;
      take.push(row);
    }

    if (outOfWindow.length) {
      await trx('calls').whereIn('id', outOfWindow).update({ scheduled_at: new Date(now.getTime() + WINDOW_RECHECK_MS) });
    }
    if (take.length) {
      await trx('calls').whereIn('id', take.map((c) => c.id)).update({
        status: 'dialing', dialed_at: now, attempt: trx.raw('attempt + 1'), error: null, updated_at: now,
      });
    }
    for (const orgId of noMinutes) await pauseForMinutes(trx, orgId);
    return take;
  });

  await Promise.all(claimed.map((call) => placeOne(call)));
  return claimed.length;
}

async function pauseForMinutes(trx: any, orgId: string) {
  const paused = await trx('voice_campaigns').where({ org_id: orgId, state: 'running' })
    .update({ state: 'paused', failure_reason: 'Monthly call minutes used up', updated_at: new Date() }, ['name']);
  if (!paused.length) return;
  await createNotification(orgId, {
    title: 'AI calling paused: minutes used up',
    body: `${paused.map((p: any) => `"${p.name}"`).join(', ')} paused. Upgrade your plan or wait for next month, then resume.`,
    type: 'warning',
    link: '/calls/campaigns',
  }).catch(() => {});
}

async function placeOne(call: Claimed) {
  try {
    const agent = call.agent_id ? await db('voice_agents').where('id', call.agent_id).select('max_duration_s').first() : null;
    const provider = await providerForCall(call);
    const result = await provider.placeCall({
      from: call.from_e164,
      to: call.to_e164,
      answerUrl: voiceUrls.answer(call.provider, call.id),
      statusUrl: voiceUrls.status(call.provider, call.id),
      timeLimitS: (agent?.max_duration_s || 300) + 30,
    });
    await db('calls').where('id', call.id).update({ provider_call_id: result.providerCallId, updated_at: new Date() });
  } catch (err: any) {
    const permanent = err instanceof TelephonyError ? err.permanent : false;
    if (permanent) {
      await setCallStatus(call.id, 'failed', { error: String(err.message).slice(0, 500), ended_at: new Date() });
      await maybeCompleteVoiceCampaign(call.campaign_id);
    } else {
      // Provider unreachable: put it back and try again shortly, without burning an attempt.
      await db('calls').where({ id: call.id, status: 'dialing' }).update({
        status: 'queued', attempt: db.raw('greatest(attempt - 1, 0)'), scheduled_at: new Date(Date.now() + 2 * 60_000),
        error: String(err.message).slice(0, 500), updated_at: new Date(),
      });
    }
    console.warn(`[voice-dialer] call ${call.id} not placed: ${err.message}`);
  }
}

/** Calls stuck because a status webhook never arrived (bad PUBLIC_BASE_URL, provider outage...). */
export async function sweepStale(now = new Date()) {
  const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);
  const touched = new Set<string | null>();

  const neverAnswered = await db('calls').where('status', 'dialing').where('dialed_at', '<', minutesAgo(3)).select('id', 'campaign_id');
  for (const c of neverAnswered) {
    await setCallStatus(c.id, 'failed', { error: 'No status from the phone provider. Check that PUBLIC_BASE_URL is reachable over HTTPS.', ended_at: now });
    touched.add(c.campaign_id);
  }
  const ringingForever = await db('calls').where('status', 'ringing').where('updated_at', '<', minutesAgo(3)).select('id', 'campaign_id');
  for (const c of ringingForever) {
    await setCallStatus(c.id, 'no_answer', { ended_at: now });
    touched.add(c.campaign_id);
  }
  // Live calls that should have hit their time limit long ago
  const overrun = await db('calls as c').join('voice_agents as a', 'a.id', 'c.agent_id')
    .where('c.status', 'in_progress')
    .whereRaw(`c.answered_at < now() - make_interval(secs => a.max_duration_s + 600)`)
    .select('c.id', 'c.campaign_id');
  for (const c of overrun) {
    await setCallStatus(c.id, 'completed', { ended_at: now, end_reason: 'stale' });
    await queuePostCall(c.id, 1000);
    touched.add(c.campaign_id);
  }
  for (const id of touched) await maybeCompleteVoiceCampaign(id);
  return neverAnswered.length + ringingForever.length + overrun.length;
}
