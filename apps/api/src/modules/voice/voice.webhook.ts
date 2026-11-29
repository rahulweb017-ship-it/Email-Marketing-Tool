// Public endpoints the telephony provider calls: answer (returns XML that connects the audio stream),
// status callbacks, transfer XML and inbound calls. Every URL carries an HMAC token for its call/number.
import { Router, type Response } from 'express';
import crypto from 'crypto';
import { db } from '../../config/database.js';
import { voiceEventsQueue } from '../../config/queue.js';
import { toE164 } from '../../shared/utils/phone.js';
import { safeQueueAdd } from '../../shared/utils/queue-helper.js';
import { getCallMinutesUsage, getOrgLimits } from '../usage/usage.service.js';
import { createProvider, VOICE_PROVIDERS } from './providers/index.js';
import type { TelephonyProvider } from './providers/types.js';
import { verifyVoiceToken, voiceUrls } from './voice.shared.js';
import { LIVE_STATUSES, isTerminal } from './voice.utils.js';

export const voiceWebhookRouter = Router();

function xml(res: Response, body: string) {
  res.type('application/xml').send(body);
}

// The webhook paths only need the XML builders, which don't use credentials.
function providerShell(name: string): TelephonyProvider | null {
  return (VOICE_PROVIDERS as string[]).includes(name) ? createProvider(name, {} as any) : null;
}

const body = (req: any): Record<string, unknown> => ({ ...(req.query || {}), ...(req.body || {}) });

// ─── Outbound: the callee answered ───
voiceWebhookRouter.all('/webhooks/voice/:provider/answer/:callId/:token', async (req, res, next) => {
  try {
    const provider = providerShell(req.params.provider);
    if (!provider || !verifyVoiceToken('call', req.params.callId, req.params.token)) return res.status(403).end();
    const call = await db('calls as c').leftJoin('voice_agents as a', 'a.id', 'c.agent_id')
      .where('c.id', req.params.callId).select('c.status', 'a.max_duration_s').first();
    if (!call || isTerminal(call.status)) return xml(res, provider.hangupXml());
    xml(res, provider.streamXml(voiceUrls.stream(req.params.callId), { timeLimitS: (call.max_duration_s || 300) + 30 }));
  } catch (err) { next(err); }
});

// ─── Status callbacks (ringing / answered / completed / ...) ───
voiceWebhookRouter.post('/webhooks/voice/:provider/status/:callId/:token', async (req, res, next) => {
  try {
    if (!providerShell(req.params.provider) || !verifyVoiceToken('call', req.params.callId, req.params.token)) return res.status(403).end();
    await safeQueueAdd(voiceEventsQueue, 'status', { provider: req.params.provider, call_id: req.params.callId, body: body(req) },
      { removeOnComplete: 1000, removeOnFail: 1000, attempts: 3, backoff: { type: 'exponential', delay: 2000 } });
    res.status(200).end();
  } catch (err) { next(err); }
});

// ─── Transfer: the provider fetches this when the agent hands the call to a person ───
voiceWebhookRouter.all('/webhooks/voice/:provider/transfer/:callId/:token', async (req, res, next) => {
  try {
    const provider = providerShell(req.params.provider);
    if (!provider || !verifyVoiceToken('call', req.params.callId, req.params.token)) return res.status(403).end();
    const call = await db('calls as c').leftJoin('voice_agents as a', 'a.id', 'c.agent_id')
      .where('c.id', req.params.callId).select('c.from_e164', 'c.to_e164', 'c.direction', 'a.transfer_number').first();
    if (!call?.transfer_number) return xml(res, provider.hangupXml());
    // Caller ID shown to the human: the business number
    const businessNumber = call.direction === 'outbound' ? call.from_e164 : call.to_e164;
    xml(res, provider.dialXml(call.transfer_number, businessNumber));
  } catch (err) { next(err); }
});

// ─── Inbound: someone called one of the org's numbers ───
voiceWebhookRouter.all('/webhooks/voice/:provider/inbound/:numberId/:token', async (req, res, next) => {
  try {
    const provider = providerShell(req.params.provider);
    if (!provider) return res.status(404).end();
    const number = await db('voice_numbers').where('id', req.params.numberId).first();
    const given = Buffer.from(String(req.params.token));
    const expected = Buffer.from(String(number?.inbound_token || ''));
    if (!number || given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return res.status(403).end();

    const sorry = 'Sorry, no one can take your call right now. Please try again later.';
    if (!number.is_active || !number.inbound_agent_id) return xml(res, provider.hangupXml(sorry));
    const limits = await getOrgLimits(number.org_id);
    if (!limits.features?.voice) return xml(res, provider.hangupXml(sorry));
    const [{ count: live }] = await db('calls').where('org_id', number.org_id).whereIn('status', LIVE_STATUSES).count('id as count');
    if (Number(live) >= limits.max_concurrent_calls || await getCallMinutesUsage(number.org_id) >= limits.max_call_minutes_per_month) {
      return xml(res, provider.hangupXml(sorry));
    }

    const update = provider.parseStatus(body(req));
    const raw = body(req);
    const rawFrom = String(raw.From || raw.from || raw.Caller || '');
    const from = toE164(rawFrom.startsWith('+') ? rawFrom : `+${rawFrom}`, 'IN') || rawFrom;
    const contact = await db('contacts').where({ org_id: number.org_id, phone_e164: from }).select('id').first();
    const [call] = await db('calls').insert({
      org_id: number.org_id,
      direction: 'inbound',
      source: 'inbound',
      agent_id: number.inbound_agent_id,
      number_id: number.id,
      contact_id: contact?.id ?? null,
      from_e164: from.slice(0, 20),
      to_e164: number.phone_e164,
      provider: req.params.provider,
      provider_call_id: update.providerCallId ?? null,
      status: 'ringing',
      attempt: 1,
    }).returning(['id']);
    const agent = await db('voice_agents').where('id', number.inbound_agent_id).select('max_duration_s').first();
    xml(res, provider.streamXml(voiceUrls.stream(call.id), {
      timeLimitS: (agent?.max_duration_s || 300) + 30,
      statusUrl: voiceUrls.status(req.params.provider, call.id),
    }));
  } catch (err) { next(err); }
});
