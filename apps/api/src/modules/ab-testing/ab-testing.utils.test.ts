import { describe, expect, it } from 'vitest';
import { abBucket, chooseWinner, variantRate } from './ab-testing.utils.js';

const ids = Array.from({ length: 20000 }, (_, i) => `contact-${i}`);

describe('abBucket', () => {
  it('is stable for the same test and contact', () => {
    expect(abBucket('g1', 'c1', 20, 2)).toBe(abBucket('g1', 'c1', 20, 2));
  });

  it('puts about test% of contacts in the sample, split evenly between versions', () => {
    const counts = new Map<number, number>();
    for (const id of ids) {
      const b = abBucket('group-a', id, 20, 2);
      counts.set(b, (counts.get(b) || 0) + 1);
    }
    const inTest = (counts.get(0) || 0) + (counts.get(1) || 0);
    expect(inTest / ids.length).toBeGreaterThan(0.18);
    expect(inTest / ids.length).toBeLessThan(0.22);
    expect(Math.abs((counts.get(0) || 0) - (counts.get(1) || 0)) / inTest).toBeLessThan(0.06);
    expect([...counts.keys()].sort()).toEqual([-1, 0, 1]);
  });

  it('never returns a version number out of range', () => {
    for (const id of ids.slice(0, 3000)) {
      const b = abBucket('g', id, 50, 4);
      expect(b).toBeGreaterThanOrEqual(-1);
      expect(b).toBeLessThan(4);
    }
  });

  it('gives a different split for a different test', () => {
    const a = ids.slice(0, 500).map((id) => abBucket('one', id, 30, 2));
    const b = ids.slice(0, 500).map((id) => abBucket('two', id, 30, 2));
    expect(a).not.toEqual(b);
  });

  it('handles edge percentages', () => {
    expect(abBucket('g', 'c', 0, 2)).toBe(-1);
    expect(abBucket('g', 'c', 100, 3)).toBeGreaterThanOrEqual(0);
    expect(abBucket('g', 'c', 20, 0)).toBe(-1);
  });
});

describe('chooseWinner', () => {
  const variants = [
    { id: 'a', stat_sent: 100, stat_opened: 30, stat_clicked: 5 },
    { id: 'b', stat_sent: 100, stat_opened: 25, stat_clicked: 9 },
  ];

  it('picks by open rate or click rate', () => {
    expect(chooseWinner(variants, 'open_rate')).toBe('a');
    expect(chooseWinner(variants, 'click_rate')).toBe('b');
  });

  it('breaks ties by the bigger sample, then the first version', () => {
    expect(chooseWinner([{ id: 'a', stat_sent: 10, stat_opened: 5 }, { id: 'b', stat_sent: 20, stat_opened: 10 }], 'open_rate')).toBe('b');
    expect(chooseWinner([{ id: 'a', stat_sent: 10, stat_opened: 5 }, { id: 'b', stat_sent: 10, stat_opened: 5 }], 'open_rate')).toBe('a');
  });

  it('falls back to the first version when nothing was sent', () => {
    expect(chooseWinner([{ id: 'a' }, { id: 'b', stat_sent: 0 }], 'open_rate')).toBe('a');
    expect(chooseWinner([], 'open_rate')).toBeNull();
  });

  it('reads counts stored as strings', () => {
    expect(variantRate({ id: 'x', stat_sent: '200', stat_clicked: '20' }, 'click_rate')).toBeCloseTo(0.1);
  });
});
