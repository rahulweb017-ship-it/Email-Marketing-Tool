import { Worker } from 'bullmq';
import { db } from '../config/database.js';
import { redis } from '../config/redis.js';
import { qualifyLead } from '../modules/ai/leads-ai.service.js';
import { autoCapture, followUpTick } from '../modules/leads/leads.service.js';
import { runIntake, runLeadSequences, syncAllSources } from '../modules/leads/lead-intake.service.js';
import { runBlogAutopost } from '../modules/blog/blog.service.js';

/** AI qualification, follow-up reminders and auto-capture from campaigns (all on the lead-qualify queue). */
export function createLeadQualifyWorker() {
  return new Worker('lead-qualify', async (job) => {
    if (job.name === 'lead-sources-sync') {
      await syncAllSources();
      return;
    }
    if (job.name === 'blog-autopost') {
      // One writer at a time (an AI post takes a few minutes)
      if (!(await redis.set('blog:autopost:lock', '1', 'EX', 900, 'NX'))) return;
      try {
        const r = await runBlogAutopost();
        if (r.posted) console.log(`[blog] published /blog/${r.slug}`);
      } catch (err: any) {
        console.error('[blog] autopost failed:', err.message);
      } finally {
        await redis.del('blog:autopost:lock');
      }
      return;
    }
    if (job.name === 'lead-sequence') {
      await runLeadSequences();
      return;
    }
    if (job.name === 'lead-intake') {
      await runIntake(job.data.lead_id);
      return;
    }
    if (job.name === 'lead-follow-up') {
      await followUpTick();
      return;
    }
    if (job.name === 'capture-email-click') {
      // Someone clicked a link in an email campaign for the first time
      const trace = await db('mailing_traces as t').join('campaigns as c', 'c.id', 't.campaign_id')
        .where('t.id', job.data.trace_id).first('t.contact_id', 't.campaign_id', 'c.org_id');
      if (trace?.contact_id && trace.org_id) {
        await autoCapture(trace.org_id, 'email_click', { campaign_type: 'email', campaign_id: trace.campaign_id, contact_id: trace.contact_id });
      }
      return;
    }
    await qualifyLead(job.data.lead_id, { silent: true });
  }, { connection: redis, concurrency: 3 });
}
