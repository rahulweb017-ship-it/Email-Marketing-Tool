import { Worker } from 'bullmq';
import { redis } from '../config/redis.js';
import { runSenderHealthCheck } from '../modules/sending/sender-health.service.js';
import { processFeedbackMailbox } from './bounces.worker.js';

/** Every 15 minutes: reads the platform's complaint (feedback loop) mailbox, then checks each account's rates. */
export function createSenderHealthWorker() {
  return new Worker('sender-health', async () => {
    await processFeedbackMailbox().catch((err) => console.error('[fbl] failed:', (err as Error).message));
    await runSenderHealthCheck();
  }, { connection: redis, concurrency: 1 });
}
