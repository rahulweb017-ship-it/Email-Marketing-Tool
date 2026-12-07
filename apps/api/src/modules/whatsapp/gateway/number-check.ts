// Looks up which of a campaign's numbers are on WhatsApp, through the campaign's QR-linked session.
// Runs in the whatsapp-gateway process. Bulk lookups are themselves a spam signal, so this goes
// slowly, in small batches, with a daily cap per number.
import { redis } from '../../../config/redis.js';
import { getNumberCheck, setNumberCheck, uncheckedNumbers, type NumberCheckProgress } from '../whatsapp-campaigns.service.js';
import { markWhatsAppExists } from '../whatsapp.shared.js';
import type { SessionManager } from './session-manager.js';

const BATCH = 20;
const GAP_MS = 4000;
const DAILY_LOOKUPS_PER_NUMBER = 2000;

const running = new Set<string>();

function todayKey(accountId: string) {
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  return `wa:check:day:${accountId}:${day}`;
}

/** Starts the check in the background so the session command queue stays free for connect/logout. */
export function startNumberCheck(sessions: SessionManager, job: { org_id: string; campaign_id: string; account_id: string }) {
  if (running.has(job.campaign_id)) return;
  running.add(job.campaign_id);
  run(sessions, job)
    .catch(async (err) => {
      console.error(`[wa-check] ${job.campaign_id}: ${err.message}`);
      const p = (await getNumberCheck(job.campaign_id)) || { state: 'error', total: 0, checked: 0, valid: 0, invalid: 0 };
      await setNumberCheck(job.campaign_id, { ...p, state: 'error', message: 'The check stopped unexpectedly. Try again.' });
    })
    .finally(() => running.delete(job.campaign_id));
}

async function run(sessions: SessionManager, job: { org_id: string; campaign_id: string; account_id: string }) {
  const used = Number(await redis.get(todayKey(job.account_id)) || 0);
  const allowance = Math.max(0, DAILY_LOOKUPS_PER_NUMBER - used);
  const phones = await uncheckedNumbers(job.org_id, job.campaign_id, allowance);
  const progress: NumberCheckProgress = { state: 'running', total: phones.length, checked: 0, valid: 0, invalid: 0 };
  if (!allowance) {
    return setNumberCheck(job.campaign_id, { ...progress, state: 'error', message: `This number has done its ${DAILY_LOOKUPS_PER_NUMBER} lookups for today. Try again tomorrow.` });
  }
  await setNumberCheck(job.campaign_id, progress);

  for (let i = 0; i < phones.length; i += BATCH) {
    const batch = phones.slice(i, i + BATCH);
    const result = await sessions.checkNumbers(job.account_id, batch);
    if (!result) {
      return setNumberCheck(job.campaign_id, { ...progress, state: 'error', message: 'The WhatsApp number disconnected during the check. Reconnect it and try again.' });
    }
    await markWhatsAppExists(job.org_id, result.valid, true);
    await markWhatsAppExists(job.org_id, result.invalid, false);
    await redis.incrby(todayKey(job.account_id), batch.length);
    await redis.expire(todayKey(job.account_id), 2 * 86_400);
    progress.checked += batch.length;
    progress.valid += result.valid.length;
    progress.invalid += result.invalid.length;
    await setNumberCheck(job.campaign_id, progress);
    if (i + BATCH < phones.length) await new Promise((r) => setTimeout(r, GAP_MS));
  }
  const more = (await uncheckedNumbers(job.org_id, job.campaign_id, 1)).length > 0;
  await setNumberCheck(job.campaign_id, {
    ...progress,
    state: 'done',
    message: more ? 'Some numbers are still unchecked (a check covers up to the daily limit). Run it again to continue.' : undefined,
  });
}
