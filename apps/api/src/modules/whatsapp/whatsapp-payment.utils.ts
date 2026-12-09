// Pure helpers for payment links (Razorpay Payment Links + plain UPI). Unit tested; no DB or network here.
import crypto from 'crypto';
import { formatMoney } from './whatsapp-store.utils.js';

export const PAYMENT_SECRET_SALT = 'whatsapp-payments';
export const PAYMENT_STATUSES = ['created', 'partially_paid', 'paid', 'expired', 'cancelled'] as const;
export type PaymentStatus = typeof PAYMENT_STATUSES[number];

/** Placeholders a payment message can use, besides the contact's own ({{first_name}} …) */
export const PAYMENT_VARIABLES = ['amount', 'description', 'link'] as const;

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

/** 10 unambiguous letters/digits: our reference for the link and the /pay/:code page */
export function paymentCode(): string {
  const bytes = crypto.randomBytes(10);
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}

export function formatInr(amount: number): string {
  return formatMoney(Math.round(amount * 100) / 100, 'INR');
}

/** Rupees → paise, the unit Razorpay works in */
export function toPaise(amount: number): number {
  return Math.round(amount * 100);
}

/** Fill {{amount}}, {{description}} and {{link}}; leave contact placeholders like {{first_name}} for renderMessage. */
export function fillPaymentMessage(template: string, vars: { amount: number; description: string; link: string }): string {
  const values: Record<string, string> = { amount: formatInr(vars.amount), description: vars.description, link: vars.link };
  return template.replace(/\{\{\s*(amount|description|link)(?:\s*\|[^}]*)?\s*\}\}/g, (_m, key: string) => values[key]);
}

/** upi://pay deep link (NPCI URI spec). Amount always has two decimals. */
export function upiUri(opts: { vpa: string; payee: string; amount: number; note: string; ref: string }): string {
  const params = new URLSearchParams({
    pa: opts.vpa,
    pn: opts.payee,
    am: opts.amount.toFixed(2),
    cu: 'INR',
    tn: opts.note.slice(0, 80),
    tr: opts.ref,
  });
  // URLSearchParams writes spaces as "+", which some UPI apps show literally
  return `upi://pay?${params.toString().replace(/\+/g, '%20')}`;
}

/** What the link is now: an unpaid link whose time has passed counts as expired even before anything tells us. */
export function effectiveStatus(row: { status: string; expires_at: Date | string | null }, now = new Date()): PaymentStatus {
  if ((row.status === 'created' || row.status === 'partially_paid') && row.expires_at && new Date(row.expires_at) <= now) return 'expired';
  return row.status as PaymentStatus;
}

/** Body for POST https://api.razorpay.com/v1/payment_links */
export function razorpayLinkBody(opts: {
  amount: number; description: string; code: string; expiresAt: Date | null;
  customer: { name?: string | null; phone?: string | null; email?: string | null };
}) {
  const customer: Record<string, string> = {};
  if (opts.customer.name) customer.name = opts.customer.name.slice(0, 100);
  if (opts.customer.phone) customer.contact = opts.customer.phone;
  if (opts.customer.email) customer.email = opts.customer.email;
  return {
    amount: toPaise(opts.amount),
    currency: 'INR',
    accept_partial: false,
    description: opts.description.slice(0, 2048),
    reference_id: opts.code,
    ...(Object.keys(customer).length ? { customer } : {}),
    // We send the link on WhatsApp ourselves
    notify: { sms: false, email: false },
    reminder_enable: false,
    ...(opts.expiresAt ? { expire_by: Math.floor(opts.expiresAt.getTime() / 1000) } : {}),
  };
}

/** Razorpay signs webhooks with a hex HMAC-SHA256 of the raw body. */
export function verifyRazorpaySignature(rawBody: Buffer | undefined, signature: string | undefined, secret: string | null | undefined): boolean {
  if (!rawBody || !signature || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest();
  const hex = signature.trim();
  if (!/^[0-9a-f]+$/i.test(hex)) return false;
  const given = Buffer.from(hex, 'hex');
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

export interface RazorpayLinkEvent {
  event: string;
  linkId: string;
  status: PaymentStatus | null;
  /** In rupees */
  amountPaid: number | null;
  paymentId: string | null;
  referenceId: string | null;
}

const EVENT_STATUS: Record<string, PaymentStatus> = {
  'payment_link.paid': 'paid',
  'payment_link.partially_paid': 'partially_paid',
  'payment_link.expired': 'expired',
  'payment_link.cancelled': 'cancelled',
};

/** Pull what we need out of a payment_link.* webhook; null for any other event. */
export function parseRazorpayEvent(body: any): RazorpayLinkEvent | null {
  const event = typeof body?.event === 'string' ? body.event : '';
  const entity = body?.payload?.payment_link?.entity;
  if (!event.startsWith('payment_link.') || !entity?.id) return null;
  const status = EVENT_STATUS[event] ?? razorpayStatus(String(entity.status ?? ''));
  return {
    event,
    linkId: String(entity.id),
    status,
    amountPaid: typeof entity.amount_paid === 'number' ? entity.amount_paid / 100 : null,
    paymentId: body?.payload?.payment?.entity?.id ? String(body.payload.payment.entity.id) : null,
    referenceId: entity.reference_id ? String(entity.reference_id) : null,
  };
}

/** Razorpay link status (from GET /payment_links/:id) → ours */
export function razorpayStatus(status: string): PaymentStatus | null {
  return (PAYMENT_STATUSES as readonly string[]).includes(status) ? status as PaymentStatus : null;
}

/** Razorpay won't accept an expiry less than 15 minutes away */
export function linkExpiry(hours: number | undefined, now = new Date()): Date | null {
  if (!hours) return null;
  return new Date(now.getTime() + hours * 3600_000);
}
