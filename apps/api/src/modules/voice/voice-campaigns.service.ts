// Outbound AI call campaigns: pick lists, an agent and a number; the worker expands the audience into queued
// calls and the dialer paces them within the calling window.
import { db } from '../../config/database.js';
import { redis } from '../../config/redis.js';
import { voiceCampaignQueue } from '../../config/queue.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import type { PaginationParams } from '../../shared/utils/pagination.js';
import { safeQueueAdd } from '../../shared/utils/queue-helper.js';
import { phoneAudienceBreakdown } from '../../shared/utils/phone-audience.js';
import { assertListsAllowChannel } from '../lists/list.service.js';
import { checkCallMinutes } from '../usage/usage.service.js';
import { getNumberRow } from './voice-numbers.service.js';
import { nudgeDialer } from './voice-calls.service.js';
import { maybeCompleteVoiceCampaign } from './voice.shared.js';
import { clampWindow } from './voice.utils.js';
import type { CampaignInput } from './voice.schema.js';

const EDITABLE = ['draft', 'scheduled'];

function statsQuery() {
  return db('calls').select('campaign_id',
    db.raw(`count(*) filter (where status = 'queued')::int as queued`),
    db.raw(`count(*) filter (where status in ('dialing','ringing','in_progress'))::int as live`),
    db.raw(`count(*) filter (where answered_at is not null)::int as answered`),
    db.raw(`count(*) filter (where status in ('no_answer','busy'))::int as unanswered`),
    db.raw(`count(*) filter (where status in ('failed','canceled'))::int as failed`),
    db.raw(`count(*) filter (where outcome in ('interested','callback_requested'))::int as interested`),
    db.raw(`coalesce(sum(billed_minutes), 0)::int as minutes`),
  ).groupBy('campaign_id');
}

export async function listCampaigns(orgId: string, pagination: PaginationParams, filters: { state?: string; search?: string }) {
  const base = db('voice_campaigns as c').where('c.org_id', orgId);
  if (filters.state) base.where('c.state', filters.state);
  if (filters.search) base.whereILike('c.name', `%${filters.search}%`);
  const [{ count }] = await base.clone().count('c.id as count');
  const data = await base.clone()
    .leftJoin('voice_agents as a', 'a.id', 'c.agent_id')
    .leftJoin(statsQuery().as('s'), 's.campaign_id', 'c.id')
    .select('c.*', 'a.name as agent_name', 's.queued', 's.live', 's.answered', 's.unanswered', 's.failed', 's.interested', 's.minutes')
    .orderBy('c.created_at', 'desc').limit(pagination.per_page).offset(pagination.offset);
  return { data, total: Number(count) };
}

export async function getCampaign(orgId: string, campaignId: string) {
  const campaign = await db('voice_campaigns as c')
    .leftJoin('voice_agents as a', 'a.id', 'c.agent_id')
    .leftJoin('voice_numbers as n', 'n.id', 'c.number_id')
    .where({ 'c.id': campaignId, 'c.org_id': orgId })
    .select('c.*', 'a.name as agent_name', 'n.phone_e164 as number_e164', 'n.caller_id_type')
    .first();
  if (!campaign) throw new AppError(404, 'Call campaign not found');
  const lists = await db('voice_campaign_lists as cl').join('mailing_lists as l', 'l.id', 'cl.list_id')
    .where('cl.campaign_id', campaignId).select('l.id', 'l.name');
  const stats = await statsQuery().where('campaign_id', campaignId).first();
  const outcomes = await db('calls').where('campaign_id', campaignId).whereNotNull('outcome')
    .groupBy('outcome').select('outcome').count('id as count');
  return {
    ...campaign,
    lists,
    list_ids: lists.map((l) => l.id),
    stats: stats || { queued: 0, live: 0, answered: 0, unanswered: 0, failed: 0, interested: 0, minutes: 0 },
    outcomes: Object.fromEntries(outcomes.map((o: any) => [o.outcome, Number(o.count)])),
  };
}

