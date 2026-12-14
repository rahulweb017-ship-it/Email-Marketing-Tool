import { Worker } from 'bullmq';
import { ImapFlow } from 'imapflow';
import { db } from '../config/database.js';
import { redis } from '../config/redis.js';
import { env } from '../config/env.js';
import { decrypt } from '../modules/sending/secret.js';
import { parseDsn, looksLikeBounce } from '../modules/sending/dsn.utils.js';
import { applyBounce, applyComplaint } from '../modules/sending/bounces.service.js';
import { parseArf, isSpamComplaint } from '../modules/sending/arf.utils.js';

/**
 * Bounce capture for accounts that send through our own mail server (Maddy) as a plain SMTP
 * provider. Bounce notices land in the sending mailbox (info@theirdomain); this reads them over
 * IMAP, without marking anything as read, and applies each one (bounces.service).
 * Progress per mailbox is kept in Redis as { uidValidity, lastUid }, so each notice is read once.
 */

const PER_RUN = 400;              // messages read per mailbox per run (a backlog is worked off over several runs)
const BACKLOG_DAYS = 45;          // on the first run, how far back to look
const MAX_BYTES = 256 * 1024;     // enough for the notice and the returned headers

/** orgIds empty = the platform's feedback-loop mailbox, where any account's emails may be reported. */
export interface Mailbox { username: string; password: string; orgIds: string[] }

/** Our own server's names: SMTP configs pointing here are mailboxes we can read. */
function isOurServer(host: string): boolean {
  const h = String(host || '').trim().toLowerCase();
  return !!h && [env.MAIL_HOSTNAME, env.MAIL_SERVER_IP, 'localhost', '127.0.0.1']
    .filter(Boolean).map((x) => x.toLowerCase()).includes(h);
}

export async function ourMailboxes(): Promise<Mailbox[]> {
  const rows = await db('sending_configs').where({ provider: 'smtp', is_active: true })
    .select('org_id', 'settings_encrypted');
  const byUser = new Map<string, Mailbox>();
  for (const row of rows) {
    if (!row.settings_encrypted || !row.org_id) continue;
    let s: Record<string, unknown>;
    try { s = JSON.parse(decrypt(row.settings_encrypted)); } catch { continue; }
    if (!isOurServer(String(s.host)) || !s.username || !s.password) continue;
    const username = String(s.username).toLowerCase();
    const box = byUser.get(username) || { username, password: String(s.password), orgIds: [] };
    if (!box.orgIds.includes(row.org_id)) box.orgIds.push(row.org_id);
    byUser.set(username, box);
  }
  return [...byUser.values()];
}

/** With dryRun nothing is changed: bounces are only parsed and counted by kind, and progress isn't saved. */
export async function processMailbox(box: Mailbox, opts: { dryRun?: boolean } = {}): Promise<Record<string, number>> {
  const tally: Record<string, number> = { read: 0, suppressed: 0, counted: 0, blocked: 0, ignored: 0, complaint: 0 };
  const client = new ImapFlow({
    host: env.MAIL_HOSTNAME || '127.0.0.1',
    port: 993,
    secure: true,
    auth: { user: box.username, pass: box.password },
    logger: false,
    // Reading our own server; with no hostname set we connect by IP and the certificate won't match.
    tls: env.MAIL_HOSTNAME ? undefined : { rejectUnauthorized: false },
  });
  client.on('error', (err) => console.error(`[bounces] ${box.username}: ${err.message}`));
  await client.connect();
  const stateKey = `bounces:imap:${box.username}`;
  try {
    const lock = await client.getMailboxLock('INBOX', { readOnly: true });
    try {
      const mailbox = client.mailbox;
      if (!mailbox) return tally;
      const validity = String(mailbox.uidValidity);
      const saved = JSON.parse((await redis.get(stateKey)) || 'null') as { uidValidity: string; lastUid: number } | null;
      const lastUid = saved && saved.uidValidity === validity ? saved.lastUid : 0;

      const found = lastUid > 0
        ? await client.search({ uid: `${lastUid + 1}:*` }, { uid: true })
        : await client.search({ since: new Date(Date.now() - BACKLOG_DAYS * 86_400_000) }, { uid: true });
      // "N:*" always returns the newest message even when it's older than N.
      const uids = (found || []).filter((u) => u > lastUid).sort((a, b) => a - b).slice(0, PER_RUN);
      if (uids.length === 0) {
        if (!opts.dryRun && (!saved || saved.uidValidity !== validity)) {
          await redis.set(stateKey, JSON.stringify({ uidValidity: validity, lastUid: Math.max(0, mailbox.uidNext - 1) }));
        }
        return tally;
      }

      let maxUid = lastUid;
      for await (const msg of client.fetch(uids, { uid: true, source: { maxLength: MAX_BYTES } }, { uid: true })) {
        maxUid = Math.max(maxUid, msg.uid);
        tally.read++;
        const raw = msg.source?.toString('utf8') || '';
        // Spam complaint reports (ARF) first: they also come back with the original email attached.
        const arf = parseArf(raw);
        if (arf) {
          if (!isSpamComplaint(arf)) continue;
          if (opts.dryRun) { tally.kind_complaint = (tally.kind_complaint || 0) + 1; continue; }
          if (box.orgIds.length === 0) {
            tally[await applyComplaint(null, arf)]++;
          } else {
            for (const orgId of box.orgIds) tally[await applyComplaint(orgId, arf)]++;
          }
          continue;
        }
        if (box.orgIds.length === 0 || !looksLikeBounce(raw)) continue;
        for (const b of parseDsn(raw)) {
          if (b.recipient === box.username) continue;
          if (opts.dryRun) {
            tally[`kind_${b.kind}`] = (tally[`kind_${b.kind}`] || 0) + 1;
            continue;
          }
          for (const orgId of box.orgIds) {
            const outcome = await applyBounce(orgId, b);
            tally[outcome]++;
          }
        }
      }
      if (!opts.dryRun) await redis.set(stateKey, JSON.stringify({ uidValidity: validity, lastUid: maxUid }));
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => undefined);
  }
  return tally;
}

export async function processAllMailboxes() {
  if (!env.MAIL_HOSTNAME && !env.MAIL_SERVER_IP) return;
  for (const box of await ourMailboxes()) {
    try {
      const t = await processMailbox(box);
      if (t.read > 0) {
        console.log(`[bounces] ${box.username}: read ${t.read}, suppressed ${t.suppressed}, counted ${t.counted}, blocked ${t.blocked}, complaints ${t.complaint}, ignored ${t.ignored}`);
      }
    } catch (err) {
      console.error(`[bounces] ${box.username} failed:`, (err as Error).message);
    }
  }
}

/** The platform's feedback-loop mailbox (FBL_IMAP_USER), if one is set up. */
export async function processFeedbackMailbox() {
  if (!env.FBL_IMAP_USER || !env.FBL_IMAP_PASSWORD) return;
  const box: Mailbox = { username: env.FBL_IMAP_USER.toLowerCase(), password: env.FBL_IMAP_PASSWORD, orgIds: [] };
  const t = await processMailbox(box);
  if (t.read > 0) console.log(`[fbl] ${box.username}: read ${t.read}, complaints ${t.complaint}, not matched ${t.ignored}`);
}

export function createBouncesWorker() {
  return new Worker('bounces', async () => {
    await processAllMailboxes();
  }, { connection: redis, concurrency: 1 });
}
