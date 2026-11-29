import { Worker } from 'bullmq';
import { redis } from '../config/redis.js';
import { enqueueDueCampaigns, expandCampaign } from '../modules/voice/voice-campaigns.service.js';
import { dialDue, sweepStale } from '../modules/voice/voice-dialer.service.js';
import { processStatus, type StatusJob } from '../modules/voice/voice-events.service.js';
import { processPostCall } from '../modules/voice/voice-post-call.service.js';

/** Campaign expansion + the scheduled-campaign check. */
export function createVoiceCampaignWorker() {
  return new Worker('voice-campaign', async (job) => {
    if (job.name === 'check-scheduled-voice') return enqueueDueCampaigns();
    if (job.name === 'expand') return expandCampaign(job.data.campaign_id);
  }, { connection: redis, concurrency: 2 });
}

/** The dialer. Concurrency 1: dialDue claims rows with SKIP LOCKED, but one pacer keeps caps simple to reason about. */
export function createVoiceDialWorker() {
  return new Worker('voice-dial', async (job) => {
    if (job.name === 'sweep-stale-calls') return sweepStale();
    return dialDue(); // 'dial-tick' and 'dial-now'
  }, { connection: redis, concurrency: 1 });
}

export function createVoiceEventsWorker() {
  return new Worker('voice-events', async (job) => processStatus(job.data as StatusJob), { connection: redis, concurrency: 5 });
}

export function createVoicePostCallWorker() {
  return new Worker('voice-post-call', async (job) => processPostCall(job.data.call_id), { connection: redis, concurrency: 3 });
}