async function validate(orgId: string, input: Partial<CampaignInput>) {
  if (input.agent_id) {
    const agent = await db('voice_agents').where({ id: input.agent_id, org_id: orgId }).first();
    if (!agent) throw new AppError(404, 'Agent not found');
  }
  let number: any = null;
  if (input.number_id) number = await getNumberRow(orgId, input.number_id);
  for (const listId of input.list_ids || []) {
    const list = await db('mailing_lists').where({ id: listId, org_id: orgId }).first();
    if (!list) throw new AppError(404, 'List not found');
  }
  if (input.call_type === 'promotional' && number && number.caller_id_type !== '140') {
    throw new AppError(400, 'Promotional calls in India must come from a DLT-registered 140-series number. Pick a 140 number or mark the campaign as transactional/service.');
  }
}

function windowFields(input: Partial<CampaignInput>) {
  if (!input.window_start && !input.window_end) return {};
  const w = clampWindow(input.window_start || '09:00', input.window_end || '21:00');
  return { window_start: w.start, window_end: w.end };
}

export async function createCampaign(orgId: string, userId: string, input: CampaignInput) {
  await validate(orgId, input);
  const { list_ids, ...rest } = input;
  const [row] = await db('voice_campaigns').insert({ ...rest, ...windowFields(input), org_id: orgId, created_by: userId }).returning('id');
  await db('voice_campaign_lists').insert(list_ids.map((list_id) => ({ campaign_id: row.id, list_id })));
  return getCampaign(orgId, row.id);
}

export async function updateCampaign(orgId: string, campaignId: string, input: Partial<CampaignInput>) {
  const campaign = await getCampaign(orgId, campaignId);
  if (!EDITABLE.includes(campaign.state)) throw new AppError(400, 'Only draft or scheduled campaigns can be edited');
  await validate(orgId, {
    ...input,
    number_id: input.number_id || campaign.number_id,
    call_type: input.call_type || campaign.call_type,
  });
  const { list_ids, ...rest } = input;
  await db('voice_campaigns').where('id', campaignId).update({ ...rest, ...windowFields(input), updated_at: new Date() });
  if (list_ids) {
    await db('voice_campaign_lists').where('campaign_id', campaignId).delete();
    await db('voice_campaign_lists').insert(list_ids.map((list_id) => ({ campaign_id: campaignId, list_id })));
  }
  return getCampaign(orgId, campaignId);
}

export async function deleteCampaign(orgId: string, campaignId: string) {
  const campaign = await getCampaign(orgId, campaignId);
  if (['queued', 'running'].includes(campaign.state)) throw new AppError(400, 'Pause or cancel the campaign before deleting it');
  const live = await db('calls').where('campaign_id', campaignId).whereIn('status', ['dialing', 'ringing', 'in_progress']).first();
  if (live) throw new AppError(400, 'A call from this campaign is still in progress. Try again when it ends.');
  await db.transaction(async (trx) => {
    // Calls keep their history (campaign_id is SET NULL); unstarted ones must not be dialled as orphans.
    await trx('calls').where({ campaign_id: campaignId, status: 'queued' })
      .update({ status: 'canceled', end_reason: 'campaign_deleted', ended_at: new Date(), updated_at: new Date() });
    await trx('voice_campaigns').where('id', campaignId).delete();
  });
}

/** List members with a valid phone who haven't opted out of calls (and, if required, consented to them). */
function audienceQuery(orgId: string, campaignId: string, requireConsent: boolean) {
  const q = db('contacts as ct')
    .join('subscriptions as s', 's.contact_id', 'ct.id')
    .join('voice_campaign_lists as cl', 'cl.list_id', 's.list_id')
    .where('cl.campaign_id', campaignId)
    .where('ct.org_id', orgId)
    .where('s.opt_out', false)
    .where('ct.is_blacklisted', false)
    .where('ct.call_opt_out', false)
    .whereNotNull('ct.phone_e164');
  if (requireConsent) {
    q.whereExists(
      db('consent_records as cr').whereRaw('cr.contact_id = ct.id')
        .where({ 'cr.consent_type': 'voice_marketing', 'cr.status': 'granted' }),
    );
  }
  return q;
}

