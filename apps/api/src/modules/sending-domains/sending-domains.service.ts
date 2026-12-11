import crypto from 'node:crypto';
import { promises as dns } from 'node:dns';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { encrypt } from '../sending/secret.js';
import { createSendingConfig } from '../sending/sending-config.service.js';
import { createNotification } from '../notifications/notification.service.js';
import {
  normalizeDomain, ourSpfMechanism, joinTxt, checkSpf, checkDkim, checkDmarc, recordsFor,
  isVerified, pemToDkimKey, type RecordCheck,
} from './sending-domains.utils.js';

export const MAX_DOMAINS_PER_ORG = 10;

type TxtLookup = (name: string) => Promise<string[][]>;

// Ask public resolvers, not the host's cache: right after a customer adds a record, a cached
// "doesn't exist" answer would make Verify fail for no reason.
const resolver = new dns.Resolver({ timeout: 5000, tries: 2 });
resolver.setServers(['1.1.1.1', '8.8.8.8']);
let txtLookup: TxtLookup = (name) => resolver.resolveTxt(name);

/** Tests swap in fake DNS. */
export function setTxtLookup(fn: TxtLookup | null) {
  txtLookup = fn ?? ((name) => resolver.resolveTxt(name));
}

async function lookupTxt(name: string): Promise<string[]> {
  try {
    return joinTxt(await txtLookup(name));
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOTFOUND' || code === 'ENODATA' || code === 'NXDOMAIN') return [];
    throw new AppError(502, "We couldn't reach DNS just now. Please try again in a minute.");
  }
}

function spfMechanism(): string {
  try {
    return ourSpfMechanism({ ip: env.MAIL_SERVER_IP, include: env.MAIL_SPF_INCLUDE });
  } catch {
    throw new AppError(503, 'Sending through Rabbit Growth is not set up on this server yet. Please contact support.');
  }
}

interface DomainRow {
  id: string;
  org_id: string;
  domain: string;
  dkim_selector: string;
  dkim_public_key: string;
  status: 'pending' | 'verified' | 'failed';
  checks: { spf?: RecordCheck; dkim?: RecordCheck; dmarc?: RecordCheck; root_txt?: string[]; dmarc_txt?: string[]; note?: string };
  last_checked_at: Date | null;
  verified_at: Date | null;
  created_at: Date;
}

/** What the browser gets: never the private key. */
function shape(row: DomainRow) {
  const checks = row.checks || {};
  return {
    id: row.id,
    domain: row.domain,
    status: row.status,
    dkim_selector: row.dkim_selector,
    checks: { spf: checks.spf ?? null, dkim: checks.dkim ?? null, dmarc: checks.dmarc ?? null },
    note: checks.note ?? null,
    last_checked_at: row.last_checked_at,
    verified_at: row.verified_at,
    created_at: row.created_at,
    records: recordsFor({
      domain: row.domain,
      selector: row.dkim_selector,
      publicKeyBase64: row.dkim_public_key,
      existingRootTxt: checks.root_txt ?? [],
      existingDmarcTxt: checks.dmarc_txt ?? [],
      mechanism: spfMechanism(),
    }),
  };
}

export function serverInfo() {
  return {
    hostname: env.MAIL_HOSTNAME || null,
    ip: env.MAIL_SERVER_IP || null,
    ready: Boolean(env.MAIL_SERVER_IP || env.MAIL_SPF_INCLUDE),
  };
}

export async function listDomains(orgId: string) {
  const rows: DomainRow[] = await db('sending_domains').where({ org_id: orgId }).orderBy('created_at', 'asc');
  return rows.map(shape);
}

async function getRow(orgId: string, id: string): Promise<DomainRow> {
  const row = await db('sending_domains').where({ id, org_id: orgId }).first();
  if (!row) throw new AppError(404, 'Domain not found');
  return row;
}

async function verifiedElsewhere(orgId: string, domain: string) {
  return db('sending_domains').where({ domain, status: 'verified' }).whereNot('org_id', orgId).first();
}

