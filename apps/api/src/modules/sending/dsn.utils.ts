// Reads bounce notices (DSNs) that land in a sender's mailbox: who failed, why, and which of
// our emails it was about. Pure, so it can be unit tested with real bounce samples.

/**
 * - hard: the address doesn't exist; stop emailing it.
 * - block: the receiving server refused *us* (reputation, spam filter, policy), not the address.
 * - soft: temporary (mailbox full, try later).
 * - other: some other permanent failure; counts towards suppression after a few.
 */
export type BounceKind = 'hard' | 'block' | 'soft' | 'other';

export interface ParsedBounce {
  recipient: string;
  status: string | null;
  kind: BounceKind;
  diagnostic: string;
  traceId: string | null;
  messageId: string | null;
  /** From the returned copy's unsubscribe link, for emails sent before X-Trace-Id existed. */
  campaignId: string | null;
  contactId: string | null;
}

const HARD_TEXT = /user unknown|unknown user|no such (user|mailbox|recipient)|recipient not found|recipient address rejected|does not exist|doesn'?t exist|mailbox (unavailable|not found|does not exist)|invalid (recipient|mailbox|address)|address rejected|unknown (address|recipient)|undeliverable address|account (has been )?disabled|account is disabled|no mailbox here|not a valid mailbox|resolver\.adr\.recipnotfound|host or domain name not found|domain (not found|does not exist)/i;
const BLOCK_TEXT = /reputation|spam|blocked|blacklist|block ?list|denylist|policy|rejected due to|not accepted|unauthenticated|dmarc|spf|dkim|suspicious|abuse|tss04|rate limit|too many|access denied/i;
const SOFT_TEXT = /mailbox (is )?full|over quota|quota exceeded|insufficient (system )?storage|try again later|temporar/i;

/** Classifies one failure from its enhanced status code (5.1.1) and the server's message. */
export function classifyBounce(status: string | null, text: string): BounceKind {
  const s = status || '';
  if (s.startsWith('4')) return 'soft';
  if (/^5\.2\.2/.test(s) || (SOFT_TEXT.test(text) && !s.startsWith('5.1'))) return 'soft';
  if (/^5\.1\.\d/.test(s) || /^5\.2\.1/.test(s) || HARD_TEXT.test(text)) return 'hard';
  if (/^5\.7\.\d/.test(s) || BLOCK_TEXT.test(text)) return 'block';
  if (s.startsWith('5')) return 'other';
  // No usable status: an SMTP code in the text decides.
  if (/\b4\d\d\b/.test(text) && !/\b5\d\d\b/.test(text)) return 'soft';
  return 'other';
}

