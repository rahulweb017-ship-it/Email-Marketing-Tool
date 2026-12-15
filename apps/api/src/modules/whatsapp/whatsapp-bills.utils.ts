// Pure helpers for payment reminders: settings, the reminder schedule, reading an uploaded sheet of
// bills and the message wording. No DB here; unit tested.
import { z } from 'zod/v4';

const IST_MS = 5.5 * 3600_000;
const DAY = 24 * 3600_000;
/** Reminders go out at this India-time hour, and never outside SEND_FROM–SEND_UNTIL. */
export const REMINDER_HOUR = 10;
const SEND_FROM = 9;
const SEND_UNTIL = 20;

export const DEFAULT_REMINDER_MESSAGE =
  'Hello {{bill_name}}, this is a reminder that bill {{bill_invoice}} for {{bill_amount}} is due on {{bill_due}}.{{bill_link_line}}\nIf you have already paid, please ignore this message. Thank you!';

export const billRemindersSchema = z.object({
  enabled: z.boolean().default(false),
  account_id: z.string().uuid().nullable().default(null),
  /** Meta Cloud numbers need an approved template (variables map to bill_name, bill_amount, ...). */
  template_id: z.string().uuid().nullable().default(null),
  variable_mapping: z.record(z.string(), z.string().max(200)).default({}),
  /** Plain message for QR-linked numbers */
  message: z.string().trim().max(1024).default(DEFAULT_REMINDER_MESSAGE),
  /** Days from the due date: negative = before it */
  days: z.array(z.number().int().min(-30).max(180)).min(1).max(8).default([-3, 0, 3, 7, 15]),
  /** Which payment link to add (none = no link) */
  link_provider: z.enum(['razorpay', 'upi', 'none']).default('upi'),
  call: z.object({
    enabled: z.boolean().default(false),
    agent_id: z.string().uuid().nullable().default(null),
    number_id: z.string().uuid().nullable().default(null),
    after_days_overdue: z.number().int().min(1).max(180).default(10),
  }).default({ enabled: false, agent_id: null, number_id: null, after_days_overdue: 10 }),
});
export type BillReminders = z.infer<typeof billRemindersSchema>;

export function readBillReminders(raw: unknown): BillReminders {
  const parsed = billRemindersSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : billRemindersSchema.parse({});
}

/** `YYYY-MM-DD` due date + day offset → that day at 10:00 India time. */
export function slotTime(dueDate: string, offsetDays: number): Date {
  const [y, m, d] = dueDate.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, REMINDER_HOUR, 0, 0) - IST_MS + offsetDays * DAY);
}

/** Next allowed sending moment at or after `t` (9 am – 8 pm India time). */
export function withinSendingHours(t: Date): Date {
  const ist = new Date(t.getTime() + IST_MS);
  const hour = ist.getUTCHours();
  if (hour >= SEND_FROM && hour < SEND_UNTIL) return t;
  const morning = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), SEND_FROM, 30, 0) - IST_MS);
  return hour < SEND_FROM ? morning : new Date(morning.getTime() + DAY);
}

/**
 * When the next reminder is due, or null when the schedule is finished. Slots that passed without
 * a reminder (a bill uploaded late, or the number was down) collapse into one reminder now, so a
 * customer never gets several messages at once.
 */
export function nextReminderAt(dueDate: string, days: number[], lastRemindedAt: Date | null, now = new Date()): Date | null {
  const slots = [...new Set(days)].sort((a, b) => a - b).map((d) => slotTime(dueDate, d));
  const after = lastRemindedAt ? lastRemindedAt.getTime() : -Infinity;
  const next = slots.find((s) => s.getTime() > after);
  if (!next) return null;
  return withinSendingHours(next.getTime() < now.getTime() ? now : next);
}

export function daysOverdue(dueDate: string, now = new Date()): number {
  const today = new Date(now.getTime() + IST_MS).toISOString().slice(0, 10);
  return Math.round((Date.parse(today) - Date.parse(dueDate.slice(0, 10))) / DAY);
}

