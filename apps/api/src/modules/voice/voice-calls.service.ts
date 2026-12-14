// Calls: start one, list them, read one with its transcript, hang up, and the overview numbers.
import { db } from '../../config/database.js';
import { voiceDialQueue } from '../../config/queue.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import type { PaginationParams } from '../../shared/utils/pagination.js';
import { toE164 } from '../../shared/utils/phone.js';
import { safeQueueAdd } from '../../shared/utils/queue-helper.js';
import { checkCallMinutes, getCallMinutesUsage, getOrgLimits } from '../usage/usage.service.js';
import { getNumberRow } from './voice-numbers.service.js';
import { BROWSER_NO_PHONE, BROWSER_TEST_SOURCE, providerForCall, setCallStatus, voiceUrls } from './voice.shared.js';
import { LIVE_STATUSES, VOICE_LANGUAGES } from './voice.utils.js';
import { env } from '../../config/env.js';

/** Ask the dialer to look at the queue now instead of waiting for its next tick. */
export function nudgeDialer() {
  return safeQueueAdd(voiceDialQueue, 'dial-now', {}, { removeOnComplete: true, removeOnFail: 100 });
}

export interface QueueCallInput {
  orgId: string;
  agentId: string;
  numberId: string;
  to?: string | null;
  contactId?: string | null;
  source: 'manual' | 'automation' | 'api';
  userId?: string | null;
  /** Place the call no earlier than this (the dialer also keeps to calling hours). */
  scheduledAt?: Date | null;
  leadId?: string | null;
}

/** Create a queued outbound call. The dialer places it within seconds. */
export async function queueCall(input: QueueCallInput) {
  const { orgId } = input;
  const agent = await db('voice_agents').where({ id: input.agentId, org_id: orgId }).first();
  if (!agent) throw new AppError(404, 'Agent not found');
  if (!agent.is_active) throw new AppError(400, 'This agent is turned off');
  const number = await getNumberRow(orgId, input.numberId);
  if (!number.is_active) throw new AppError(400, 'This calling number is turned off');

  let contact: any = null;
  if (input.contactId) {
    contact = await db('contacts').where({ id: input.contactId, org_id: orgId }).first();
    if (!contact) throw new AppError(404, 'Contact not found');
  }
  const to = toE164(input.to || contact?.phone_e164 || contact?.phone || null, contact?.country_code || 'IN');
  if (!to) throw new AppError(400, contact ? 'This contact has no valid phone number' : 'That phone number is not valid');
  contact ??= await db('contacts').where({ org_id: orgId, phone_e164: to }).first();
  if (contact?.call_opt_out) throw new AppError(400, 'This person asked not to be called');
  if (contact?.is_blacklisted) throw new AppError(400, 'This contact is blacklisted');
  await checkCallMinutes(orgId);

  const [call] = await db('calls').insert({
    org_id: orgId,
    direction: 'outbound',
    source: input.source,
    agent_id: agent.id,
    number_id: number.id,
    contact_id: contact?.id ?? null,
    from_e164: number.phone_e164,
    to_e164: to,
    provider: number.provider,
    status: 'queued',
    max_attempts: 1,
    scheduled_at: input.scheduledAt ?? new Date(),
    ...(input.leadId ? { lead_id: input.leadId } : {}),
    created_by: input.userId ?? null,
  }).returning('*');
  if (!input.scheduledAt || input.scheduledAt <= new Date()) await nudgeDialer();
  return call;
}

/**
 * Talk to an agent through the browser mic. Creates a call row the voice gateway accepts on its normal
 * signed WebSocket path; the page connects within seconds or the dialer's sweep closes it as unanswered.
 * Uses real speech and AI, so it counts against the plan's minutes and concurrent calls like a phone call.
 */
