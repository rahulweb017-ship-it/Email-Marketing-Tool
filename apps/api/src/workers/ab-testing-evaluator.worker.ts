import { Worker, Job } from 'bullmq';
import { redis } from '../config/redis.js';
import { evaluateDueTests } from '../modules/ab-testing/ab-testing.service.js';

/**
 * A/B Testing Evaluator Worker
 * Runs every 5 minutes: tests whose waiting time is over get their winner picked (by open or
 * click rate) and, unless turned off, the winner is sent to everyone who wasn't in the test.
 */
async function evaluateAbTests(_job: Job) {
  const n = await evaluateDueTests();
  if (n > 0) console.log(`[ab-testing-evaluator] Evaluated ${n} A/B test(s)`);
}

export function createAbTestingEvaluatorWorker() {
  return new Worker('ab-testing-evaluate', evaluateAbTests, {
    connection: redis,
    concurrency: 1,
  });
}
