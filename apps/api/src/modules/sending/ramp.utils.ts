// Warm-up ("ramp") for a sender with no reputation or a damaged one: Gmail, Yahoo and Outlook each
// get a small daily number of emails that grows day by day. Pure, unit tested.

export type MailboxProvider = 'gmail' | 'yahoo' | 'outlook' | 'other';

/** Emails per mailbox provider per day, by ramp day (day 1 = first day). After the last step: no limit. */
export const RAMP_STEPS = [50, 100, 200, 400, 800, 1500, 3000] as const;

const PROVIDER_DOMAINS: Record<Exclude<MailboxProvider, 'other'>, RegExp> = {
  gmail: /^(gmail\.com|googlemail\.com)$/,
  yahoo: /^(yahoo\.[a-z.]+|ymail\.com|rocketmail\.com|aol\.com)$/,
  outlook: /^(outlook\.[a-z.]+|hotmail\.[a-z.]+|live\.[a-z.]+|msn\.com)$/,
};

/** Which big mailbox provider an address belongs to (by its domain; company domains are 'other'). */
export function providerOf(email: string): MailboxProvider {
  const domain = String(email).split('@').pop()?.trim().toLowerCase() || '';
  for (const [name, re] of Object.entries(PROVIDER_DOMAINS)) {
    if (re.test(domain)) return name as MailboxProvider;
  }
  return 'other';
}

/** A calendar day in India (where these customers are), as YYYY-MM-DD. */
export function istDay(date: Date): string {
  return new Date(date.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
}

/** Which day of the ramp `now` is: 1 on the start day. */
export function rampDay(startedAt: Date | string, now: Date): number {
  const start = Date.parse(istDay(new Date(startedAt)));
  const today = Date.parse(istDay(now));
  return Math.max(1, Math.floor((today - start) / 86_400_000) + 1);
}

/**
 * Today's limit per mailbox provider, or null when there's no limit (ramp finished, or a provider
 * outside the ramp: company domains are spread over many servers, so they aren't capped).
 */
export function dailyCap(startedAt: Date | string, now: Date, provider: MailboxProvider): number | null {
  if (provider === 'other') return null;
  const day = rampDay(startedAt, now);
  return day <= RAMP_STEPS.length ? RAMP_STEPS[day - 1] : null;
}

/** True once every step of the ramp has passed. */
export function rampFinished(startedAt: Date | string, now: Date): boolean {
  return rampDay(startedAt, now) > RAMP_STEPS.length;
}

/**
 * Milliseconds until the next day's sending window: 9:00 IST tomorrow plus a random spread
 * of up to an hour, so held-back emails from many batches don't all go out in the same second.
 */
export function delayUntilNextDay(now: Date, jitterMs: number): number {
  const ist = new Date(now.getTime() + 5.5 * 3600_000);
  const next = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 1, 9, 0, 0) - 5.5 * 3600_000;
  return Math.max(60_000, next - now.getTime() + Math.max(0, jitterMs));
}
