// Pure helpers for Shopify / WooCommerce stores (no DB / Redis). Unit tested in whatsapp-store.utils.test.ts.
import crypto from 'crypto';
import { matchButtonReply } from './whatsapp.utils.js';

export type StorePlatform = 'shopify' | 'woocommerce';

/** Encryption salt for a store's webhook secret and API credentials */
export const STORE_SECRET_SALT = 'whatsapp-store';

/** An order from either platform, reduced to what the WhatsApp messages need. */
export interface StoreOrderData {
  external_id: string;
  order_number: string;
  phone: string | null;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  total: number | null;
  currency: string | null;
  items: string;
  payment_method: string;
  is_cod: boolean;
  /** WooCommerce order status / Shopify financial status */
  status: string | null;
  /** Shopify: the checkout this order came from (matches an abandoned checkout) */
  checkout_ref: string | null;
  /** WooCommerce: link where the customer can pay an unpaid order */
  payment_url: string | null;
  /** When the order was placed (null if the store didn't say) */
  created_at: Date | null;
}

/** A Shopify checkout (a cart someone started paying for). */
export interface StoreCheckoutData {
  external_id: string;
  phone: string | null;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  total: number | null;
  currency: string | null;
  items: string;
  recover_url: string | null;
  completed: boolean;
}

const str = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s || null;
};

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : null;
};

/** Shopify sends offsets ("2026-12-08T15:30:00+05:30"); WooCommerce's *_gmt fields have no zone but are UTC. */
const date = (v: unknown, assumeUtc = false): Date | null => {
  const s = str(v);
  if (!s) return null;
  const d = new Date(assumeUtc && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(s) ? `${s}Z` : s);
  return Number.isNaN(d.getTime()) ? null : d;
};

const firstOf = (...values: unknown[]): string | null => {
  for (const v of values) {
    const s = str(v);
    if (s) return s;
  }
  return null;
};

const MAX_ITEMS_TEXT = 180;

/** "2 × Blue T-shirt, Cap" — short enough for a WhatsApp message or a template variable. */
export function itemsSummary(lineItems: unknown): string {
  if (!Array.isArray(lineItems)) return '';
  const parts = lineItems
    .map((li: any) => {
      const name = firstOf(li?.title, li?.name, li?.product_name);
      if (!name) return null;
      const qty = Number(li?.quantity) || 1;
      return qty > 1 ? `${qty} × ${name}` : name;
    })
    .filter((p): p is string => !!p);
  let text = '';
  for (let i = 0; i < parts.length; i++) {
    const next = text ? `${text}, ${parts[i]}` : parts[i];
    if (next.length > MAX_ITEMS_TEXT) {
      const rest = parts.length - i;
      return text ? `${text} and ${rest} more` : `${parts[i].slice(0, MAX_ITEMS_TEXT - 1)}…`;
    }
    text = next;
  }
  return text;
}

/** Shopify's built-in COD gateway is "Cash on Delivery (COD)"; apps use names like "COD" or "Cash on delivery". */
export function isCodGateway(name: string | null | undefined): boolean {
  if (!name) return false;
  return /cash\s*on\s*delivery|\bcod\b|pay\s*on\s*delivery/i.test(name);
}

export function parseShopifyOrder(p: any): StoreOrderData {
  const ship = p?.shipping_address || {};
  const bill = p?.billing_address || {};
  const cust = p?.customer || {};
  const gateways: string[] = [...(Array.isArray(p?.payment_gateway_names) ? p.payment_gateway_names : []), p?.gateway]
    .map((g) => str(g)).filter((g): g is string => !!g);
  return {
    external_id: String(p?.id ?? ''),
    order_number: firstOf(p?.name, p?.order_number, p?.id) || '',
    phone: firstOf(p?.phone, ship.phone, bill.phone, cust.phone, cust.default_address?.phone),
    email: firstOf(p?.email, p?.contact_email, cust.email),
    first_name: firstOf(ship.first_name, bill.first_name, cust.first_name),
    last_name: firstOf(ship.last_name, bill.last_name, cust.last_name),
    total: num(p?.total_price ?? p?.current_total_price),
    currency: firstOf(p?.currency, p?.presentment_currency),
    items: itemsSummary(p?.line_items),
    payment_method: [...new Set(gateways)].join(', '),
    is_cod: gateways.some(isCodGateway),
    status: str(p?.financial_status),
    checkout_ref: firstOf(p?.checkout_token),
    payment_url: null,
    created_at: date(p?.created_at),
  };
}

export function parseShopifyCheckout(p: any): StoreCheckoutData {
  const ship = p?.shipping_address || {};
  const bill = p?.billing_address || {};
  const cust = p?.customer || {};
  return {
    external_id: String(p?.token ?? p?.id ?? ''),
    phone: firstOf(p?.phone, ship.phone, bill.phone, cust.phone, cust.default_address?.phone, p?.sms_marketing_phone),
    email: firstOf(p?.email, cust.email),
    first_name: firstOf(ship.first_name, bill.first_name, cust.first_name),
    last_name: firstOf(ship.last_name, bill.last_name, cust.last_name),
    total: num(p?.total_price),
    currency: firstOf(p?.presentment_currency, p?.currency),
    items: itemsSummary(p?.line_items),
    recover_url: firstOf(p?.abandoned_checkout_url),
    completed: !!p?.completed_at,
  };
}

