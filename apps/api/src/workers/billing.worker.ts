import { Worker } from 'bullmq';
import { redis } from '../config/redis.js';
import { billingTick } from '../modules/billing/billing.service.js';

/** Hourly: reminders before a trial / paid plan ends, and a notice when it has ended (the org is then paused). */
export function createBillingWorker() {
  return new Worker('billing', async () => {
    await billingTick();
  }, { connection: redis, concurrency: 1 });
}
