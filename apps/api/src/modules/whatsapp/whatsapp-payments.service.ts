// Payment links sent in WhatsApp chats.
//   Razorpay: a Razorpay Payment Link; paid / expired / cancelled arrive by webhook (or the Refresh button).
//   UPI: our own /pay/:code page with a upi:// button and QR. Money goes straight to the merchant's UPI ID, so we
//   can't see it arrive: someone marks it paid by hand.
import crypto from 'crypto';
import { db } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { decryptString, encryptString } from '../../shared/utils/crypto.js';
import type { PaginationParams } from '../../shared/utils/pagination.js';
import { checkWhatsAppLimit } from '../usage/usage.service.js';
import { getAccountRow } from './whatsapp.shared.js';
import { queueOutbound } from './whatsapp-messages.service.js';
import { addEvent, claimOnReply, userLabel } from './whatsapp-team.service.js';
import { withinServiceWindow } from './whatsapp.utils.js';
import {
  DEFAULT_PAID_REPLY, DEFAULT_PAYMENT_MESSAGE, type PaymentLinkInput, type PaymentSettingsInput,
} from './whatsapp.schema.js';
import {
  PAYMENT_SECRET_SALT, effectiveStatus, fillPaymentMessage, formatInr, linkExpiry, parseRazorpayEvent, paymentCode,
  razorpayLinkBody, razorpayStatus, upiUri, verifyRazorpaySignature, type PaymentStatus,
} from './whatsapp-payment.utils.js';

const RAZORPAY_API = 'https://api.razorpay.com/v1';
const encrypt = (v: string) => encryptString(v, PAYMENT_SECRET_SALT);
const decrypt = (v: string | null | undefined) => {
  if (!v) return null;
  try { return decryptString(v, PAYMENT_SECRET_SALT); } catch { return null; }
};

export function paymentWebhookUrl(token: string) {
  return `${env.PUBLIC_BASE_URL}/webhooks/payments/razorpay/${token}`;
}

export function payPageUrl(code: string) {
  return `${env.PUBLIC_BASE_URL}/pay/${code}`;
}

// ─── Settings ───

async function settingsRow(orgId: string) {
  let row = await db('whatsapp_payment_settings').where({ org_id: orgId }).first();
  if (!row) {
    await db('whatsapp_payment_settings')
      .insert({ org_id: orgId, webhook_token: crypto.randomBytes(16).toString('hex') })
      .onConflict('org_id').ignore();
    row = await db('whatsapp_payment_settings').where({ org_id: orgId }).first();
  }
  return row;
}

function presentSettings(row: any) {
  return {
    razorpay_key_id: row.razorpay_key_id,
    has_razorpay_secret: !!row.razorpay_key_secret_encrypted,
    has_webhook_secret: !!row.razorpay_webhook_secret_encrypted,
    razorpay_ready: !!(row.razorpay_key_id && row.razorpay_key_secret_encrypted),
    razorpay_test_mode: !!row.razorpay_key_id?.startsWith('rzp_test_'),
    upi_id: row.upi_id,
    upi_payee_name: row.upi_payee_name,
    upi_ready: !!row.upi_id,
    webhook_url: paymentWebhookUrl(row.webhook_token),
    request_message: row.request_message || DEFAULT_PAYMENT_MESSAGE,
    paid_reply: row.paid_reply ?? DEFAULT_PAID_REPLY,
    last_webhook_at: row.last_webhook_at,
    last_error: row.last_error,
  };
}

export async function getPaymentSettings(orgId: string) {
  return presentSettings(await settingsRow(orgId));
}