export function parseWooOrder(p: any): StoreOrderData {
  const bill = p?.billing || {};
  const ship = p?.shipping || {};
  const method = str(p?.payment_method);
  return {
    external_id: String(p?.id ?? ''),
    order_number: firstOf(p?.number, p?.id) || '',
    phone: firstOf(bill.phone, ship.phone),
    email: firstOf(bill.email),
    first_name: firstOf(bill.first_name, ship.first_name),
    last_name: firstOf(bill.last_name, ship.last_name),
    total: num(p?.total),
    currency: str(p?.currency),
    items: itemsSummary(p?.line_items),
    payment_method: firstOf(p?.payment_method_title, method) || '',
    is_cod: method === 'cod' || isCodGateway(p?.payment_method_title),
    status: str(p?.status),
    checkout_ref: null,
    payment_url: str(p?.payment_url),
    created_at: date(p?.date_created_gmt, true) || date(p?.date_created),
  };
}

/**
 * WooCommerce sends "order updated" whenever the shop edits any order, old ones included. Only orders placed
 * recently get a COD question or a payment reminder.
 */
export function isRecentOrder(o: StoreOrderData, now: Date = new Date(), maxAgeMs: number = 48 * 60 * 60 * 1000): boolean {
  return !!o.created_at && now.getTime() - o.created_at.getTime() <= maxAgeMs;
}

/** WooCommerce order the customer hasn't paid for yet: the "abandoned cart" we can chase. */
export function wooIsUnpaid(o: StoreOrderData): boolean {
  return !o.is_cod && (o.status === 'pending' || o.status === 'failed');
}

/** WooCommerce order that went through (paid, or waiting on a bank transfer the customer chose). */
export function wooIsPlaced(o: StoreOrderData): boolean {
  return o.status === 'processing' || o.status === 'completed' || o.status === 'on-hold';
}

// ── Messages ──

export function formatMoney(total: number | null, currency: string | null): string {
  if (total === null) return '';
  if (currency) {
    try {
      return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: total % 1 ? 2 : 0 }).format(total);
    } catch { /* unknown currency code */ }
  }
  return `${currency ? `${currency} ` : ''}${total.toLocaleString('en-IN')}`;
}

/** Placeholders a store message can use, e.g. {{order_number}}. Values are added to the contact for rendering. */
export const STORE_VARIABLES = ['first_name', 'order_number', 'order_total', 'items', 'store_name', 'checkout_url'] as const;

export function storeMessageVars(data: {
  first_name?: string | null; last_name?: string | null; order_number?: string | null; total: number | null; currency: string | null;
  items?: string | null; recover_url?: string | null; payment_method?: string | null;
}, storeName: string): Record<string, string> {
  return {
    first_name: data.first_name || '',
    last_name: data.last_name || '',
    order_number: data.order_number || '',
    order_total: formatMoney(data.total, data.currency),
    items: data.items || '',
    store_name: storeName,
    checkout_url: data.recover_url || '',
    payment_method: data.payment_method || '',
  };
}

// ── COD replies ──

const CONFIRM_WORDS = new Set(['yes', 'y', 'yes please', 'confirm', 'confirmed', 'ok', 'okay', 'k', 'sure', 'haan', 'han', 'ha', 'haa', 'haanji', 'haan ji', 'ji', 'ji haan', 'हाँ', 'हां', 'जी', 'जी हाँ']);
const CANCEL_WORDS = new Set(['no', 'n', 'nope', 'cancel', 'cancelled', 'canceled', 'nahi', 'nahin', 'na', 'nhi', 'mat bhejo', 'नहीं', 'ना']);

function words(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

/**
 * What a reply to a COD confirmation means. The message's first button confirms and its second cancels
 * (for a Meta template: its first two quick replies). Plain "yes" / "haan" / "cancel" also count.
 */
export function codReplyIntent(reply: string | null | undefined, buttons: string[]): 'confirm' | 'cancel' | null {
  if (!reply) return null;
  const choice = matchButtonReply(reply, buttons);
  if (choice) {
    const i = buttons.indexOf(choice);
    if (i === 0) return 'confirm';
    if (i === 1) return 'cancel';
  }
  const text = words(reply);
  if (!text) return null;
  if (CONFIRM_WORDS.has(text) || /^(confirm|yes)\b/.test(text)) return 'confirm';
  // Not "no …": "no problem, send it" is a yes
  if (CANCEL_WORDS.has(text) || /^(?:please |pls |plz )?cancel\b/.test(text)) return 'cancel';
  return null;
}

// ── Abandoned carts ──

/** When the next reminder is due: each step's delay counts from the customer's last activity on the cart. */
export function nextReminderAt(steps: { delay_minutes: number }[], remindersSent: number, lastActivity: Date): Date | null {
  const step = steps[remindersSent];
  if (!step) return null;
  return new Date(lastActivity.getTime() + step.delay_minutes * 60_000);
}

// ── Webhooks ──

/** Shopify (X-Shopify-Hmac-Sha256) and WooCommerce (X-WC-Webhook-Signature) both send base64 HMAC-SHA256 of the raw body. */
export function verifyStoreSignature(rawBody: Buffer | undefined, signature: string | undefined, secret: string | null | undefined): boolean {
  if (!rawBody || !signature || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest();
  let given: Buffer;
  try { given = Buffer.from(signature.trim(), 'base64'); } catch { return false; }
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

/** "mystore" / "https://mystore.myshopify.com/admin" → "mystore.myshopify.com" */
export function normalizeShopifyDomain(input: string): string {
  let host = input.trim().toLowerCase().replace(/^https?:\/\//, '').split(/[/?#]/)[0];
  if (host && !host.includes('.')) host = `${host}.myshopify.com`;
  return host;
}

/** "shop.com/" → "https://shop.com" */
export function normalizeSiteUrl(input: string): string {
  const s = input.trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
}
