import { describe, it, expect } from 'vitest';
import { providerOf, rampDay, dailyCap, rampFinished, delayUntilNextDay, istDay } from './ramp.utils.js';

describe('providerOf', () => {
  it('knows the big mailbox providers by domain', () => {
    expect(providerOf('a@gmail.com')).toBe('gmail');
    expect(providerOf('A@GoogleMail.com')).toBe('gmail');
    expect(providerOf('a@yahoo.co.in')).toBe('yahoo');
    expect(providerOf('a@ymail.com')).toBe('yahoo');
    expect(providerOf('a@hotmail.com')).toBe('outlook');
    expect(providerOf('a@outlook.in')).toBe('outlook');
    expect(providerOf('a@live.com')).toBe('outlook');
    expect(providerOf('a@shop.in')).toBe('other');
    expect(providerOf('a@notgmail.com')).toBe('other');
    expect(providerOf('broken')).toBe('other');
  });
});

describe('rampDay / dailyCap', () => {
  // 10 Dec 2026, 10:00 IST
  const start = new Date('2026-12-10T04:30:00Z');

  it('counts days in India time, starting at 1', () => {
    expect(rampDay(start, new Date('2026-12-10T18:00:00Z'))).toBe(1); // 23:30 IST same day
    expect(rampDay(start, new Date('2026-12-10T18:31:00Z'))).toBe(2); // 00:01 IST next day
    expect(rampDay(start, new Date('2026-12-09T00:00:00Z'))).toBe(1); // clock before start: day 1
    expect(istDay(new Date('2026-12-10T18:31:00Z'))).toBe('2026-12-11');
  });

  it('grows the cap each day and lifts it after the last step', () => {
    const on = (d: number) => new Date(start.getTime() + (d - 1) * 86_400_000);
    expect([1, 2, 3, 4, 5, 6, 7].map((d) => dailyCap(start, on(d), 'gmail'))).toEqual([50, 100, 200, 400, 800, 1500, 3000]);
    expect(dailyCap(start, on(8), 'gmail')).toBeNull();
    expect(rampFinished(start, on(7))).toBe(false);
    expect(rampFinished(start, on(8))).toBe(true);
  });

  it('does not cap company domains', () => {
    expect(dailyCap(start, start, 'other')).toBeNull();
  });
});

describe('delayUntilNextDay', () => {
  it('waits until 9:00 IST tomorrow plus the spread', () => {
    const now = new Date('2026-12-11T13:30:00Z'); // 19:00 IST
    expect(delayUntilNextDay(now, 0)).toBe(14 * 3600_000); // 09:00 IST next day
    expect(delayUntilNextDay(now, 600_000)).toBe(14 * 3600_000 + 600_000);
  });
  it('after midnight IST it still means the next calendar day', () => {
    const now = new Date('2026-12-11T19:00:00Z'); // 00:30 IST on the 12th
    expect(delayUntilNextDay(now, 0)).toBe(32.5 * 3600_000); // 09:00 IST on the 13th
  });
});
