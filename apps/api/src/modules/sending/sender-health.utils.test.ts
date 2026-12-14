import { describe, it, expect } from 'vitest';
import {
  assessHealth, assessWindows, worstLevel, mayAutoTrust, measureAudience, audienceProblems,
  isRoleAddress, isDisposableAddress,
} from './sender-health.utils.js';

const counts = (sent: number, bounced = 0, complaints = 0, blocked = 0) => ({ sent, bounced, complaints, blocked });

describe('assessHealth', () => {
  it('is healthy with low rates', () => {
    expect(assessHealth(counts(10_000, 50, 3, 20))).toEqual([]);
  });

  it('warns at 2% bounces and is critical at 5%', () => {
    expect(assessHealth(counts(1000, 25))[0]).toMatchObject({ kind: 'bounce_rate', level: 'warning' });
    expect(assessHealth(counts(1000, 60))[0]).toMatchObject({ kind: 'bounce_rate', level: 'critical' });
  });

  it('ignores tiny samples', () => {
    expect(assessHealth(counts(50, 10))).toEqual([]);        // too few emails
    expect(assessHealth(counts(500, 0, 2))).toEqual([]);     // 0.4% but only 2 complaints
  });

  it('flags spam complaints from 0.1%, critical from 0.3%', () => {
    expect(assessHealth(counts(2000, 0, 3))[0]).toMatchObject({ kind: 'complaint_rate', level: 'warning' });
    expect(assessHealth(counts(2000, 0, 7))[0]).toMatchObject({ kind: 'complaint_rate', level: 'critical' });
  });

  it('flags blocks', () => {
    expect(assessHealth(counts(1000, 0, 0, 200))[0]).toMatchObject({ kind: 'block_rate', level: 'critical' });
  });

  it('writes a readable message', () => {
    expect(assessHealth(counts(1000, 60))[0].message).toBe('6.0% of emails bounced (address not valid): 60 of 1,000 sent');
  });
});

describe('assessWindows', () => {
  it('a bad last day is critical even when the week looks fine', () => {
    const issues = assessWindows(counts(500, 40), counts(20_000, 60));
    expect(worstLevel(issues)).toBe('critical');
  });

  it('keeps one issue per kind, the worse one', () => {
    const issues = assessWindows(counts(1000, 30), counts(5000, 300));
    expect(issues).toHaveLength(1);
    expect(issues[0].level).toBe('critical');
  });

  it('ok when nothing is wrong', () => {
    expect(worstLevel(assessWindows(counts(100), counts(1000)))).toBe('ok');
  });
});

describe('mayAutoTrust', () => {
  const now = new Date('2026-12-30T00:00:00Z');
  it('needs 14 days, 1,000 emails and no issues', () => {
    expect(mayAutoTrust(new Date('2026-12-10T00:00:00Z'), now, counts(1500), [])).toBe(true);
    expect(mayAutoTrust(new Date('2026-12-20T00:00:00Z'), now, counts(1500), [])).toBe(false);
    expect(mayAutoTrust(new Date('2026-12-10T00:00:00Z'), now, counts(500), [])).toBe(false);
    expect(mayAutoTrust(new Date('2026-12-10T00:00:00Z'), now, counts(1500, 60), assessHealth(counts(1500, 60)))).toBe(false);
  });
});

describe('list quality', () => {
  it('spots role and throwaway addresses', () => {
    expect(isRoleAddress('info@shop.in')).toBe(true);
    expect(isRoleAddress('Sales2@shop.in')).toBe(true);
    expect(isRoleAddress('priya@shop.in')).toBe(false);
    expect(isDisposableAddress('x@mailinator.com')).toBe(true);
    expect(isDisposableAddress('x@gmail.com')).toBe(false);
  });

  it('passes a normal list', () => {
    const emails = Array.from({ length: 100 }, (_, i) => `person${i}@gmail.com`).concat(['info@shop.in']);
    expect(audienceProblems(measureAudience(emails))).toEqual([]);
  });

  it('flags a scraped company list', () => {
    const emails = Array.from({ length: 60 }, (_, i) => `info@company${i}.com`)
      .concat(Array.from({ length: 40 }, (_, i) => `person${i}@gmail.com`));
    const problems = audienceProblems(measureAudience(emails));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/60\.0% are shared company addresses/);
  });

  it('flags invalid and throwaway addresses', () => {
    const emails = Array.from({ length: 95 }, (_, i) => `p${i}@gmail.com`).concat(['bad', 'also bad@', 'x@yopmail.com', 'y@yopmail.com', 'z@yopmail.com']);
    const q = measureAudience(emails);
    expect(q).toMatchObject({ total: 100, invalid: 2, disposable: 3 });
    expect(audienceProblems(q).join(' ')).toMatch(/throwaway/);
  });

  it('does not judge very small lists', () => {
    expect(audienceProblems(measureAudience(['info@a.com', 'sales@b.com']))).toEqual([]);
  });
});
