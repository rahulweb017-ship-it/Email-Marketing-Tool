// Data-access helpers shared by the API, the worker and the voice-gateway process.
import crypto from 'crypto';
import { db } from '../../config/database.js';
import { env } from '../../config/env.js';
import { voicePostCallQueue } from '../../config/queue.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { decryptString, encryptString } from '../../shared/utils/crypto.js';
import { safeQueueAdd } from '../../shared/utils/queue-helper.js';
import { createNotification } from '../notifications/notification.service.js';
import { createProvider } from './providers/index.js';
import type { ProviderCredentials, TelephonyProvider } from './providers/types.js';
import { canTransition, isTerminal, type CallStatus } from './voice.utils.js';

const CREDENTIALS_SALT = 'voice-credentials';

/** calls.source for a test conversation through the browser mic (no phone line, no lead created). */
export const BROWSER_TEST_SOURCE = 'browser_test';
/** calls.to_e164 / from_e164 placeholder when a browser test has no real phone number. */
export const BROWSER_NO_PHONE = 'browser';

export function encryptVoiceCredentials(creds: ProviderCredentials): string {
  return encryptString(JSON.stringify(creds), CREDENTIALS_SALT);
}

export function decryptVoiceCredentials(encrypted: string): ProviderCredentials {
  return JSON.parse(decryptString(encrypted, CREDENTIALS_SALT));
}

export function providerForAccount(account: { provider: string; credentials_encrypted: string }): TelephonyProvider {
  return createProvider(account.provider, decryptVoiceCredentials(account.credentials_encrypted));
}

/** Provider for the number a call was placed from / received on. */
export async function providerForCall(call: { number_id: string | null }): Promise<TelephonyProvider> {
  if (!call.number_id) throw new AppError(400, 'This call has no phone number attached');
  const account = await db('voice_numbers as n')
    .join('voice_provider_accounts as a', 'a.id', 'n.account_id')
    .where('n.id', call.number_id)
    .select('a.provider', 'a.credentials_encrypted')
    .first();
  if (!account) throw new AppError(400, 'The phone number for this call no longer exists');
  return providerForAccount(account);
}

// ─── Signed URLs ───
// Telephony webhooks and the audio WebSocket carry an HMAC of the call id in the path, so nobody can
// fetch another call's script or inject audio by guessing ids. Provider-agnostic (no per-provider signatures).

export function signVoiceToken(kind: string, id: string): string {
  return crypto.createHmac('sha256', env.HMAC_SECRET).update(`voice:${kind}:${id}`).digest('hex').slice(0, 32);
}

export function verifyVoiceToken(kind: string, id: string, token: string | undefined): boolean {
  if (!token) return false;
  const expected = Buffer.from(signVoiceToken(kind, id));
  const given = Buffer.from(String(token));
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

function wsBase(): string {
  return env.VOICE_WS_URL || env.PUBLIC_BASE_URL.replace(/^http/, 'ws');
}

export const voiceUrls = {
  answer: (provider: string, callId: string) =>
    `${env.PUBLIC_BASE_URL}/webhooks/voice/${provider}/answer/${callId}/${signVoiceToken('call', callId)}`,
  status: (provider: string, callId: string) =>
    `${env.PUBLIC_BASE_URL}/webhooks/voice/${provider}/status/${callId}/${signVoiceToken('call', callId)}`,
  transfer: (provider: string, callId: string) =>
    `${env.PUBLIC_BASE_URL}/webhooks/voice/${provider}/transfer/${callId}/${signVoiceToken('call', callId)}`,
  inbound: (provider: string, numberId: string, inboundToken: string) =>
    `${env.PUBLIC_BASE_URL}/webhooks/voice/${provider}/inbound/${numberId}/${inboundToken}`,
  stream: (callId: string) => `${wsBase()}/voice/stream/${callId}/${signVoiceToken('stream', callId)}`,
};

// ─── Call state ───

/**
 * Move a call forward. Never moves backwards (a late "ringing" can't undo "in_progress") and never
 * leaves a final state. Returns true when the row changed.
 */
export async function setCallStatus(callId: string, status: CallStatus, extra: Record<string, unknown> = {}): Promise<boolean> {
  const call = await db('calls').where('id', callId).select('status').first();
  if (!call || !canTransition(call.status, status)) {
    // Still record late details (duration, recording) on a finished call
    if (call && Object.keys(extra).length) await db('calls').where('id', callId).update({ ...extra, updated_at: new Date() });
    return false;
  }
  const updated = await db('calls').where({ id: callId, status: call.status })
    .update({ ...extra, status, updated_at: new Date() });
  return updated > 0;
}

export function queuePostCall(callId: string, delayMs = 8_000) {
  return safeQueueAdd(voicePostCallQueue, 'post-call', { call_id: callId }, {
    jobId: `postcall-${callId}`, delay: delayMs, removeOnComplete: 1000, removeOnFail: 1000,
    attempts: 3, backoff: { type: 'exponential', delay: 10_000 },
  });
}

/** Mark a running campaign done once no call is waiting or live. */
export async function maybeCompleteVoiceCampaign(campaignId: string | null) {
  if (!campaignId) return;
  const [{ count }] = await db('calls').where('campaign_id', campaignId)
    .whereIn('status', ['queued', 'dialing', 'ringing', 'in_progress']).count('id as count');
  if (Number(count) > 0) return;
  const campaign = await db('voice_campaigns').where('id', campaignId).first();
  if (!campaign || campaign.state !== 'running') return;
  const [{ answered }] = await db('calls').where({ campaign_id: campaignId, status: 'completed' }).count('id as answered');
  const updated = await db('voice_campaigns').where({ id: campaignId, state: 'running' })
    .update({ state: 'done', completed_at: new Date(), updated_at: new Date() });
  if (!updated) return;
  await createNotification(campaign.org_id, {
    title: `Call campaign "${campaign.name}" finished`,
    body: `${answered} of ${campaign.stat_total} calls were answered.`,
    type: 'success',
    link: `/calls/campaigns/${campaign.id}`,
  }).catch(() => {});
}

export { isTerminal };
