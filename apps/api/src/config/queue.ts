import { Queue } from 'bullmq';
import { redis } from './redis.js';

const defaultOpts = { connection: redis };

export const emailSendQueue = new Queue('email-send', defaultOpts);
export const campaignProcessQueue = new Queue('email-campaign-process', defaultOpts);
export const campaignSchedulerQueue = new Queue('email-campaign-scheduler', defaultOpts);
export const trackingProcessQueue = new Queue('tracking-process', defaultOpts);
export const trackingFlushQueue = new Queue('tracking-flush', defaultOpts);
export const automationSyncQueue = new Queue('automation-sync', defaultOpts);
export const automationExecuteQueue = new Queue('automation-execute', defaultOpts);
export const automationEventQueue = new Queue('automation-event', defaultOpts);
export const abTestingEvaluateQueue = new Queue('ab-testing-evaluate', defaultOpts);
export const webhookProcessQueue = new Queue('webhook-process', defaultOpts);
export const importContactsQueue = new Queue('import-contacts', defaultOpts);
export const engagementScoringQueue = new Queue('engagement-scoring', defaultOpts);
export const socialPublishQueue = new Queue('social-publish', defaultOpts);
export const socialMetricsQueue = new Queue('social-metrics', defaultOpts);
export const whatsappCampaignQueue = new Queue('whatsapp-campaign', defaultOpts);
export const whatsappInboundQueue = new Queue('whatsapp-inbound', defaultOpts);
export const whatsappAiQueue = new Queue('whatsapp-ai-reply', defaultOpts);
export const whatsappSessionQueue = new Queue('whatsapp-session', defaultOpts);
export const whatsappStoreQueue = new Queue('whatsapp-store', defaultOpts);
export const leadQualifyQueue = new Queue('lead-qualify', defaultOpts);
export const voiceCampaignQueue = new Queue('voice-campaign', defaultOpts);
export const voiceDialQueue = new Queue('voice-dial', defaultOpts);
export const voiceEventsQueue = new Queue('voice-events', defaultOpts);
export const voicePostCallQueue = new Queue('voice-post-call', defaultOpts);
export const billingQueue = new Queue('billing', defaultOpts);
export const sendingDomainsQueue = new Queue('sending-domains', defaultOpts);
export const bouncesQueue = new Queue('bounces', defaultOpts);
export const senderHealthQueue = new Queue('sender-health', defaultOpts);

export const queues = {
  emailSend: emailSendQueue,
  campaignProcess: campaignProcessQueue,
  campaignScheduler: campaignSchedulerQueue,
  trackingProcess: trackingProcessQueue,
  trackingFlush: trackingFlushQueue,
  automationSync: automationSyncQueue,
  automationExecute: automationExecuteQueue,
  automationEvent: automationEventQueue,
  abTestingEvaluate: abTestingEvaluateQueue,
  webhookProcess: webhookProcessQueue,
  importContacts: importContactsQueue,
  engagementScoring: engagementScoringQueue,
  socialPublish: socialPublishQueue,
  socialMetrics: socialMetricsQueue,
  whatsappCampaign: whatsappCampaignQueue,
  whatsappInbound: whatsappInboundQueue,
  whatsappAi: whatsappAiQueue,
  whatsappSession: whatsappSessionQueue,
  whatsappStore: whatsappStoreQueue,
  leadQualify: leadQualifyQueue,
  voiceCampaign: voiceCampaignQueue,
  voiceDial: voiceDialQueue,
  voiceEvents: voiceEventsQueue,
  voicePostCall: voicePostCallQueue,
  billing: billingQueue,
  sendingDomains: sendingDomainsQueue,
  bounces: bouncesQueue,
  senderHealth: senderHealthQueue,
};