export async function addDomain(orgId: string, input: string) {
  spfMechanism(); // fail early if the server isn't configured
  const n = normalizeDomain(input);
  if (!n.ok) throw new AppError(400, n.error);
  const domain = n.domain;

  const existing = await db('sending_domains').where({ org_id: orgId, domain }).first();
  if (existing) throw new AppError(409, `${domain} is already added. Find it in the list below.`);
  const [{ count }] = await db('sending_domains').where({ org_id: orgId }).count('* as count');
  if (Number(count) >= MAX_DOMAINS_PER_ORG) throw new AppError(400, `You can add up to ${MAX_DOMAINS_PER_ORG} domains. Remove one you don't use first.`);
  if (await verifiedElsewhere(orgId, domain)) {
    throw new AppError(409, `${domain} is already set up in another Rabbit Growth account. If it's yours, contact support.`);
  }

  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  // A selector of our own (rg + 6 random characters) never clashes with keys the domain already has
  const selector = 'rg' + crypto.randomBytes(6).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').padEnd(6, '0').slice(0, 6);

  const id = uuidv4();
  await db('sending_domains').insert({
    id,
    org_id: orgId,
    domain,
    dkim_selector: selector,
    dkim_public_key: pemToDkimKey(publicKey),
    dkim_private_key_encrypted: encrypt(privateKey),
    status: 'pending',
    checks: JSON.stringify({}),
  });
  // Read their current SPF / DMARC so the records we show build on what they already have
  return shape(await runCheck(await getRow(orgId, id)));
}

/** Looks the domain up in DNS, saves the result and returns the updated row. */
async function runCheck(row: DomainRow): Promise<DomainRow> {
  const mechanism = spfMechanism();
  const [rootTxt, dkimTxt, dmarcTxt] = await Promise.all([
    lookupTxt(row.domain),
    lookupTxt(`${row.dkim_selector}._domainkey.${row.domain}`),
    lookupTxt(`_dmarc.${row.domain}`),
  ]);
  const spf = checkSpf(rootTxt, mechanism);
  const dkim = checkDkim(dkimTxt, row.dkim_public_key);
  const dmarc = checkDmarc(dmarcTxt);

  let note: string | undefined;
  let passes = isVerified({ spf, dkim });
  if (passes && row.status !== 'verified' && await verifiedElsewhere(row.org_id, row.domain)) {
    passes = false;
    note = `${row.domain} is already set up in another Rabbit Growth account. If it's yours, contact support.`;
  }
  const status: DomainRow['status'] = passes ? 'verified' : row.status === 'verified' || row.status === 'failed' ? 'failed' : 'pending';

  const now = new Date();
  await db('sending_domains').where({ id: row.id }).update({
    status,
    checks: JSON.stringify({ spf, dkim, dmarc, root_txt: rootTxt, dmarc_txt: dmarcTxt, note }),
    last_checked_at: now,
    verified_at: passes ? (row.verified_at ?? now) : row.verified_at,
    updated_at: now,
  });
  if (passes && row.status !== 'verified') await ensureRabbitConfig(row.org_id);
  return { ...row, status, checks: { spf, dkim, dmarc, root_txt: rootTxt, dmarc_txt: dmarcTxt, note }, last_checked_at: now, verified_at: passes ? (row.verified_at ?? now) : row.verified_at };
}

export async function verifyDomain(orgId: string, id: string) {
  return shape(await runCheck(await getRow(orgId, id)));
}

export async function deleteDomain(orgId: string, id: string) {
  const deleted = await db('sending_domains').where({ id, org_id: orgId }).del();
  if (!deleted) throw new AppError(404, 'Domain not found');
}

/**
 * The first verified domain gives the org a "Rabbit Growth Mail" sending config, made the
 * default when the org has no other default, so they can send straight away.
 */
async function ensureRabbitConfig(orgId: string) {
  const existing = await db('sending_configs').where({ org_id: orgId, provider: 'rabbit' }).first();
  if (existing) return;
  const hasDefault = await db('sending_configs').where({ org_id: orgId, is_default: true, is_active: true }).first();
  await createSendingConfig(orgId, { name: 'Rabbit Growth Mail', provider: 'rabbit', settings: {}, is_default: !hasDefault });
}

/** Daily: re-check verified domains, so a removed record is noticed before mail starts failing. */
export async function recheckDomains(now = new Date()) {
  const due: DomainRow[] = await db('sending_domains')
    .whereIn('status', ['verified', 'failed'])
    .where((q) => q.whereNull('last_checked_at').orWhere('last_checked_at', '<', new Date(now.getTime() - 20 * 3600_000)))
    .limit(500);
  let failed = 0;
  for (const row of due) {
    try {
      const after = await runCheck(row);
      if (row.status === 'verified' && after.status === 'failed') {
        failed++;
        await createNotification(row.org_id, {
          title: `Email from ${row.domain} has stopped`,
          body: 'Its DNS records were changed or removed, so we paused sending from this domain. Open Email setup to see what to fix.',
          type: 'warning',
          link: '/settings?tab=email-setup',
        }).catch(() => undefined);
      }
    } catch (err) {
      console.error('[sending-domains] recheck failed for', row.domain, (err as Error).message);
    }
  }
  return { checked: due.length, failed };
}