/** Undoes quoted-printable soft line breaks and =XX escapes, enough to read bounce text. */
function decodeQp(text: string): string {
  return text.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

/** Joins folded header lines (a line starting with whitespace continues the one before). */
function unfold(text: string): string {
  return text.replace(/\r?\n[ \t]+/g, ' ');
}

function field(block: string, name: string): string | null {
  const m = block.match(new RegExp(`^${name}:[ \\t]*(.+)$`, 'im'));
  return m ? m[1].trim() : null;
}

const EMAIL = /[A-Z0-9._%+'-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

/** True for messages that are bounce notices (not a normal reply someone sent). */
export function looksLikeBounce(raw: string): boolean {
  const end = raw.search(/\r?\n\r?\n/);
  const head = unfold(raw.slice(0, end > 0 ? end : 8000));
  if (/^Content-Type:\s*multipart\/report/im.test(head) && /report-type="?delivery-status/i.test(head)) return true;
  const from = field(head, 'From') || '';
  const subject = field(head, 'Subject') || '';
  if (/mailer-daemon|postmaster|mail delivery (system|subsystem)/i.test(from)
    && /undeliver|delivery (status|failure|has failed)|returned mail|failure notice|not delivered|delivery problem/i.test(subject)) return true;
  return /^Return-Path:\s*<>/im.test(head) && /undeliver|delivery status notification|failure notice/i.test(subject);
}

/**
 * Reads a raw bounce email. Returns one entry per failed recipient (a DSN can report several),
 * or [] when it isn't a bounce or nothing could be read.
 */
export function parseDsn(raw: string): ParsedBounce[] {
  if (!looksLikeBounce(raw)) return [];
  const text = decodeQp(raw);
  const unfolded = unfold(text);

  // Our own header in the returned copy of the email ties the bounce to the exact send.
  const traceId = unfolded.match(/^X-Trace-Id:\s*([0-9a-f-]{36})/im)?.[1]?.toLowerCase() ?? null;
  const headerEnd = text.search(/\r?\n\r?\n/);
  const head = headerEnd > 0 ? unfold(text.slice(0, headerEnd)) : '';
  const body = headerEnd > 0 ? unfold(text.slice(headerEnd)) : unfolded;
  // The returned email's Message-ID: In-Reply-To on the bounce, else the copy in the body
  // (the bounce's own Message-ID is in its headers, so those are skipped).
  const messageId = head.match(/^In-Reply-To:\s*(<[^>\s]+>)/im)?.[1]
    ?? body.match(/^Message-ID:\s*(<[^>\s]+>)/im)?.[1] ?? null;
  const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  // Read before quoted-printable decoding: "contact_id=32e9…" would otherwise be taken as an escape.
  const rawJoined = raw.replace(/=\r?\n/g, '');
  const unsub = rawJoined.match(new RegExp(`/unsubscribe/(${UUID})\\?contact_id=(?:3D)?(${UUID})`, 'i'));
  const campaignId = unsub?.[1]?.toLowerCase() ?? null;
  const contactId = unsub?.[2]?.toLowerCase() ?? null;

  // The readable explanation: everything before the status report / returned copy, without the
  // MIME lines. (The returned copy's own headers mention spf/dkim etc. and would confuse the reason.)
  const cut = body.search(/^(Content-Type:\s*(message\/(delivery-status|rfc822|global)|text\/rfc822-headers)|Original message headers|Reporting-MTA:)/im);
  const human = (cut > 0 ? body.slice(0, cut) : body.slice(0, 3000))
    .split(/\r?\n/).filter((l) => !/^(--\S|Content-[\w-]+:|MIME-Version:)/i.test(l)).join('\n')
    .replace(/<[^>@]*>/g, ' ').slice(0, 3000);

  const results: ParsedBounce[] = [];
  // Machine-readable part: blocks of "Final-Recipient / Action / Status / Diagnostic-Code".
  const blocks = body.split(/\r?\n\s*\r?\n/).filter((b) => /^(Final|Original)-Recipient:/im.test(b));
  for (const b of blocks) {
    const action = (field(b, 'Action') || '').toLowerCase();
    if (action && !action.startsWith('failed') && !action.startsWith('delayed')) continue;
    const rcptField = field(b, 'Final-Recipient') || field(b, 'Original-Recipient') || '';
    const recipient = rcptField.match(EMAIL)?.[0]?.toLowerCase();
    if (!recipient) continue;
    const status = field(b, 'Status')?.match(/\d\.\d{1,3}\.\d{1,3}/)?.[0] ?? null;
    const diagnostic = (field(b, 'Diagnostic-Code') || '').replace(/^smtp;\s*/i, '').slice(0, 500);
    // Some servers only put the real reason in the human-readable part.
    let kind = classifyBounce(status, diagnostic || human);
    if (action.startsWith('delayed')) kind = 'soft';
    // "5.0.0" from a gateway hides the real reason; the readable part often has it.
    if (kind === 'other') {
      const better = classifyBounce(null, human);
      if (better === 'hard' || better === 'block') kind = better;
    }
    if (!results.some((r) => r.recipient === recipient)) {
      results.push({ recipient, status, kind, diagnostic: diagnostic || summarize(human), traceId, messageId, campaignId, contactId });
    }
  }

  // No delivery-status part: take the address from the readable text.
  if (results.length === 0) {
    const m = human.match(/(?:to|recipient|address(?:es)?)[^\n@]{0,40}?<?([A-Z0-9._%+'-]+@[A-Z0-9.-]+\.[A-Z]{2,})>?/i)
      ?? human.match(EMAIL);
    const recipient = (m?.[1] ?? m?.[0])?.toLowerCase();
    if (recipient) {
      const status = human.match(/\b([45]\.\d{1,3}\.\d{1,3})\b/)?.[1] ?? null;
      results.push({ recipient, status, kind: classifyBounce(status, human), diagnostic: summarize(human), traceId, messageId, campaignId, contactId });
    }
  }
  return results;
}

function summarize(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, 300);
}
