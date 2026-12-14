// Sender health: is an account's email hurting our shared sending reputation? Pure, unit tested.
//
// Gmail and Yahoo start filtering a sender at about 0.3% spam complaints, and most providers treat
// more than a few percent of bounces as a sign of a bought or old list. One bad account on a shared
// IP hurts every account on it, so we warn early and pause sending before the limits are reached.

export interface SendCounts {
  sent: number;
  /** Address doesn't exist, or another permanent failure (not "blocked"). */
  bounced: number;
  complaints: number;
  /** The receiving server refused us (reputation / spam filter). */
  blocked: number;
}

export type HealthLevel = 'ok' | 'warning' | 'critical';
export type HealthKind = 'bounce_rate' | 'complaint_rate' | 'block_rate';

export interface HealthIssue {
  kind: HealthKind;
  level: Exclude<HealthLevel, 'ok'>;
  rate: number;
  count: number;
  message: string;
}

export interface Threshold { warning: number; critical: number; minSent: number; minCount: number }

export const THRESHOLDS: Record<HealthKind, Threshold> = {
  // minSent: below this many emails a rate means little. minCount: a single complaint out of
  // 300 emails is 0.33% but says nothing yet.
  bounce_rate: { warning: 0.02, critical: 0.05, minSent: 100, minCount: 5 },
  complaint_rate: { warning: 0.001, critical: 0.003, minSent: 300, minCount: 3 },
  block_rate: { warning: 0.05, critical: 0.15, minSent: 100, minCount: 10 },
};

const LABEL: Record<HealthKind, string> = {
  bounce_rate: 'bounced (address not valid)',
  complaint_rate: 'marked as spam',
  block_rate: 'refused by the receiving server (spam filter / reputation)',
};

export function pct(rate: number): string {
  const p = rate * 100;
  return `${p < 1 ? p.toFixed(2) : p.toFixed(1)}%`;
}

function judge(kind: HealthKind, count: number, sent: number): HealthIssue | null {
  const t = THRESHOLDS[kind];
  if (sent < t.minSent || count < t.minCount) return null;
  const rate = count / sent;
  const level = rate >= t.critical ? 'critical' : rate >= t.warning ? 'warning' : null;
  if (!level) return null;
  return {
    kind, level, rate, count,
    message: `${pct(rate)} of emails ${LABEL[kind]}: ${count.toLocaleString('en-IN')} of ${sent.toLocaleString('en-IN')} sent`,
  };
}

/** Every problem the numbers show; empty when the account looks healthy. */
export function assessHealth(c: SendCounts): HealthIssue[] {
  return [
    judge('bounce_rate', c.bounced, c.sent),
    judge('complaint_rate', c.complaints, c.sent),
    judge('block_rate', c.blocked, c.sent),
  ].filter((x): x is HealthIssue => x !== null);
}

/**
 * Health over two windows (last 24 hours and last 7 days): a sudden bad campaign shows in the day,
 * a slowly bad list in the week. The worse result for each kind wins.
 */
export function assessWindows(day: SendCounts, week: SendCounts): HealthIssue[] {
  const byKind = new Map<HealthKind, HealthIssue>();
  for (const issue of [...assessHealth(week), ...assessHealth(day)]) {
    const prev = byKind.get(issue.kind);
    if (!prev || (issue.level === 'critical' && prev.level !== 'critical')) byKind.set(issue.kind, issue);
  }
  return [...byKind.values()];
}

export function worstLevel(issues: HealthIssue[]): HealthLevel {
  if (issues.some((i) => i.level === 'critical')) return 'critical';
  return issues.length ? 'warning' : 'ok';
}

// ---------------------------------------------------------------------------------------------
// New accounts
// ---------------------------------------------------------------------------------------------

/** A new account's campaign to more people than this waits for a super admin to trust the account. */
export const NEW_ACCOUNT_REVIEW_OVER = 2000;
/** A new account leaves review by itself after this many days with this many healthy emails sent. */
export const AUTO_TRUST_AFTER_DAYS = 14;
export const AUTO_TRUST_MIN_SENT = 1000;

export function mayAutoTrust(orgCreatedAt: Date, now: Date, week: SendCounts, issues: HealthIssue[]): boolean {
  const ageDays = (now.getTime() - orgCreatedAt.getTime()) / 86_400_000;
  return ageDays >= AUTO_TRUST_AFTER_DAYS && week.sent >= AUTO_TRUST_MIN_SENT && issues.length === 0;
}

// ---------------------------------------------------------------------------------------------
// List quality: role and throwaway addresses are the usual signs of a bought or scraped list.
// ---------------------------------------------------------------------------------------------

const ROLE_LOCAL_PARTS = new Set([
  'info', 'admin', 'administrator', 'sales', 'support', 'contact', 'contactus', 'office', 'hello',
  'enquiry', 'enquiries', 'inquiry', 'help', 'hr', 'jobs', 'careers', 'marketing', 'billing',
  'accounts', 'webmaster', 'postmaster', 'hostmaster', 'abuse', 'noreply', 'no-reply', 'donotreply',
  'mail', 'team', 'service', 'customercare', 'care', 'feedback', 'media', 'press', 'security',
]);

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com', '10minutemail.com',
  'tempmail.com', 'temp-mail.org', 'throwawaymail.com', 'yopmail.com', 'getnada.com', 'trashmail.com',
  'dispostable.com', 'maildrop.cc', 'fakeinbox.com', 'mintemail.com', 'mohmal.com', 'emailondeck.com',
  'tempail.com', 'spamgourmet.com', 'mailnesia.com', 'mytemp.email', 'tempmailo.com', 'moakt.com',
]);

const VALID = /^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;

export interface AudienceQuality {
  total: number;
  role: number;
  disposable: number;
  invalid: number;
}

export function isRoleAddress(email: string): boolean {
  const local = email.split('@')[0]?.toLowerCase().replace(/[._-]?\d+$/, '') ?? '';
  return ROLE_LOCAL_PARTS.has(local);
}

export function isDisposableAddress(email: string): boolean {
  return DISPOSABLE_DOMAINS.has(email.split('@')[1]?.toLowerCase() ?? '');
}

export function measureAudience(emails: string[]): AudienceQuality {
  const q: AudienceQuality = { total: emails.length, role: 0, disposable: 0, invalid: 0 };
  for (const raw of emails) {
    const e = String(raw || '').trim().toLowerCase();
    if (!VALID.test(e)) { q.invalid++; continue; }
    if (isRoleAddress(e)) q.role++;
    if (isDisposableAddress(e)) q.disposable++;
  }
  return q;
}

export const LIST_LIMITS = { role: 0.3, disposable: 0.02, invalid: 0.02, minTotal: 50 };

/** Reasons a list looks bought or scraped; empty when it looks fine. */
export function audienceProblems(q: AudienceQuality): string[] {
  if (q.total < LIST_LIMITS.minTotal) return [];
  const out: string[] = [];
  const share = (n: number) => n / q.total;
  if (share(q.role) > LIST_LIMITS.role) out.push(`${pct(share(q.role))} are shared company addresses (info@, sales@ …)`);
  if (share(q.disposable) > LIST_LIMITS.disposable) out.push(`${pct(share(q.disposable))} are throwaway addresses`);
  if (share(q.invalid) > LIST_LIMITS.invalid) out.push(`${pct(share(q.invalid))} are not valid email addresses`);
  return out;
}
