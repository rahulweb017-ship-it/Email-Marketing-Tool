import { v4 as uuidv4 } from 'uuid';
import { db } from '../../config/database.js';
import type { ParsedBounce } from './dsn.utils.js';

/** After this many unclear permanent failures, an address is treated as dead. */
export const OTHER_BOUNCES_BEFORE_SUPPRESS = 3;

export interface BouncedTrace {
  id: string;
  campaign_id: string | null;
  contact_id: string | null;
  email: string | null;
  trace_status: string;
  org_id: string;
}

/** Marks one sent email as bounced and counts it on its campaign (once). */
export async function markTraceBounced(trace: BouncedTrace, failureType: string, reason: string | null) {
  await db('mailing_traces').where('id', trace.id).update({
    trace_status: 'bounced',
    bounced_at: new Date(),
    failure_type: failureType,
    failure_reason: reason ? String(reason).slice(0, 500) : null,
  });
  if (trace.campaign_id && trace.trace_status !== 'bounced') {
    await db('campaigns').where('id', trace.campaign_id).update({
      stat_bounced: db.raw('stat_bounced + 1'), updated_at: new Date(),
    });
  }
}

/** Stops all future email to an address in this account (it goes on the block list). */
export async function suppressAddress(orgId: string, email: string, reason: string) {
  const normalized = email.trim().toLowerCase();
  await db('email_blacklist').insert({
    id: uuidv4(),
    org_id: orgId,
    email: normalized,
    email_normalized: normalized,
    is_active: true,
    reason: reason.slice(0, 500),
    added_by: 'bounce',
  }).onConflict(['org_id', 'email_normalized']).ignore();
  await db('contacts').where({ org_id: orgId, email_normalized: normalized })
    .update({ is_blacklisted: true, updated_at: new Date() });
}

const TRACE_COLUMNS = ['t.id', 't.campaign_id', 't.contact_id', 't.email', 't.trace_status', 'c.org_id'];

/** The email a bounce is about, searched from the most to the least exact clue. */
async function findTrace(orgId: string, b: ParsedBounce, contactId: string | null): Promise<BouncedTrace | null> {
  const base = () => db('mailing_traces as t').join('campaigns as c', 'c.id', 't.campaign_id')
    .where('c.org_id', orgId).select(TRACE_COLUMNS);
  if (b.traceId) {
    const row = await base().where('t.id', b.traceId).first();
    if (row) return row;
  }
  if (b.messageId) {
    const row = await base().where('t.message_id', b.messageId).first();
    if (row) return row;
  }
  if (b.campaignId && b.contactId) {
    const row = await base().where({ 't.campaign_id': b.campaignId, 't.contact_id': b.contactId }).first();
    if (row) return row;
  }
  // Last resort: the latest email this account sent that contact in the past two weeks.
  if (!contactId) return null;
  return (await base().where('t.contact_id', contactId)
    .where('t.sent_at', '>', new Date(Date.now() - 14 * 86_400_000))
    .orderBy('t.sent_at', 'desc').first()) || null;
}

export type BounceOutcome = 'suppressed' | 'counted' | 'blocked' | 'ignored';

/**
 * Applies one bounce to an account:
 * - hard (address doesn't exist): mark the email bounced and never email the address again
 * - block (the receiver refused *us*): mark the email bounced; the address itself is fine
 * - other: mark bounced and count; the address is dropped after a few of these
 * - soft (mailbox full, try later): nothing to do
 */