export async function startBrowserTest(orgId: string, userId: string, agentId: string, phoneInput?: string | null) {
  const agent = await db('voice_agents').where({ id: agentId, org_id: orgId }).first();
  if (!agent) throw new AppError(404, 'Agent not found');
  if (!env.SARVAM_API_KEY) throw new AppError(503, 'Speech is not set up on this server yet (SARVAM_API_KEY is missing)');
  if (!env.ANTHROPIC_API_KEY) throw new AppError(503, 'AI is not set up on this server yet (ANTHROPIC_API_KEY is missing)');
  let phone: string | null = null;
  if (phoneInput?.trim()) {
    phone = toE164(phoneInput, 'IN');
    if (!phone) throw new AppError(400, 'Enter a valid mobile number, e.g. +91 98765 43210');
  }
  await checkCallMinutes(orgId);
  const [limits, live] = await Promise.all([
    getOrgLimits(orgId),
    db('calls').where('org_id', orgId).whereIn('status', LIVE_STATUSES).count('id as n').first(),
  ]);
  if (Number(live?.n || 0) >= limits.max_concurrent_calls) {
    throw new AppError(429, 'All your call lines are busy right now. Try again when a call ends.');
  }

  const [call] = await db('calls').insert({
    org_id: orgId,
    direction: 'outbound',
    source: BROWSER_TEST_SOURCE,
    agent_id: agent.id,
    from_e164: BROWSER_NO_PHONE,
    to_e164: phone || BROWSER_NO_PHONE,
    provider: 'browser',
    // "ringing" until the page's audio connects; the dialer sweep closes it after 3 minutes if it never does
    status: 'ringing',
    max_attempts: 1,
    dialed_at: new Date(),
    created_by: userId,
  }).returning('*');
  return { call_id: call.id, stream_path: new URL(voiceUrls.stream(call.id)).pathname };
}

