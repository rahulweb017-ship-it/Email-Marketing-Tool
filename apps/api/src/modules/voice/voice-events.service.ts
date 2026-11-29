// Worker: applies provider status webhooks to calls — ringing, answered, finished — and schedules retries.
import { db } from '../../config/database.js';
import { createProvider } from './providers/index.js';
import { maybeCompleteVoiceCampaign, queuePostCall, setCallStatus } from './voice.shared.js';
import { isTerminal, mapProviderStatus, retryDecision } from './voice.utils.js';
import { nudgeDialer } from './voice-calls.service.js';

export interface StatusJob {
  provider: string;
  call_id: string;
  body: Record<string, unknown>;
}

export async function processStatus(job: StatusJob) {
  const call = await db('calls').where('id', job.call_id).first();
  if (!call) return;
  // parseStatus only reads the body; it needs no credentials
  const update = createProvider(job.provider, {} as any).parseStatus(job.body);
  const status = mapProviderStatus(job.provider, update.rawStatus);
  if (!status) return;

  const extra: Record<string, unknown> = {};
  // Plivo addresses the call by request id until answered, then by CallUUID; keep the newest
  if (update.providerCallId && update.providerCallId !== call.provider_call_id) extra.provider_call_id = update.providerCallId;
  if (update.recordingUrl) extra.recording_url = update.recordingUrl;

  if (status === 'in_progress') {
    await setCallStatus(call.id, 'in_progress', { ...extra, answered_at: call.answered_at || new Date() });
    return;
  }
  if (!isTerminal(status)) {
    await setCallStatus(call.id, status, extra);
    return;
  }

  if (update.durationS != null) extra.duration_s = update.durationS;
  if (update.hangupCause && status !== 'completed') extra.error = update.hangupCause.slice(0, 500);

  // No answer / busy on a campaign with attempts left: back in the queue for later.
  if (!isTerminal(call.status) && call.campaign_id && (status === 'no_answer' || status === 'busy')) {
    const campaign = await db('voice_campaigns').where('id', call.campaign_id).select('retry_delay_min').first();
    const decision = retryDecision(status, call.attempt, call.max_attempts, campaign?.retry_delay_min ?? 60, new Date());
    if (decision.retry) {
      await db('calls').where({ id: call.id, status: call.status }).update({
        status: 'queued', scheduled_at: decision.at, provider_call_id: null, error: `Attempt ${call.attempt}: ${status.replace('_', ' ')}`,
        updated_at: new Date(),
      });
      return;
    }
  }

  const changed = await setCallStatus(call.id, status, { ...extra, ended_at: call.ended_at || new Date() });
  if (status === 'completed' || call.answered_at) await queuePostCall(call.id);
  if (changed) {
    await maybeCompleteVoiceCampaign(call.campaign_id);
    await nudgeDialer(); // a slot just freed up
  }
}
