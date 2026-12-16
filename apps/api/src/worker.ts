import 'dotenv/config';
import { queues } from './config/queue.js';
import { createCampaignProcessorWorker } from './workers/campaign-processor.worker.js';
import { createEmailSenderWorker } from './workers/email-sender.worker.js';
import { createAutomationSyncWorker } from './workers/automation-sync.worker.js';
import { createAutomationExecutorWorker } from './workers/automation-executor.worker.js';
import { createAutomationEventWorker } from './workers/automation-event.worker.js';
import { createStatsFlushWorker } from './workers/stats-flush.worker.js';
import { createCampaignSchedulerWorker } from './workers/campaign-scheduler.worker.js';
import { createAbTestingEvaluatorWorker } from './workers/ab-testing-evaluator.worker.js';
import { createOutgoingWebhookWorker } from './workers/outgoing-webhook.worker.js';
import { createEngagementScorerWorker } from './workers/engagement-scorer.worker.js';
import { createSocialPublisherWorker } from './workers/social-publisher.worker.js';
import { createSocialMetricsWorker } from './workers/social-metrics.worker.js';
import { createLeadQualifyWorker } from './workers/lead-qualify.worker.js';
import { createBillingWorker } from './workers/billing.worker.js';
import { createSendingDomainsWorker } from './workers/sending-domains.worker.js';
import { createBouncesWorker } from './workers/bounces.worker.js';
import { createSenderHealthWorker } from './workers/sender-health.worker.js';
import { createWhatsAppAiWorker, createWhatsAppCampaignWorker, createWhatsAppInboundWorker, createWhatsAppStoreWorker } from './workers/whatsapp.worker.js';
import { createVoiceCampaignWorker, createVoiceDialWorker, createVoiceEventsWorker, createVoicePostCallWorker } from './workers/voice.worker.js';

// Worker intervals
const CAMPAIGN_SCHEDULER_INTERVAL_MS = 60_000; // 60s
const AB_TESTING_EVALUATE_INTERVAL_MS = 300_000; // 5 minutes
const AUTOMATION_SYNC_INTERVAL_MS = 120_000; // 2 minutes
const AUTOMATION_EXECUTE_INTERVAL_MS = 30_000; // 30s
const STATS_FLUSH_INTERVAL_MS = 30_000; // 30s
const ENGAGEMENT_SCORING_INTERVAL_MS = 3_600_000; // 1 hour
const SOCIAL_SCHEDULE_CHECK_INTERVAL_MS = 60_000; // 60s
const SOCIAL_METRICS_INTERVAL_MS = 1_800_000; // 30 minutes
const WHATSAPP_SCHEDULE_CHECK_INTERVAL_MS = 60_000; // 60s
const WHATSAPP_STORE_TICK_INTERVAL_MS = 60_000; // 60s: COD and abandoned-cart reminders
const VOICE_SCHEDULE_CHECK_INTERVAL_MS = 60_000; // 60s
const VOICE_DIAL_INTERVAL_MS = 5_000; // 5s; new calls also nudge the dialer directly
const VOICE_SWEEP_INTERVAL_MS = 60_000; // 60s

console.log('Starting workers...');

// Create all workers
const workers = [
  createCampaignProcessorWorker(),
  createEmailSenderWorker(),
  createAutomationSyncWorker(),
  createAutomationExecutorWorker(),
  createAutomationEventWorker(),
  createStatsFlushWorker(),
  createCampaignSchedulerWorker(),
  createAbTestingEvaluatorWorker(),
  createOutgoingWebhookWorker(),
  createEngagementScorerWorker(),
  createSocialPublisherWorker(),
  createSocialMetricsWorker(),
  createWhatsAppCampaignWorker(),
  createWhatsAppInboundWorker(),
  createWhatsAppAiWorker(),
  createWhatsAppStoreWorker(),
  createLeadQualifyWorker(),
  createBillingWorker(),
  createSendingDomainsWorker(),
  createBouncesWorker(),
  createSenderHealthWorker(),
  createVoiceCampaignWorker(),
  createVoiceDialWorker(),
  createVoiceEventsWorker(),
  createVoicePostCallWorker(),
];

// Add error logging to all workers
workers.forEach((worker, i) => {
  worker.on('error', (err) => {
    console.error(`Worker ${i} error:`, err);
  });
  worker.on('failed', (job, err) => {
    console.error(`Worker ${i} job ${job?.id} failed:`, err.message);
  });
});