export async function listCalls(orgId: string, pagination: PaginationParams, filters: {
  status?: string; outcome?: string; direction?: string; campaign_id?: string; agent_id?: string; contact_id?: string; search?: string;
}) {
  const base = db('calls as c')
    .leftJoin('voice_agents as a', 'a.id', 'c.agent_id')
    .leftJoin('contacts as ct', 'ct.id', 'c.contact_id')
    .leftJoin('voice_campaigns as vc', 'vc.id', 'c.campaign_id')
    .where('c.org_id', orgId);
  if (filters.status) base.where('c.status', filters.status);
  if (filters.outcome) base.where('c.outcome', filters.outcome);
  if (filters.direction) base.where('c.direction', filters.direction);
  if (filters.campaign_id) base.where('c.campaign_id', filters.campaign_id);
  if (filters.agent_id) base.where('c.agent_id', filters.agent_id);
  if (filters.contact_id) base.where('c.contact_id', filters.contact_id);
  if (filters.search) {
    const s = `%${filters.search.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
    base.where((q) => q.whereILike('c.to_e164', s).orWhereILike('c.from_e164', s)
      .orWhereILike('ct.first_name', s).orWhereILike('ct.last_name', s).orWhereILike('c.summary', s));
  }
  const [{ count }] = await base.clone().count('c.id as count');
  const data = await base.clone()
    .select('c.id', 'c.direction', 'c.source', 'c.status', 'c.outcome', 'c.sentiment', 'c.summary', 'c.language',
      'c.from_e164', 'c.to_e164', 'c.duration_s', 'c.attempt', 'c.created_at', 'c.answered_at', 'c.ended_at', 'c.error',
      'c.contact_id', 'c.lead_id', 'c.campaign_id', 'a.name as agent_name', 'vc.name as campaign_name',
      'ct.first_name', 'ct.last_name')
    .orderBy('c.created_at', 'desc').limit(pagination.per_page).offset(pagination.offset);
  return { data, total: Number(count) };
}

export async function getCall(orgId: string, callId: string) {
  const call = await db('calls as c')
    .leftJoin('voice_agents as a', 'a.id', 'c.agent_id')
    .leftJoin('contacts as ct', 'ct.id', 'c.contact_id')
    .leftJoin('voice_campaigns as vc', 'vc.id', 'c.campaign_id')
    .where({ 'c.id': callId, 'c.org_id': orgId })
    .select('c.*', 'a.name as agent_name', 'vc.name as campaign_name', 'ct.first_name', 'ct.last_name', 'ct.email as contact_email')
    .first();
  if (!call) throw new AppError(404, 'Call not found');
  const turns = await db('call_turns').where('call_id', callId).orderBy('id')
    .select('id', 'role', 'text', 'language', 'at_ms', 'latency_ms', 'interrupted');
  return { ...call, turns };
}

export async function hangupCall(orgId: string, callId: string) {
  const call = await db('calls').where({ id: callId, org_id: orgId }).first();
  if (!call) throw new AppError(404, 'Call not found');
  if (call.status === 'queued') {
    await setCallStatus(callId, 'canceled', { end_reason: 'canceled_by_user', ended_at: new Date() });
    return getCall(orgId, callId);
  }
  if (!(LIVE_STATUSES as string[]).includes(call.status)) throw new AppError(400, 'This call has already ended');
  if (call.provider === 'browser') throw new AppError(400, 'This is a browser test. Close its window to end it.');
  if (call.provider_call_id) {
    const provider = await providerForCall(call);
    await provider.hangup(call.provider_call_id).catch((err) => {
      throw new AppError(502, `Could not hang up: ${err.message}`);
    });
  }
  await db('calls').where('id', callId).update({ end_reason: 'hung_up_by_user', updated_at: new Date() });
  return getCall(orgId, callId);
}

export async function overview(orgId: string, days = 30) {
  const since = new Date(Date.now() - days * 86_400_000);
  // Browser tests are left out of the stats (they still use minutes, shown under usage)
  const base = () => db('calls').where('org_id', orgId).where('created_at', '>=', since).whereNot('source', BROWSER_TEST_SOURCE);
  const [byStatus, byOutcome, byLanguage, [totals], live, limits, minutesUsed] = await Promise.all([
    base().groupBy('status').select('status').count('id as count'),
    base().whereNotNull('outcome').groupBy('outcome').select('outcome').count('id as count'),
    base().whereNotNull('language').groupBy('language').select('language').count('id as count'),
    base().select(
      db.raw('count(*)::int as total'),
      db.raw(`count(*) filter (where answered_at is not null)::int as answered`),
      db.raw('coalesce(sum(duration_s), 0)::int as talk_seconds'),
      db.raw('coalesce(avg(duration_s) filter (where answered_at is not null), 0)::int as avg_duration_s'),
      db.raw('avg(avg_latency_ms)::int as avg_latency_ms'),
    ),
    db('calls').where('org_id', orgId).whereIn('status', LIVE_STATUSES).count('id as count').first(),
    getOrgLimits(orgId),
    getCallMinutesUsage(orgId),
  ]);
  const count = (rows: any[], key: string) => Object.fromEntries(rows.map((r) => [r[key], Number(r.count)]));
  return {
    days,
    totals,
    by_status: count(byStatus, 'status'),
    by_outcome: count(byOutcome, 'outcome'),
    by_language: count(byLanguage, 'language'),
    live_calls: Number(live?.count || 0),
    usage: {
      minutes_used: minutesUsed,
      minutes_limit: limits.max_call_minutes_per_month,
      max_concurrent_calls: limits.max_concurrent_calls,
      max_voice_numbers: limits.max_voice_numbers,
    },
    setup: {
      speech_configured: !!env.SARVAM_API_KEY,
      ai_configured: !!env.ANTHROPIC_API_KEY,
      public_url: env.PUBLIC_BASE_URL,
      public_url_ok: /^https:\/\//.test(env.PUBLIC_BASE_URL),
    },
    languages: VOICE_LANGUAGES,
  };
}