// ---------- Reading a sheet ----------

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** Indian sheets write dates as 15/12/2026, 15-12-2026, 15-Dec-2026 or 2026-12-15 (day first, never month first). */
export function parseDate(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = String(v ?? '').trim();
  let y: number, m: number, d: number;
  let r = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (r) { y = +r[1]; m = +r[2]; d = +r[3]; }
  else if ((r = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})$/))) { d = +r[1]; m = +r[2]; y = +r[3]; }
  else if ((r = s.match(/^(\d{1,2})[-/. ]([A-Za-z]{3})[A-Za-z]*[-/., ]+(\d{2,4})$/))) { d = +r[1]; m = MONTHS[r[2].toLowerCase()]; y = +r[3]; }
  else if (/^\d{5}$/.test(s)) {
    // Excel serial day number
    return new Date(Date.UTC(1899, 11, 30) + Number(s) * DAY).toISOString().slice(0, 10);
  } else return null;
  if (y < 100) y += 2000;
  if (!m || m > 12 || d < 1 || d > 31) return null;
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso ? iso : null;
}

export function parseAmount(v: unknown): number | null {
  const n = Number(String(v ?? '').replace(/[₹,\s]|rs\.?|inr/gi, ''));
  return Number.isFinite(n) && n >= 1 && n <= 50_000_000 ? Math.round(n * 100) / 100 : null;
}

export interface BillRow { customer_name: string; phone: string; invoice_no?: string; amount: number; due_date: string; notes?: string }

const pick = (row: Record<string, unknown>, keys: string[]) => {
  for (const [k, v] of Object.entries(row)) {
    const norm = k.toLowerCase().replace(/[^a-z]/g, '');
    if (keys.includes(norm) && v != null && String(v).trim()) return v;
  }
  return undefined;
};

/** One sheet row (any common column names) → a bill, or the reason it can't be used. */
export function readBillRow(row: Record<string, unknown>): { bill: BillRow } | { error: string } {
  const name = String(pick(row, ['name', 'customer', 'customername', 'party', 'partyname', 'client', 'firm', 'shop']) ?? '').trim().slice(0, 255);
  const phone = String(pick(row, ['phone', 'mobile', 'mobileno', 'phoneno', 'whatsapp', 'contact', 'contactno', 'number']) ?? '').trim();
  const amount = parseAmount(pick(row, ['amount', 'due', 'dueamount', 'balance', 'outstanding', 'pending', 'total', 'billamount']));
  const due = parseDate(pick(row, ['duedate', 'date', 'billdate', 'invoicedate', 'paymentdate', 'lastdate']));
  const invoice = String(pick(row, ['invoice', 'invoiceno', 'invoicenumber', 'billno', 'billnumber', 'ref', 'reference']) ?? '').trim().slice(0, 100);
  const notes = String(pick(row, ['notes', 'note', 'remarks', 'remark']) ?? '').trim().slice(0, 500);
  if (!name) return { error: 'name is missing' };
  if (!phone) return { error: 'phone is missing' };
  if (amount == null) return { error: 'amount is missing or not a number' };
  if (!due) return { error: 'due date is missing or not a date (use 15/12/2026)' };
  return { bill: { customer_name: name, phone, amount, due_date: due, ...(invoice ? { invoice_no: invoice } : {}), ...(notes ? { notes } : {}) } };
}

// ---------- Wording ----------

export function formatDueDate(iso: string): string {
  return new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** The bill_* values a reminder message or template can use. */
export function billVars(bill: { customer_name: string; invoice_no: string | null; amount: number | string; due_date: string; payment_url: string | null }) {
  const amount = `₹${Number(bill.amount).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  return {
    bill_name: bill.customer_name,
    bill_invoice: bill.invoice_no || '',
    bill_amount: amount,
    bill_due: formatDueDate(bill.due_date),
    bill_link: bill.payment_url || '',
    bill_link_line: bill.payment_url ? `\nPay here: ${bill.payment_url}` : '',
  };
}
