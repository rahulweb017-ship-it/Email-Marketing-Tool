// Spam complaint reports (feedback loops). When someone presses "Report spam", Yahoo, Microsoft
// (JMRP), AOL, Comcast, Fastmail and others email the sender a report in the standard ARF format
// (RFC 5965): multipart/report; report-type=feedback-report, with a message/feedback-report part
// and the reported email (or its headers) attached. Gmail sends none; its complaint rate is only in
// Google Postmaster Tools, grouped by our Feedback-ID header. Pure, so it can be unit tested.

export interface ParsedComplaint {
  /** abuse (spam), fraud, virus, other, not-spam … ("abuse" when the report doesn't say). */
  feedbackType: string;
  /** The person who complained, when the provider shows it (Microsoft usually hides it). */
  recipient: string | null;
  traceId: string | null;
  messageId: string | null;
  campaignId: string | null;
  contactId: string | null;
  /** Who sent the report (e.g. "Yahoo! Mail AntiSpam Feedback"). */
  reporter: string | null;
}

function unfold(text: string): string {
  return text.replace(/\r?\n[ \t]+/g, ' ');
}

function decodeQp(text: string): string {
  return text.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function field(block: string, name: string): string | null {
  const m = block.match(new RegExp(`^${name}:[ \\t]*(.+)$`, 'im'));
  return m ? m[1].trim() : null;
}

const EMAIL = /[A-Z0-9._%+'-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/** True for an ARF spam-complaint report. */
export function looksLikeComplaint(raw: string): boolean {
  const end = raw.search(/\r?\n\r?\n/);
  const head = unfold(raw.slice(0, end > 0 ? end : 8000));
  if (/^Content-Type:\s*multipart\/report/im.test(head) && /report-type="?feedback-report/i.test(head)) return true;
  // Some forwarders re-wrap the report; the feedback part itself is the sure sign.
  return /^Content-Type:\s*message\/feedback-report/im.test(raw) && /^Feedback-Type:/im.test(raw);
}

/** Reads a complaint report; null when it isn't one. */
export function parseArf(raw: string): ParsedComplaint | null {
  if (!looksLikeComplaint(raw)) return null;
  const text = unfold(decodeQp(raw));
  const headEnd = text.search(/\r?\n\r?\n/);
  const head = headEnd > 0 ? text.slice(0, headEnd) : '';
  const body = headEnd > 0 ? text.slice(headEnd) : text;

  const feedbackType = (field(body, 'Feedback-Type') || 'abuse').toLowerCase().split(/[\s;]/)[0];

  // Original-Rcpt-To is the complainer. Some providers put "redacted" or a hash there.
  const rcpt = field(body, 'Original-Rcpt-To') || field(body, 'Removal-Recipient') || '';
  const recipient = rcpt.match(EMAIL)?.[0]?.toLowerCase() ?? null;

  // The reported email's own headers come after the feedback part.
  const fbStart = body.search(/^Feedback-Type:/im);
  const original = fbStart >= 0 ? body.slice(fbStart) : body;
  const traceId = original.match(new RegExp(`^X-Trace-Id:\\s*(${UUID})`, 'im'))?.[1]?.toLowerCase() ?? null;
  const messageId = original.match(/^Message-ID:\s*(<[^>\s]+>)/im)?.[1] ?? null;

  // The unsubscribe link in List-Unsubscribe or the body names the campaign and the contact.
  // Read before quoted-printable decoding: "contact_id=3D…" would otherwise be taken as an escape.
  const rawJoined = raw.replace(/=\r?\n/g, '');
  const unsub = rawJoined.match(new RegExp(`/unsubscribe/(${UUID})\\?contact_id=(?:3D)?(${UUID})`, 'i'));

  const from = field(head, 'From');
  return {
    feedbackType,
    recipient,
    traceId,
    messageId,
    campaignId: unsub?.[1]?.toLowerCase() ?? null,
    contactId: unsub?.[2]?.toLowerCase() ?? null,
    reporter: field(body, 'User-Agent') || (from ? from.slice(0, 200) : null),
  };
}

/** Only real "this is spam" reports count against a sender. */
export function isSpamComplaint(c: ParsedComplaint): boolean {
  return c.feedbackType === 'abuse' || c.feedbackType === 'fraud';
}