export async function previewAudience(orgId: string, campaignId: string) {
  const campaign = await getCampaign(orgId, campaignId);
  const [{ total }] = await db('contacts as ct')
    .join('subscriptions as s', 's.contact_id', 'ct.id')
    .join('voice_campaign_lists as cl', 'cl.list_id', 's.list_id')
    .where({ 'cl.campaign_id': campaignId, 'ct.org_id': orgId, 's.opt_out': false })
    .countDistinct('ct.id as total');
  const [{ eligible }] = await audienceQuery(orgId, campaignId, campaign.require_consent).countDistinct('ct.phone_e164 as eligible');
  const eligibleCount = Number(eligible);
  // ~2.5 min per answered call incl. ringing, at the campaign's concurrency
  const estimatedHours = Math.ceil((eligibleCount * 2.5) / Math.max(1, campaign.max_concurrent) / 60);
  const reasons = await phoneAudienceBreakdown({
    orgId, campaignId, campaignListsTable: 'voice_campaign_lists', optOutColumn: 'call_opt_out',
    consentType: 'voice_marketing', requireConsent: !!campaign.require_consent,
  });
  const skipped = Number(total) - eligibleCount;
  return {
    list_members: Number(total),
    eligible: eligibleCount,
    skipped,
    skipped_reasons: {
      ...reasons,
      duplicate_phone: Math.max(0, skipped - reasons.no_phone - reasons.opted_out - reasons.no_consent),
    },
    require_consent: !!campaign.require_consent,
    estimated_hours: estimatedHours,
  };
}

export async function startCampaign(orgId: string, campaignId: string, scheduleAt?: string) {
  const campaign = await getCampaign(orgId, campaignId);
  if (!EDITABLE.includes(campaign.state)) throw new AppError(400, 'This campaign has already started');
  if (!campaign.agent_id || !campaign.number_id) throw new AppError(400, 'Pick an agent and a calling number first');
  const listIds = await db('voice_campaign_lists').where('campaign_id', campaignId).pluck('list_id');
  await assertListsAllowChannel(orgId, listIds, 'voice');
  await checkCallMinutes(orgId);
  const when = scheduleAt ? new Date(scheduleAt) : new Date();
  if (scheduleAt && when.getTime() > Date.now() + 60_000) {
    await db('voice_campaigns').where('id', campaignId).update({ state: 'scheduled', schedule_at: when, updated_at: new Date() });
  } else {
    await db('voice_campaigns').where('id', campaignId).update({ state: 'queued', schedule_at: when, updated_at: new Date() });
    await enqueueExpand(campaignId);
  }
  return getCampaign(orgId, campaignId);
}

function enqueueExpand(campaignId: string) {
  return safeQueueAdd(voiceCampaignQueue, 'expand', { campaign_id: campaignId }, { removeOnComplete: 1000, removeOnFail: 1000 });
}

