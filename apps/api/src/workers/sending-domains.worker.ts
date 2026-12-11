import { Worker } from 'bullmq';
import { redis } from '../config/redis.js';
import { recheckDomains } from '../modules/sending-domains/sending-domains.service.js';

/** Hourly run; each verified sending domain is re-checked once it is 20h since its last check. */
export function createSendingDomainsWorker() {
  return new Worker('sending-domains', async () => {
    await recheckDomains();
  }, { connection: redis, concurrency: 1 });
}
