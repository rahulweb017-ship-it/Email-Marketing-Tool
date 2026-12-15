import { describe, expect, it } from 'vitest';
import {
  PHARMA_SEQUENCE, callTime, indiamartTime, sequenceStopReason, sequenceTime, mergeAnswers, nextInTurn, parseIndiamartLead, pullWindow, readIndiamartResponse, readIntake,
} from './lead-intake.utils.js';

const row = {
  UNIQUE_QUERY_ID: '2678456123', QUERY_TYPE: 'W', QUERY_TIME: '2026-12-15 11:02:10',
  SENDER_NAME: 'Ravi Kumar', SENDER_MOBILE: '+91-9876543210', SENDER_EMAIL: 'Ravi@Example.com',
  SENDER_COMPANY: 'RK Pharma', SENDER_CITY: 'Patna', SENDER_STATE: 'Bihar',
  QUERY_PRODUCT_NAME: 'PCD Pharma Franchise', QUERY_MESSAGE: 'Need franchise for Patna<br>Please share product list',
};

describe('IndiaMART', () => {
  it('reads an enquiry as a lead', () => {
    const lead = parseIndiamartLead(row)!;
    expect(lead).toMatchObject({
      external_ref: '2678456123', name: 'Ravi Kumar', phone: '+919876543210', email: 'ravi@example.com',
      company: 'RK Pharma', source_detail: 'IndiaMART: PCD Pharma Franchise',
    });
    expect(lead.message).toBe('Direct enquiry: PCD Pharma Franchise\nPatna, Bihar\nNeed franchise for Patna\nPlease share product list');
  });

  it('skips rows without an id and falls back to the other number', () => {
    expect(parseIndiamartLead({ SENDER_NAME: 'x' })).toBeNull();
    expect(parseIndiamartLead({ UNIQUE_QUERY_ID: 1, SENDER_MOBILE_ALT: '+91-9000000000', QUERY_TYPE: 'B' })).toMatchObject({ phone: '+919000000000', message: 'Buy lead' });
  });

  it('formats times in India time the way IndiaMART wants', () => {
    expect(indiamartTime(new Date('2026-12-15T08:35:05Z'))).toBe('15-Dec-202614:05:05');
  });

  it('pulls from where it stopped, a day back at first, never more than 7 days', () => {
    const now = new Date('2026-12-15T10:00:00Z');
    expect(pullWindow(null, now).from.toISOString()).toBe('2026-12-14T10:00:00.000Z');
    expect(pullWindow(new Date('2026-12-15T09:55:00Z'), now).from.toISOString()).toBe('2026-12-15T09:55:00.000Z');
    expect(pullWindow(new Date('2026-11-01T00:00:00Z'), now).from.getTime()).toBeGreaterThan(now.getTime() - 7 * 24 * 3600_000);
  });

  it('understands its answers', () => {
    expect(readIndiamartResponse({ CODE: 200, RESPONSE: [row] })).toEqual({ rows: [row] });
    expect(readIndiamartResponse({ CODE: 204, MESSAGE: 'no data' })).toEqual({ rows: [] });
    expect(readIndiamartResponse({ CODE: 429, MESSAGE: 'hit once in 5 minutes' })).toMatchObject({ tooSoon: true, badKey: false });
    expect(readIndiamartResponse({ CODE: 401, MESSAGE: 'Invalid key' })).toMatchObject({ badKey: true });
  });
});

describe('Instant reply rules', () => {
  it('calls only 9 am to 8 pm India time', () => {
    // 11:00 IST + 5 min: straight away
    expect(callTime(new Date('2026-12-15T05:30:00Z'), 5).toISOString()).toBe('2026-12-15T05:35:00.000Z');
    // 22:00 IST: next morning 9:00 IST (03:30 UTC)
    expect(callTime(new Date('2026-12-15T16:30:00Z'), 5).toISOString()).toBe('2026-12-16T03:30:00.000Z');
    // 06:00 IST: same morning 9:00 IST
    expect(callTime(new Date('2026-12-15T00:30:00Z'), 5).toISOString()).toBe('2026-12-15T03:30:00.000Z');
  });

  it('shares leads out in turn', () => {
    expect([1, 2, 3, 4].map((n) => nextInTurn(['a', 'b', 'c'], n))).toEqual(['a', 'b', 'c', 'a']);
    expect(nextInTurn([], 1)).toBeNull();
  });

  it('keeps only real answers to the org\'s questions', () => {
    const q = ['Which district and state?', 'How much do they plan to invest?'];
    expect(mergeAnswers({ 'Which district and state?': 'Patna' }, [
      { question: 'Which district and state?', answer: '' },
      { question: 'How much do they plan to invest?', answer: '₹2 lakh' },
      { question: 'Something else?', answer: 'yes' },
      { question: 'How much do they plan to invest?', answer: 'unknown' },
    ], q)).toEqual({ 'Which district and state?': 'Patna', 'How much do they plan to invest?': '₹2 lakh' });
  });

  it('fills in defaults for missing settings', () => {
    const s = readIntake(undefined);
    expect(s).toMatchObject({ notify: true, auto_junk: false, questions: [], call: { enabled: false, delay_minutes: 5 } });
    expect(readIntake({ whatsapp: { enabled: 'yes' } }).whatsapp.enabled).toBe(false);
  });
});

describe('Follow-up sequence', () => {
  const steps = PHARMA_SEQUENCE.map((s) => ({ ...s, template_id: null, variable_mapping: {} }));
  const arrived = new Date('2026-12-15T05:30:00Z'); // 11:00 IST

  it('sends each step on its day, in day order', () => {
    const shuffled = [steps[2], steps[0], steps[3], steps[1]];
    expect(sequenceTime(arrived, shuffled, 0)!.toISOString()).toBe('2026-12-16T05:30:00.000Z');
    expect(sequenceTime(arrived, shuffled, 3)!.toISOString()).toBe('2026-12-30T05:30:00.000Z');
    expect(sequenceTime(arrived, shuffled, 4)).toBeNull();
  });

  it('a lead that arrived at night is followed up next morning', () => {
    expect(sequenceTime(new Date('2026-12-15T17:00:00Z'), steps, 0)!.toISOString()).toBe('2026-12-17T03:30:00.000Z');
  });

  it('stops when the lead replies, is closed or moved on', () => {
    expect(sequenceStopReason({ status: 'new' }, true)).toBe('replied');
    expect(sequenceStopReason({ status: 'lost' }, false)).toBe('closed');
    expect(sequenceStopReason({ status: 'interested' }, false)).toBe('moved on by the team');
    expect(sequenceStopReason({ status: 'contacted' }, false)).toBeNull();
  });

  it('turns follow-ups off by default', () => {
    expect(readIntake(undefined).sequence).toEqual({ enabled: false, steps: [] });
  });
});