async function razorpay(keyId: string, secret: string, method: 'GET' | 'POST', path: string, body?: unknown) {
  const res = await fetch(`${RAZORPAY_API}${path}`, {
    method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${keyId}:${secret}`).toString('base64')}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) throw new AppError(400, 'Razorpay rejected the key id / secret. Copy them again from Razorpay → Account & Settings → API keys.');
    throw new AppError(400, `Razorpay: ${data?.error?.description || `request failed (${res.status})`}`);
  }
  return data;
}

async function razorpayCreds(orgId: string) {
  const row = await settingsRow(orgId);
  const secret = decrypt(row.razorpay_key_secret_encrypted);
  if (!row.razorpay_key_id || !secret) throw new AppError(400, 'Connect Razorpay first: WhatsApp → Payments → Settings.');
  return { keyId: row.razorpay_key_id as string, secret };
}

export async function savePaymentSettings(orgId: string, input: PaymentSettingsInput) {
  const row = await settingsRow(orgId);
  const updates: Record<string, unknown> = { updated_at: new Date() };
  if (input.razorpay_key_id !== undefined) updates.razorpay_key_id = input.razorpay_key_id;
  if (input.razorpay_key_secret !== undefined) updates.razorpay_key_secret_encrypted = input.razorpay_key_secret ? encrypt(input.razorpay_key_secret) : null;
  if (input.razorpay_webhook_secret !== undefined) {
    updates.razorpay_webhook_secret_encrypted = input.razorpay_webhook_secret ? encrypt(input.razorpay_webhook_secret) : null;
  }
  if (input.upi_id !== undefined) updates.upi_id = input.upi_id;
  if (input.upi_payee_name !== undefined) updates.upi_payee_name = input.upi_payee_name;
  if (input.request_message !== undefined) updates.request_message = input.request_message;
  if (input.paid_reply !== undefined) updates.paid_reply = input.paid_reply ?? '';

  // Check new keys before saving them, so a typo shows up here and not when a customer is waiting
  const keyId = (updates.razorpay_key_id !== undefined ? updates.razorpay_key_id : row.razorpay_key_id) as string | null;
  const secret = input.razorpay_key_secret !== undefined ? input.razorpay_key_secret || null : decrypt(row.razorpay_key_secret_encrypted);
  const keysChanged = input.razorpay_key_id !== undefined || input.razorpay_key_secret !== undefined;
  if (keysChanged && keyId && secret) {
    await razorpay(keyId, secret, 'GET', '/payment_links?count=1');
  } else if (keysChanged && keyId && !secret) {
    throw new AppError(400, 'Add the Razorpay key secret too');
  }
  if (keysChanged || input.razorpay_webhook_secret !== undefined) updates.last_error = null;

  await db('whatsapp_payment_settings').where({ org_id: orgId }).update(updates);
  return getPaymentSettings(orgId);
}

// ─── Links ───

function present(row: any) {
  return { ...row, amount: Number(row.amount), amount_paid: Number(row.amount_paid), status: effectiveStatus(row) };
}

export async function listPaymentLinks(orgId: string, pagination: PaginationParams, filters: {
  status?: string; conversation_id?: string; search?: string;
}) {
  const base = db('whatsapp_payment_links as p')
    .leftJoin('users as u', 'u.id', 'p.created_by')
    .where('p.org_id', orgId);
  if (filters.conversation_id) base.where('p.conversation_id', filters.conversation_id);
  if (filters.status === 'expired') {
    base.where((b) => b.where('p.status', 'expired')
      .orWhere((o) => o.whereIn('p.status', ['created', 'partially_paid']).where('p.expires_at', '<=', new Date())));
  } else if (filters.status === 'created') {
    base.whereIn('p.status', ['created', 'partially_paid']).where((b) => b.whereNull('p.expires_at').orWhere('p.expires_at', '>', new Date()));
  } else if (filters.status) {
    base.where('p.status', filters.status);
  }
  if (filters.search) {
    const s = `%${filters.search}%`;
    base.where((b) => b.whereILike('p.description', s).orWhereILike('p.customer_name', s).orWhereILike('p.phone_e164', s).orWhereILike('p.code', s));
  }
  const [{ count }] = await base.clone().count('p.id as count');
  const rows = await base.select('p.*', db.raw("COALESCE(NULLIF(u.name, ''), u.email) as created_by_name"))
    .orderBy('p.created_at', 'desc').limit(pagination.per_page).offset(pagination.offset);
  return { data: rows.map(present), total: Number(count) };
}

export async function paymentStats(orgId: string, days = 30) {
  const since = new Date(Date.now() - days * 86400_000);
  const [row] = await db('whatsapp_payment_links').where({ org_id: orgId }).where('created_at', '>=', since)
    .select(
      db.raw('COUNT(*)::int as requested'),
      db.raw('COALESCE(SUM(amount), 0)::float as requested_amount'),
      db.raw("COUNT(*) FILTER (WHERE status = 'paid')::int as paid"),
      db.raw('COALESCE(SUM(amount_paid), 0)::float as collected'),
    );
  return { days, ...row };
}

async function getLink(orgId: string, id: string) {
  const row = await db('whatsapp_payment_links').where({ id, org_id: orgId }).first();
  if (!row) throw new AppError(404, 'Payment link not found');
  return row;
}

export async function createPaymentLink(orgId: string, userId: string | null, input: PaymentLinkInput) {
  const settings = await settingsRow(orgId);
  if (input.provider === 'upi' && !settings.upi_id) throw new AppError(400, 'Add your UPI ID first: WhatsApp → Payments → Settings.');

  // Who it's for, and whether we can message them right now — checked before any link exists
  let conversation: any = null;
  let account: any = null;
  let contact: any = null;
  if (input.conversation_id) {
    conversation = await db('whatsapp_conversations').where({ id: input.conversation_id, org_id: orgId }).first();
    if (!conversation) throw new AppError(404, 'Conversation not found');
    contact = conversation.contact_id ? await db('contacts').where({ id: conversation.contact_id }).first() : null;
    if (input.send) {
      account = await getAccountRow(orgId, conversation.account_id);
      if (account.status !== 'connected') throw new AppError(400, `WhatsApp number "${account.name}" is ${String(account.status).replace('_', ' ')}. Reconnect it first.`);
      if (contact?.whatsapp_opt_out) throw new AppError(400, 'This contact has opted out of WhatsApp messages');
      if (account.provider === 'meta_cloud' && !withinServiceWindow(conversation.last_inbound_at)) {
        throw new AppError(400, 'This customer has not messaged you in the last 24 hours, so Meta only allows a template. Copy the link and send it inside an approved template instead.');
      }
      await checkWhatsAppLimit(orgId, 1);
    }
  } else if (input.send) {
    throw new AppError(400, 'Pick a chat to send the link to, or create it without sending');
  }

  const customerName = [contact?.first_name, contact?.last_name].filter(Boolean).join(' ') || conversation?.profile_name || null;
  const phone = conversation?.phone_e164 ?? null;
  const code = paymentCode();
  // UPI pages default to 7 days so old links don't stay payable forever
  const expiresAt = linkExpiry(input.expires_in_hours ?? (input.provider === 'upi' ? 24 * 7 : undefined));
  if (input.provider === 'razorpay' && expiresAt && expiresAt.getTime() - Date.now() < 16 * 60_000) {
    throw new AppError(400, 'Razorpay links must stay open for at least 16 minutes');
  }

  let url: string;
  let providerLinkId: string | null = null;
  if (input.provider === 'razorpay') {
    const { keyId, secret } = await razorpayCreds(orgId);
    const created = await razorpay(keyId, secret, 'POST', '/payment_links', razorpayLinkBody({
      amount: input.amount, description: input.description, code, expiresAt,
      customer: { name: customerName, phone, email: contact?.email ?? null },
    }));
    url = created.short_url;
    providerLinkId = created.id;
  } else {
    url = payPageUrl(code);
  }

  const [link] = await db('whatsapp_payment_links').insert({
    org_id: orgId,
    provider: input.provider,
    code,
    provider_link_id: providerLinkId,
    url,
    amount: input.amount,
    currency: 'INR',
    description: input.description,
    account_id: conversation?.account_id ?? null,
    conversation_id: conversation?.id ?? null,
    contact_id: contact?.id ?? null,
    phone_e164: phone,
    customer_name: customerName,
    expires_at: expiresAt,
    created_by: userId,
  }).returning('*');

  const actor = await db('users').where({ id: userId }).first();
  let sendError: string | null = null;
  if (conversation) {
    await addEvent(orgId, conversation.id,
      `${userLabel(actor)} created a ${input.provider === 'razorpay' ? 'Razorpay' : 'UPI'} payment link for ${formatInr(input.amount)} (${input.description})`, userId);
  }
  if (conversation && input.send) {
    const template = input.message?.trim() || settings.request_message || DEFAULT_PAYMENT_MESSAGE;
    // If the message has no {{link}}, put the link on its own line at the end so it's never left out
    const withLink = /\{\{\s*link/.test(template) ? template : `${template}\n{{link}}`;
    try {
      const message = await queueOutbound({
        orgId, account, phoneE164: conversation.phone_e164, contact,
        body: fillPaymentMessage(withLink, { amount: input.amount, description: input.description, link: url }),
        sentBy: 'user', userId,
      });
      await db('whatsapp_payment_links').where('id', link.id).update({ message_id: message.id });
      if (userId) await claimOnReply(orgId, conversation.id, userId);
    } catch (err: any) {
      sendError = err.message || 'The message could not be queued';
    }
  }
  return { ...present(await getLink(orgId, link.id)), send_error: sendError };
}

/** Move a link to a new status. Only real changes do anything, so repeated webhooks are harmless. */
async function applyStatus(link: any, status: PaymentStatus, opts: {
  via: 'webhook' | 'manual' | 'refresh'; amountPaid?: number | null; paymentId?: string | null; userId?: string | null;
}) {
  if (link.status === 'paid' || link.status === status) return false;
  const updates: Record<string, unknown> = { status, updated_at: new Date() };
  if (status === 'paid' || status === 'partially_paid') {
    updates.amount_paid = opts.amountPaid ?? (status === 'paid' ? link.amount : link.amount_paid);
    if (opts.paymentId) updates.provider_payment_id = opts.paymentId;
  }
  if (status === 'paid') {
    updates.paid_at = new Date();
    updates.paid_via = opts.via;
    updates.marked_by = opts.via === 'manual' ? opts.userId ?? null : null;
  }
  const changed = await db('whatsapp_payment_links').where({ id: link.id }).whereNot('status', 'paid').update(updates);
  if (!changed) return false;
  if (status === 'paid') {
    // A bill with this link (payment reminders) is paid too, so its reminders stop
    await db('bills').where({ payment_link_id: link.id, status: 'open' })
      .update({ status: 'paid', paid_at: new Date(), paid_via: opts.via === 'manual' ? 'manual' : 'link', next_reminder_at: null, updated_at: new Date() });
    await onPaid({ ...link, ...updates }, opts);
  }
  else if (link.conversation_id && status === 'partially_paid') {
    await addEvent(link.org_id, link.conversation_id, `Part payment received: ${formatInr(Number(updates.amount_paid))} of ${formatInr(Number(link.amount))} (${link.description})`);
  }
  return true;
}

async function onPaid(link: any, opts: { via: string; userId?: string | null }) {
  if (!link.conversation_id) return;
  const amount = Number(link.amount_paid) || Number(link.amount);
  let line = `Payment of ${formatInr(amount)} received for ${link.description}`;
  if (opts.via === 'manual') {
    const user = opts.userId ? await db('users').where({ id: opts.userId }).first() : null;
    line = `${userLabel(user)} marked ${formatInr(amount)} as paid (${link.description})`;
  } else {
    line += link.provider === 'razorpay' ? ' (Razorpay)' : '';
  }
  await addEvent(link.org_id, link.conversation_id, line, opts.via === 'manual' ? opts.userId ?? null : null);

  // Thank-you message, if the business wrote one
  const settings = await db('whatsapp_payment_settings').where({ org_id: link.org_id }).first();
  const reply = (settings?.paid_reply ?? DEFAULT_PAID_REPLY).trim();
  if (!reply) return;
  const conversation = await db('whatsapp_conversations').where({ id: link.conversation_id }).first();
  if (!conversation) return;
  try {
    const account = await getAccountRow(link.org_id, conversation.account_id);
    if (account.status !== 'connected') throw new AppError(400, `the number "${account.name}" is not connected`);
    const contact = conversation.contact_id ? await db('contacts').where({ id: conversation.contact_id }).first() : null;
    await queueOutbound({
      orgId: link.org_id, account, phoneE164: conversation.phone_e164, contact,
      body: fillPaymentMessage(reply, { amount, description: link.description, link: link.url }),
      sentBy: 'system',
    });
  } catch (err: any) {
    const reason = /24 hours/.test(err.message || '') ? 'the customer has not messaged in the last 24 hours (Meta needs a template)' : err.message;
    await addEvent(link.org_id, link.conversation_id, `Thank-you message not sent: ${reason}`);
  }
}

export async function markPaid(orgId: string, id: string, userId: string) {
  const link = await getLink(orgId, id);
  if (link.status === 'paid') throw new AppError(400, 'This link is already paid');
  if (link.status === 'cancelled') throw new AppError(400, 'This link was cancelled');
  await applyStatus(link, 'paid', { via: 'manual', userId });
  return present(await getLink(orgId, id));
}

export async function cancelLink(orgId: string, id: string, userId: string) {
  const link = await getLink(orgId, id);
  if (link.status === 'paid') throw new AppError(400, 'This link is already paid');
  if (link.status === 'cancelled') return present(link);
  if (link.provider === 'razorpay' && link.provider_link_id && effectiveStatus(link) !== 'expired') {
    const { keyId, secret } = await razorpayCreds(orgId);
    await razorpay(keyId, secret, 'POST', `/payment_links/${encodeURIComponent(link.provider_link_id)}/cancel`);
  }
  await db('whatsapp_payment_links').where({ id }).update({ status: 'cancelled', updated_at: new Date() });
  if (link.conversation_id) {
    const user = await db('users').where({ id: userId }).first();
    await addEvent(orgId, link.conversation_id, `${userLabel(user)} cancelled the ${formatInr(Number(link.amount))} payment link (${link.description})`, userId);
  }
  return present(await getLink(orgId, id));
}

/** Ask Razorpay for the link's state (for when the webhook isn't set up or was missed). */
export async function refreshLink(orgId: string, id: string) {
  const link = await getLink(orgId, id);
  if (link.provider !== 'razorpay' || !link.provider_link_id) return present(link);
  const { keyId, secret } = await razorpayCreds(orgId);
  const remote = await razorpay(keyId, secret, 'GET', `/payment_links/${encodeURIComponent(link.provider_link_id)}`);
  const status = razorpayStatus(remote.status);
  if (status) {
    const paymentId = Array.isArray(remote.payments) && remote.payments.length ? remote.payments[remote.payments.length - 1]?.payment_id : null;
    await applyStatus(link, status, { via: 'refresh', amountPaid: typeof remote.amount_paid === 'number' ? remote.amount_paid / 100 : null, paymentId });
  }
  return present(await getLink(orgId, id));
}

// ─── Public ───

/** Razorpay webhook: verify, then apply. Returns the HTTP status to answer with. */
export async function handleRazorpayWebhook(token: string, rawBody: Buffer | undefined, signature: string | undefined, body: any): Promise<number> {
  const settings = await db('whatsapp_payment_settings').where({ webhook_token: token }).first();
  if (!settings) return 404;
  const secret = decrypt(settings.razorpay_webhook_secret_encrypted);
  if (!verifyRazorpaySignature(rawBody, signature, secret)) {
    await db('whatsapp_payment_settings').where({ org_id: settings.org_id }).update({
      last_webhook_at: new Date(),
      last_error: secret
        ? 'A webhook from Razorpay was rejected: its secret does not match the webhook secret saved here.'
        : 'Razorpay sent a webhook, but no webhook secret is saved here. Paste the secret you set in Razorpay.',
    });
    return 401;
  }
  await db('whatsapp_payment_settings').where({ org_id: settings.org_id }).update({ last_webhook_at: new Date(), last_error: null });

  const event = parseRazorpayEvent(body);
  if (!event?.status) return 200; // some other Razorpay event
  const link = await db('whatsapp_payment_links')
    .where({ org_id: settings.org_id, provider: 'razorpay', provider_link_id: event.linkId }).first();
  if (!link) return 200; // a link made outside this app
  await applyStatus(link, event.status, { via: 'webhook', amountPaid: event.amountPaid, paymentId: event.paymentId });
  return 200;
}

/** What the public /pay/:code page shows. UPI links only; Razorpay links have their own page. */
export async function getPublicPayment(code: string) {
  const link = await db('whatsapp_payment_links as p')
    .join('organizations as o', 'o.id', 'p.org_id')
    .where('p.code', code)
    .select('p.*', 'o.name as org_name')
    .first();
  if (!link) return null;
  const status = effectiveStatus(link);
  if (link.provider !== 'upi') return { provider: link.provider, status, redirect_url: link.url };
  const settings = await db('whatsapp_payment_settings').where({ org_id: link.org_id }).first();
  const payee = settings?.upi_payee_name || link.org_name || 'Merchant';
  const payable = status === 'created' && !!settings?.upi_id;
  return {
    provider: 'upi',
    status,
    business: link.org_name,
    payee,
    upi_id: settings?.upi_id ?? null,
    amount: Number(link.amount),
    amount_label: formatInr(Number(link.amount)),
    description: link.description,
    reference: link.code,
    expires_at: link.expires_at,
    upi_uri: payable ? upiUri({ vpa: settings.upi_id, payee, amount: Number(link.amount), note: link.description, ref: link.code }) : null,
  };
}
