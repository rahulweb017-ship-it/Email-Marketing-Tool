import { describe, expect, it } from 'vitest';
import { billVars, daysOverdue, nextReminderAt, parseAmount, parseDate, readBillRow, readBillReminders, slotTime } from './whatsapp-bills.utils.js';

const days = [-3, 0, 3, 7, 15];

describe('reminder schedule', () => {
  it('reminds at 10 am India time on each day around the due date', () => {
    expect(slotTime('2026-12-20', 0).toISOString()).toBe('2026-12-20T04:30:00.000Z');
    expect(slotTime('2026-12-20', -3).toISOString()).toBe('2026-12-17T04:30:00.000Z');
  });

  it('starts with the first slot for a new bill', () => {
    const now = new Date('2026-12-10T06:00:00Z');
    expect(nextReminderAt('2026-12-20', days, null, now)!.toISOString()).toBe('2026-12-17T04:30:00.000Z');
  });

  it('a bill uploaded late gets one reminder now, then carries on with later days', () => {
    const now = new Date('2026-12-24T06:00:00Z'); // 11:30 IST, due 20 Dec, -3 / 0 / +3 have passed
    const first = nextReminderAt('2026-12-20', days, null, now)!;
    expect(first.toISOString()).toBe(now.toISOString());
    expect(nextReminderAt('2026-12-20', days, first, now)!.toISOString()).toBe('2026-12-27T04:30:00.000Z');
  });

  it('waits for the morning when the time to send is at night', () => {
    const night = new Date('2026-12-24T17:00:00Z'); // 22:30 IST
    expect(nextReminderAt('2026-12-20', days, null, night)!.toISOString()).toBe('2026-12-25T04:00:00.000Z');
  });

  it('stops after the last day', () => {
    expect(nextReminderAt('2026-12-20', days, new Date('2027-01-04T05:00:00Z'))).toBeNull();
  });

  it('counts days overdue in India time', () => {
    expect(daysOverdue('2026-12-20', new Date('2026-12-30T20:00:00Z'))).toBe(11); // already 31 Dec in India
  });
});

describe('reading a sheet of bills', () => {
  it('understands Indian date styles', () => {
    expect(parseDate('15/12/2026')).toBe('2026-12-15');
    expect(parseDate('5-1-27')).toBe('2027-01-05');
    expect(parseDate('15-Dec-2026')).toBe('2026-12-15');
    expect(parseDate('2026-12-15')).toBe('2026-12-15');
    expect(parseDate('46371')).toBe('2026-12-15');
    expect(parseDate('31/02/2026')).toBeNull();
    expect(parseDate('soon')).toBeNull();
  });

  it('reads amounts with rupee signs and commas', () => {
    expect(parseAmount('₹1,25,000.50')).toBe(125000.5);
    expect(parseAmount('Rs. 500')).toBe(500);
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('0')).toBeNull();
  });

  it('accepts common column names', () => {
    expect(readBillRow({ 'Party Name': 'Shiv Medicals', 'Mobile No.': '98765 43210', 'Bill No': 'INV-12', 'Balance': '12,500', 'Due Date': '20/12/2026' }))
      .toEqual({ bill: { customer_name: 'Shiv Medicals', phone: '98765 43210', invoice_no: 'INV-12', amount: 12500, due_date: '2026-12-20' } });
    expect(readBillRow({ name: 'A', phone: '9', amount: '10' })).toEqual({ error: 'due date is missing or not a date (use 15/12/2026)' });
  });
});

describe('settings and wording', () => {
  it('has safe defaults', () => {
    expect(readBillReminders(undefined)).toMatchObject({ enabled: false, days: days, link_provider: 'upi', call: { enabled: false } });
  });

  it('fills the message values', () => {
    expect(billVars({ customer_name: 'Shiv Medicals', invoice_no: 'INV-12', amount: '12500', due_date: '2026-12-20', payment_url: 'https://x/pay/ab' }))
      .toMatchObject({ bill_amount: '₹12,500', bill_due: '20 Dec 2026', bill_link_line: '\nPay here: https://x/pay/ab' });
  });
});