// Set up repeatable jobs (cron-like)
async function setupRepeatableJobs() {
  await queues.automationSync.upsertJobScheduler('sync-participants', {
    every: AUTOMATION_SYNC_INTERVAL_MS,
  }, { data: {} });

  await queues.automationExecute.upsertJobScheduler('execute-traces', {
    every: AUTOMATION_EXECUTE_INTERVAL_MS,
  }, { data: {} });

  await queues.trackingFlush.upsertJobScheduler('flush-stats', {
    every: STATS_FLUSH_INTERVAL_MS,
  }, { data: {} });

  await queues.campaignScheduler.upsertJobScheduler('check-scheduled', {
    every: CAMPAIGN_SCHEDULER_INTERVAL_MS,
  }, { data: {} });

  await queues.abTestingEvaluate.upsertJobScheduler('evaluate-ab-tests', {
    every: AB_TESTING_EVALUATE_INTERVAL_MS,
  }, { data: {} });

  await queues.engagementScoring.upsertJobScheduler('recalculate-engagement-scores', {
    every: ENGAGEMENT_SCORING_INTERVAL_MS,
  }, { data: {} });

  await queues.socialPublish.upsertJobScheduler('check-scheduled-social', {
    every: SOCIAL_SCHEDULE_CHECK_INTERVAL_MS,
  }, { data: {} });

  await queues.socialMetrics.upsertJobScheduler('fetch-social-metrics', {
    every: SOCIAL_METRICS_INTERVAL_MS,
  }, { data: {} });

  await queues.whatsappCampaign.upsertJobScheduler('check-scheduled-whatsapp', {
    every: WHATSAPP_SCHEDULE_CHECK_INTERVAL_MS,
  }, { data: {} });

  // Payment reminders for unpaid bills (and AI calls for long-overdue ones)
  await queues.whatsappStore.upsertJobScheduler('bill-reminders', {
    every: 15 * 60_000,
  }, { data: {}, opts: { removeOnComplete: true, removeOnFail: 100 } });

  await queues.whatsappStore.upsertJobScheduler('store-tick', {
    every: WHATSAPP_STORE_TICK_INTERVAL_MS,
  }, { data: {}, opts: { removeOnComplete: true, removeOnFail: 100 } });

  await queues.voiceCampaign.upsertJobScheduler('check-scheduled-voice', {
    every: VOICE_SCHEDULE_CHECK_INTERVAL_MS,
  }, { data: {} });

  await queues.voiceDial.upsertJobScheduler('dial-tick', {
    every: VOICE_DIAL_INTERVAL_MS,
  }, { data: {}, opts: { removeOnComplete: true, removeOnFail: 100 } });

  await queues.voiceDial.upsertJobScheduler('sweep-stale-calls', {
    every: VOICE_SWEEP_INTERVAL_MS,
  }, { data: {} });

  await queues.billing.upsertJobScheduler('billing-tick', {
    every: 60 * 60_000,
  }, { data: {}, opts: { removeOnComplete: true, removeOnFail: 100 } });

  // Re-checks each verified sending domain about once a day (a domain is due 20h after its last check)
  await queues.sendingDomains.upsertJobScheduler('sending-domains-recheck', {
    every: 60 * 60_000,
  }, { data: {}, opts: { removeOnComplete: true, removeOnFail: 100 } });

  // Reads bounce notices from the mailboxes of accounts that send through our own mail server
  await queues.bounces.upsertJobScheduler('read-bounces', {
    every: 5 * 60_000,
  }, { data: {}, opts: { removeOnComplete: true, removeOnFail: 100 } });

  // Bounce / spam-complaint / block rates per account: alerts super admins, pauses the worst
  await queues.senderHealth.upsertJobScheduler('sender-health-check', {
    every: 15 * 60_000,
  }, { data: {}, opts: { removeOnComplete: true, removeOnFail: 100 } });

  await queues.leadQualify.upsertJobScheduler('lead-follow-up', {
    every: 5 * 60_000,
  }, { data: {}, opts: { removeOnComplete: true, removeOnFail: 100 } });

  // Pull new enquiries from connected portals (IndiaMART allows one pull per 5 minutes)
  // Lead follow-up messages (stop when the lead replies)
  await queues.leadQualify.upsertJobScheduler('lead-sequence', {
    every: 10 * 60_000,
  }, { data: {}, opts: { removeOnComplete: true, removeOnFail: 100 } });

  // Website blog: 2 AI posts a day (9:30 and 17:30 IST); the job checks every 30 minutes
  await queues.leadQualify.upsertJobScheduler('blog-autopost', {
    every: 30 * 60_000,
  }, { data: {}, opts: { removeOnComplete: true, removeOnFail: 100 } });

  await queues.leadQualify.upsertJobScheduler('lead-sources-sync', {
    every: 5 * 60_000,
  }, { data: {}, opts: { removeOnComplete: true, removeOnFail: 100 } });

  console.log('Repeatable jobs scheduled');
}

setupRepeatableJobs().catch(console.error);

// Graceful shutdown
async function shutdown() {
  console.log('Shutting down workers...');
  await Promise.all(workers.map((w) => w.close()));
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

console.log(`${workers.length} workers started`);