export async function applyBounce(orgId: string, b: ParsedBounce): Promise<BounceOutcome> {
  if (b.kind === 'soft') return 'ignored';
  // A contact of this account with that address; bounces for addresses we never mailed are ignored.
  const contact = await db('contacts').where({ org_id: orgId, email_normalized: b.recipient })
    .select('id', 'message_bounce').first();
  const trace = await findTrace(orgId, b, contact?.id ?? null);
  if (!trace && !contact) return 'ignored';
  const reason = `${b.status ? b.status + ' ' : ''}${b.diagnostic}`.trim();

  if (b.kind === 'block') {
    if (trace) await markTraceBounced(trace, 'blocked', reason);
    return 'blocked';
  }

  const alreadyCounted = trace?.trace_status === 'bounced';
  if (trace) await markTraceBounced(trace, b.kind === 'hard' ? 'email_invalid' : 'smtp_error', reason);
  if (!contact) return 'counted';
  if (alreadyCounted && b.kind !== 'hard') return 'counted';

  const bounces = Number(contact.message_bounce || 0) + 1;
  await db('contacts').where('id', contact.id).update({ message_bounce: bounces });
  if (b.kind === 'hard' || bounces >= OTHER_BOUNCES_BEFORE_SUPPRESS) {
    await suppressAddress(orgId, b.recipient, `Bounced: ${reason}`);
    return 'suppressed';
  }
  return 'counted';
}

// ---------------------------------------------------------------------------------------------
// Spam complaints (SendGrid / SES webhooks, and ARF feedback-loop reports read over IMAP)
// ---------------------------------------------------------------------------------------------

/**
 * Someone marked this email as spam: the trace is marked, the campaign counts it (once), and the
 * address goes on the account's block list so it's never emailed again.
 */
export async function markTraceComplaint(trace: BouncedTrace, reason: string) {
  const first = await db('mailing_traces').where('id', trace.id)
    .whereRaw(`COALESCE(failure_type, '') <> 'complaint'`)
    .update({ trace_status: 'error', failure_type: 'complaint', failure_reason: reason.slice(0, 500) });
  if (first && trace.campaign_id) {
    await db('campaigns').where('id', trace.campaign_id).update({
      stat_complaints: db.raw('stat_complaints + 1'), updated_at: new Date(),
    });
  }
  if (trace.email) {
    const normalized = trace.email.trim().toLowerCase();
    await db('email_blacklist').insert({
      id: uuidv4(),
      org_id: trace.org_id,
      email: normalized,
      email_normalized: normalized,
      is_active: true,
      reason: reason.slice(0, 500),
      added_by: 'complaint',
    }).onConflict(['org_id', 'email_normalized']).ignore();
    await db('contacts').where({ org_id: trace.org_id, email_normalized: normalized })
      .update({ is_blacklisted: true, updated_at: new Date() });
  }
}

export interface ComplaintClues {
  traceId: string | null;
  messageId: string | null;
  campaignId: string | null;
  contactId: string | null;
  recipient: string | null;
}

/**
 * The email a complaint is about. orgId is known for reports read from an account's own mailbox,
 * and null for the platform's feedback-loop mailbox (any account's email may be reported there).
 */
export async function findComplainedTrace(orgId: string | null, c: ComplaintClues): Promise<BouncedTrace | null> {
  const base = () => {
    const q = db('mailing_traces as t').join('campaigns as c', 'c.id', 't.campaign_id').select(TRACE_COLUMNS);
    if (orgId) q.where('c.org_id', orgId);
    return q;
  };
  if (c.traceId) {
    const row = await base().where('t.id', c.traceId).first();
    if (row) return row;
  }
  if (c.messageId) {
    const row = await base().where('t.message_id', c.messageId).first();
    if (row) return row;
  }
  if (c.campaignId && c.contactId) {
    const row = await base().where({ 't.campaign_id': c.campaignId, 't.contact_id': c.contactId }).first();
    if (row) return row;
  }
  if (orgId && c.recipient) {
    return (await base().where('t.email', c.recipient)
      .where('t.sent_at', '>', new Date(Date.now() - 30 * 86_400_000))
      .orderBy('t.sent_at', 'desc').first()) || null;
  }
  return null;
}

export async function applyComplaint(orgId: string | null, c: ComplaintClues & { reporter: string | null }): Promise<'complaint' | 'ignored'> {
  const trace = await findComplainedTrace(orgId, c);
  if (!trace) return 'ignored';
  await markTraceComplaint(trace, `Marked as spam${c.reporter ? ` (${c.reporter})` : ''}`);
  return 'complaint';
}
