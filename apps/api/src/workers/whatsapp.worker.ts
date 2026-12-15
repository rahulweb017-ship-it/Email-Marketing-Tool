import { Worker } from 'bullmq';
import { redis } from '../config/redis.js';
import { enqueueDueCampaigns, expandCampaign } from '../modules/whatsapp/whatsapp-campaigns.service.js';
import { processInboundEvent, processMetaWebhook, type InboundEvent } from '../modules/whatsapp/whatsapp-inbound.service.js';
import { runAutoReply } from '../modules/whatsapp/whatsapp-ai.service.js';
import { classifyConversation } from '../modules/ai/inbox.service.js';
import { processStoreWebhook, runStoreTick, syncOrderToStore } from '../modules/whatsapp/whatsapp-stores.service.js';
import { runBillReminders } from '../modules/whatsapp/whatsapp-bills.service.js';

/** Campaign expansion + the scheduled-campaign check. */
export function createWhatsAppCampaignWorker() {
  return new Worker('whatsapp-campaign', async (job) => {
    if (job.name === 'check-scheduled-whatsapp') return enqueueDueCampaigns();
    if (job.name === 'expand') return expandCampaign(job.data.campaign_id);
  }, { connection: redis, concurrency: 2 });
}

/** Meta webhooks and QR-session events share one processor. */
export function createWhatsAppInboundWorker() {
  return new Worker('whatsapp-inbound', async (job) => {
    if (job.name === 'meta-webhook') return processMetaWebhook(job.data.payload);
    if (job.name === 'event') return processInboundEvent(job.data as InboundEvent);
  }, { connection: redis, concurrency: 5 });
}

export function createWhatsAppAiWorker() {
  return new Worker('whatsapp-ai-reply', async (job) => {
    if (job.name === 'classify') return classifyConversation(job.data.conversation_id);
    return runAutoReply(job.data.conversation_id, job.data.message_id);
  }, { connection: redis, concurrency: 3 });
}

/** Shopify / WooCommerce: webhooks, the minute tick (COD reminders, cart reminders) and writing answers back to the store. */
export function createWhatsAppStoreWorker() {
  return new Worker('whatsapp-store', async (job) => {
    if (job.name === 'store-tick') return runStoreTick();
    if (job.name === 'bill-reminders') return runBillReminders();
    if (job.name === 'webhook') return processStoreWebhook(job.data.store_id, job.data.topic, job.data.payload);
    if (job.name === 'sync') return syncOrderToStore(job.data.order_id, job.data.action);
  }, { connection: redis, concurrency: 3 });
}