/** Worker: create one queued call per eligible phone number. */
export async function expandCampaign(campaignId: string) {
  const lockKey = `voice:expand:${campaignId}`;
  if ((await redis.set(lockKey, '1', 'EX', 900, 'NX')) !== 'OK') return;
  try {
    const campaign = await db('voice_campaigns').where('id', campaignId).first();
    if (!campaign || campaign.state !== 'queued') return;
    const fail = (reason: string) => db('voice_campaigns').where('id', campaignId)
      .update({ state: 'failed', failure_reason: reason, updated_at: new Date() });
    const number = campaign.number_id ? await db('voice_numbers as n').join('voice_provider_accounts as a', 'a.id', 'n.account_id')
      .where('n.id', campaign.number_id).select('n.*', 'a.provider').first() : null;
    if (!number || !number.is_active) return fail('The calling number is missing or turned off');

    // A crashed earlier attempt may have queued some calls already
    await db('calls').where({ campaign_id: campaignId, status: 'queued' }).delete();
    const recipients = await audienceQuery(campaign.org_id, campaignId, campaign.require_consent)
      .distinctOn('ct.phone_e164').select('ct.id', 'ct.phone_e164').orderBy('ct.phone_e164');
    const [{ members }] = await db('contacts as ct')
      .join('subscriptions as s', 's.contact_id', 'ct.id')
      .join('voice_campaign_lists as cl', 'cl.list_id', 's.list_id')
      .where({ 'cl.campaign_id': campaignId, 'ct.org_id': campaign.org_id, 's.opt_out': false })
      .countDistinct('ct.id as members');
    if (!recipients.length) {
      return fail(campaign.require_consent
        ? 'No one to call: nobody on these lists has a valid phone number and call consent'
        : 'No one to call: nobody on these lists has a valid phone number');
    }

    const now = new Date();
    for (let i = 0; i < recipients.length; i += 500) {
      await db('calls').insert(recipients.slice(i, i + 500).map((r) => ({
        org_id: campaign.org_id, direction: 'outbound', source: 'campaign', agent_id: campaign.agent_id,
        campaign_id: campaignId, number_id: number.id, contact_id: r.id, from_e164: number.phone_e164, to_e164: r.phone_e164,
        provider: number.provider, status: 'queued', max_attempts: campaign.max_attempts, scheduled_at: now,
        created_by: campaign.created_by,
      })));
    }
    await db('voice_campaigns').where('id', campaignId).update({
      state: 'running', failure_reason: null, stat_total: recipients.length,
      stat_skipped: Math.max(0, Number(members) - recipients.length), started_at: now, updated_at: now,
    });
    await nudgeDialer();
  } finally {
    await redis.del(lockKey);
  }
}

/** Worker cron: start scheduled campaigns that are due; retry expansions that never finished. */
export async function enqueueDueCampaigns() {
  const due = await db('voice_campaigns').where('state', 'scheduled').where('schedule_at', '<=', new Date()).select('id');
  for (const c of due) {
    const updated = await db('voice_campaigns').where({ id: c.id, state: 'scheduled' }).update({ state: 'queued', updated_at: new Date() });
    if (updated) await enqueueExpand(c.id);
  }
  const stuck = await db('voice_campaigns').where('state', 'queued').where('updated_at', '<', new Date(Date.now() - 15 * 60_000)).select('id');
  for (const c of stuck) {
    await db('voice_campaigns').where('id', c.id).update({ updated_at: new Date() });
    await enqueueExpand(c.id);
  }
}

export async function pauseCampaign(orgId: string, campaignId: string) {
  const campaign = await getCampaign(orgId, campaignId);
  if (campaign.state !== 'running') throw new AppError(400, 'Only a running campaign can be paused');
  await db('voice_campaigns').where('id', campaignId).update({ state: 'paused', updated_at: new Date() });
  return getCampaign(orgId, campaignId);
}

export async function resumeCampaign(orgId: string, campaignId: string) {
  const campaign = await getCampaign(orgId, campaignId);
  if (campaign.state !== 'paused') throw new AppError(400, 'Only a paused campaign can be resumed');
  await checkCallMinutes(orgId);
  await db('voice_campaigns').where('id', campaignId).update({ state: 'running', failure_reason: null, updated_at: new Date() });
  await maybeCompleteVoiceCampaign(campaignId);
  await nudgeDialer();
  return getCampaign(orgId, campaignId);
}

export async function cancelCampaign(orgId: string, campaignId: string) {
  const campaign = await getCampaign(orgId, campaignId);
  if (['done', 'cancelled', 'failed'].includes(campaign.state)) throw new AppError(400, 'This campaign has already finished');
  await db('calls').where({ campaign_id: campaignId, status: 'queued' })
    .update({ status: 'canceled', end_reason: 'campaign_cancelled', updated_at: new Date() });
  await db('voice_campaigns').where('id', campaignId).update({ state: 'cancelled', completed_at: new Date(), updated_at: new Date() });
  return getCampaign(orgId, campaignId);
}
