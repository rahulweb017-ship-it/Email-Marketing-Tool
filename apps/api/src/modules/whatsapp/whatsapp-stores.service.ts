// Shopify / WooCommerce stores connected by webhook.
//  - COD orders: ask the customer on WhatsApp to confirm or cancel, remind once, write the answer back to the store.
//  - Abandoned carts: Shopify checkouts that weren't completed, and WooCommerce orders left unpaid, get up to
//    three reminders with the link to finish the purchase. A later order marks the cart purchased / recovered.
// Webhooks are verified in whatsapp-stores.public.ts and processed here in the worker (whatsapp-store queue).
import crypto from 'crypto';
import { db } from '../../config/database.js';
import { env } from '../../config/env.js';
import { whatsappStoreQueue } from '../../config/queue.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { normalizeEmail } from '../../shared/utils/email-validator.js';
import { toE164 } from '../../shared/utils/phone.js';
import { safeQueueAdd } from '../../shared/utils/queue-helper.js';
import { decryptString, encryptString } from '../../shared/utils/crypto.js';
import { checkContactLimit } from '../usage/usage.service.js';
import { getAccountRow } from './whatsapp.shared.js';
import { queueOutbound } from './whatsapp-messages.service.js';
import { storeSettingsSchema, type StoreInput, type StoreSettings } from './whatsapp.schema.js';
import {
  STORE_SECRET_SALT, codReplyIntent, nextReminderAt, normalizeShopifyDomain, normalizeSiteUrl, parseShopifyCheckout, parseShopifyOrder,
  isRecentOrder, parseWooOrder, storeMessageVars, wooIsPlaced, wooIsUnpaid, type StoreCheckoutData, type StoreOrderData,
} from './whatsapp-store.utils.js';

const STORE_SALT = STORE_SECRET_SALT;
/** Ask, then give up on a COD order this long after the last message */
const COD_GIVE_UP_MS = 24 * 60 * 60 * 1000;
/** Never remind the same shopper about two carts within this window */
const CART_REMINDER_GAP_MS = 12 * 60 * 60 * 1000;
/** A reminder that comes due while another is still recent waits at least this long */
const MIN_REMINDER_SPACING_MS = 30 * 60 * 1000;
/** Carts older than this aren't chased any more (e.g. the number was disconnected for days) */
const CART_MAX_AGE_MS = 8 * 24 * 60 * 60 * 1000;
const TICK_BATCH = 50;

export function storeWebhookUrl(token: string): string {
  return `${env.PUBLIC_BASE_URL}/webhooks/store/${token}`;
}

export function storeSettings(row: { settings: unknown }): StoreSettings {
  const raw = typeof row.settings === 'string' ? JSON.parse(row.settings || '{}') : (row.settings || {});
  const parsed = storeSettingsSchema.safeParse(raw);
  return parsed.success ? parsed.data : storeSettingsSchema.parse({});
}

const decrypt = (value: string | null): string | null => {
  if (!value) return null;
  try { return decryptString(value, STORE_SALT); } catch { return null; }
};
const encrypt = (value: string) => encryptString(value, STORE_SALT);

function present(row: any) {
  const { webhook_secret_encrypted, api_credentials_encrypted, ...rest } = row;
  return {
    ...rest,
    settings: storeSettings(row),
    webhook_url: storeWebhookUrl(row.token),
    has_webhook_secret: !!webhook_secret_encrypted,
    has_api_credentials: !!api_credentials_encrypted,
    // WooCommerce: we made this secret, and the merchant pastes it into the store's webhook form
    webhook_secret: row.platform === 'woocommerce' ? decrypt(webhook_secret_encrypted) : null,
    stat_recovered_value: Number(row.stat_recovered_value || 0),
  };
}

// ─── CRUD ───

export async function listStores(orgId: string) {
  const rows = await db('whatsapp_stores as s')
    .leftJoin('whatsapp_accounts as a', 'a.id', 's.account_id')
    .where('s.org_id', orgId)
    .select('s.*', 'a.name as account_name', 'a.phone_e164 as account_phone', 'a.provider as account_provider', 'a.status as account_status')
    .orderBy('s.created_at', 'desc');
  return rows.map(present);
}

async function getStoreRow(orgId: string, id: string) {
  const row = await db('whatsapp_stores').where({ id, org_id: orgId }).first();
  if (!row) throw new AppError(404, 'Store not found');
  return row;
}

export async function getStore(orgId: string, id: string) {
  await getStoreRow(orgId, id);
  return (await listStores(orgId)).find((s) => s.id === id);
}

async function validate(orgId: string, input: Partial<StoreInput>) {
  if (input.account_id) await getAccountRow(orgId, input.account_id);
  const templateIds = [
    input.settings?.cod.template_id,
    ...(input.settings?.cart.steps || []).map((s) => s.template_id),
  ].filter((id): id is string => !!id);
  if (templateIds.length) {
    const found = await db('whatsapp_templates').where('org_id', orgId).whereIn('id', templateIds).pluck('id');
    if (found.length < new Set(templateIds).size) throw new AppError(404, 'Template not found');
  }
}

function credentialsFor(platform: string, apiKey?: string, apiSecret?: string): string | null {
  if (!apiKey) return null;
  if (platform === 'woocommerce') {
    if (!apiSecret) throw new AppError(400, 'Add both the WooCommerce consumer key and consumer secret');
    return encrypt(`${apiKey}:${apiSecret}`);
  }
  return encrypt(apiKey);
}

function shopUrlFor(platform: string, url: string): string {
  return platform === 'shopify' ? normalizeShopifyDomain(url) : normalizeSiteUrl(url);
}

export async function createStore(orgId: string, input: StoreInput) {
  await validate(orgId, input);
  const secret = input.platform === 'woocommerce' ? crypto.randomBytes(24).toString('base64url') : (input.webhook_secret || null);
  const [row] = await db('whatsapp_stores').insert({
    org_id: orgId,
    platform: input.platform,
    name: input.name,
    shop_url: shopUrlFor(input.platform, input.shop_url),
    account_id: input.account_id,
    token: crypto.randomBytes(16).toString('hex'),
    webhook_secret_encrypted: secret ? encrypt(secret) : null,
    api_credentials_encrypted: credentialsFor(input.platform, input.api_key, input.api_secret),
    settings: JSON.stringify(input.settings),
    is_active: input.is_active,
  }).returning('id');
  return getStore(orgId, row.id);
}

/** Secrets: left out = keep, empty string = remove, a value = replace. */
export async function updateStore(orgId: string, id: string, input: Partial<Omit<StoreInput, 'platform'>>) {
  const row = await getStoreRow(orgId, id);
  await validate(orgId, input);
  const updates: Record<string, unknown> = { updated_at: new Date() };
  if (input.name !== undefined) updates.name = input.name;
  if (input.shop_url !== undefined) updates.shop_url = shopUrlFor(row.platform, input.shop_url);
  if (input.account_id !== undefined) updates.account_id = input.account_id;
  if (input.is_active !== undefined) updates.is_active = input.is_active;
  if (input.settings !== undefined) updates.settings = JSON.stringify(input.settings);
  if (input.webhook_secret !== undefined && row.platform === 'shopify') {
    updates.webhook_secret_encrypted = input.webhook_secret ? encrypt(input.webhook_secret) : null;
  }
  if (input.api_key !== undefined) updates.api_credentials_encrypted = credentialsFor(row.platform, input.api_key, input.api_secret);
  await db('whatsapp_stores').where('id', id).update(updates);
  return getStore(orgId, id);
}

export async function deleteStore(orgId: string, id: string) {
  await getStoreRow(orgId, id);
  await db('whatsapp_stores').where('id', id).delete();
}

export async function storeActivity(orgId: string, id: string) {
  await getStoreRow(orgId, id);
  const [orders, carts] = await Promise.all([
    db('whatsapp_store_orders').where({ org_id: orgId, store_id: id }).orderBy('created_at', 'desc').limit(50),
    db('whatsapp_store_carts').where({ org_id: orgId, store_id: id }).orderBy('created_at', 'desc').limit(50),
  ]);
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return {
    orders: orders.map((o) => ({ ...o, total: num(o.total) })),
    carts: carts.map((c) => ({ ...c, total: num(c.total) })),
  };
}

// ─── Sending ───

interface StoreMessage {
  body: string;
  buttons?: string[];
  template_id?: string | null;
  variable_mapping?: Record<string, string>;
}

/**
 * Queue one store message. Meta numbers send the chosen template (outside the 24-hour window nothing else is
 * allowed); QR numbers send the text, with buttons as a numbered list. Order details ride along on the
 * contact so {{order_number}} etc. work in the text and in template variables.
 */
async function sendStoreMessage(store: any, account: any, phone: string, contact: any | null, vars: Record<string, string>,
  msg: StoreMessage, sentBy: 'store' | 'cart', enforceWindow = true) {
  const filled = Object.fromEntries(Object.entries(vars).filter(([, v]) => v));
  const recipient = { ...(contact || {}), ...filled, id: contact?.id, whatsapp_opt_out: contact?.whatsapp_opt_out };
  const useTemplate = account.provider === 'meta_cloud' && !!msg.template_id;
  return queueOutbound({
    orgId: store.org_id,
    account,
    phoneE164: phone,
    contact: recipient,
    body: useTemplate ? null : msg.body,
    templateId: useTemplate ? msg.template_id : null,
    variableMapping: msg.variable_mapping || {},
    buttons: useTemplate ? null : msg.buttons,
    sentBy,
    enforceWindow,
  });
}

async function usableAccount(store: any): Promise<{ account: any | null; problem: string | null }> {
  if (!store.account_id) return { account: null, problem: 'No WhatsApp number is chosen for this store' };
  const account = await db('whatsapp_accounts').where({ id: store.account_id, org_id: store.org_id }).first();
  if (!account) return { account: null, problem: 'The WhatsApp number was removed' };
  if (account.status !== 'connected') return { account, problem: `The WhatsApp number is ${String(account.status).replace('_', ' ')}` };
  return { account, problem: null };
}

/** Find the shopper's contact by phone (or email), or create one. Returns null if the contact limit is reached. */
async function findOrCreateContact(store: any, phone: string, data: { first_name: string | null; last_name: string | null; email: string | null }) {
  const orgId = store.org_id;
  const byPhone = await db('contacts').where({ org_id: orgId, phone_e164: phone }).first();
  if (byPhone) return byPhone;
  const emailNormalized = data.email ? normalizeEmail(data.email) : null;
  if (emailNormalized) {
    const byEmail = await db('contacts').where({ org_id: orgId, email_normalized: emailNormalized }).first();
    if (byEmail) {
      if (!byEmail.phone_e164) {
        await db('contacts').where('id', byEmail.id).update({ phone: byEmail.phone || phone, phone_e164: phone, updated_at: new Date() });
        return { ...byEmail, phone_e164: phone };
      }
      // Same email, another phone: message this phone without merging the two
      return null;
    }
  }
  try {
    await checkContactLimit(orgId);
    const [contact] = await db('contacts').insert({
      org_id: orgId,
      email: data.email,
      email_normalized: emailNormalized,
      first_name: data.first_name,
      last_name: data.last_name,
      phone,
      phone_e164: phone,
      source: store.platform,
      preferences_token: crypto.randomBytes(32).toString('hex'),
    }).returning('*');
    return contact;
  } catch (err: any) {
    console.warn(`[wa-store] ${store.id}: contact not created: ${err.message}`);
    return null;
  }
}

const splitName = (name: string | null) => {
  const [first, ...rest] = String(name || '').trim().split(/\s+/);
  return { first_name: first || null, last_name: rest.join(' ') || null };
};

// ─── COD confirmation ───

function codMessage(settings: StoreSettings): StoreMessage {
  return {
    body: settings.cod.message,
    buttons: [settings.cod.confirm_label, settings.cod.cancel_label],
    template_id: settings.cod.template_id,
    variable_mapping: settings.cod.variable_mapping,
  };
}

function orderVars(store: any, order: any) {
  const name = splitName(order.customer_name);
  return storeMessageVars({
    ...name, order_number: order.order_number, total: order.total === null ? null : Number(order.total), currency: order.currency,
    items: order.items, payment_method: order.payment_method,
  }, store.name);
}

async function handleCodOrder(store: any, order: StoreOrderData, isTest = false) {
  const settings = storeSettings(store);
  if (!settings.cod.enabled && !isTest) return;

  const name = [order.first_name, order.last_name].filter(Boolean).join(' ') || null;
  const [row] = await db('whatsapp_store_orders').insert({
    org_id: store.org_id,
    store_id: store.id,
    external_id: order.external_id,
    order_number: order.order_number,
    is_test: isTest,
    customer_name: name,
    total: order.total,
    currency: order.currency,
    items: order.items,
    payment_method: order.payment_method,
    cod_status: 'pending',
  }).onConflict(['store_id', 'external_id']).ignore().returning('*');
  if (!row) return null; // already handled (webhooks repeat)

  const notSent = async (note: string) => {
    await db('whatsapp_store_orders').where('id', row.id).update({ cod_status: 'not_sent', note, updated_at: new Date() });
    return { ...row, cod_status: 'not_sent', note };
  };

  const phone = toE164(order.phone, settings.default_country);
  if (!phone) return notSent(order.phone ? `"${order.phone}" is not a valid phone number` : 'The order has no phone number');
  await db('whatsapp_store_orders').where('id', row.id).update({ phone_e164: phone });

  const { account, problem } = await usableAccount(store);
  if (problem) return notSent(problem);

  const contact = isTest ? null : await findOrCreateContact(store, phone, order);
  if (contact) await db('whatsapp_store_orders').where('id', row.id).update({ contact_id: contact.id });
  if (contact?.whatsapp_opt_out) return notSent('The customer opted out of WhatsApp messages');

  try {
    const message = await sendStoreMessage(store, account, phone, contact, orderVars(store, { ...row, customer_name: name }), codMessage(settings), 'store');
    const reminderMs = settings.cod.reminder_after_hours * 3_600_000;
    const updates = {
      message_id: message.id,
      conversation_id: message.conversation_id,
      next_action_at: new Date(Date.now() + (reminderMs || COD_GIVE_UP_MS)),
      updated_at: new Date(),
    };
    await db('whatsapp_store_orders').where('id', row.id).update(updates);
    if (!isTest) await db('whatsapp_stores').where('id', store.id).increment('stat_cod_sent', 1);
    return { ...row, ...updates, phone_e164: phone };
  } catch (err: any) {
    return notSent(err.message || 'Could not queue the message');
  }
}

/** A reply in a chat with a COD order waiting for an answer. Returns true when the reply was the answer. */
export async function handleStoreReply(account: any, conversation: any, body: string | null): Promise<boolean> {
  if (!body) return false;
  const order = await db('whatsapp_store_orders')
    .where({ conversation_id: conversation.id, cod_status: 'pending' })
    .orderBy('created_at', 'desc').first();
  if (!order) return false;
  const asked = order.message_id ? await db('whatsapp_messages').where('id', order.message_id).first() : null;
  const buttons: string[] = (typeof asked?.buttons === 'string' ? JSON.parse(asked.buttons) : asked?.buttons) || [];
  const intent = codReplyIntent(body, buttons);
  if (!intent) return false; // a question: leave it to the chatbot, the AI or the team

  const status = intent === 'confirm' ? 'confirmed' : 'cancelled';
  const claimed = await db('whatsapp_store_orders').where({ id: order.id, cod_status: 'pending' })
    .update({ cod_status: status, responded_at: new Date(), next_action_at: null, updated_at: new Date() });
  if (!claimed) return true;

  const store = await db('whatsapp_stores').where('id', order.store_id).first();
  if (!store) return true;
  if (!order.is_test) await db('whatsapp_stores').where('id', store.id).increment(intent === 'confirm' ? 'stat_cod_confirmed' : 'stat_cod_cancelled', 1);

  const settings = storeSettings(store);
  const replyText = intent === 'confirm' ? settings.cod.confirmed_reply : settings.cod.cancelled_reply;
  if (replyText.trim()) {
    const contact = order.contact_id ? await db('contacts').where('id', order.contact_id).first() : null;
    // They just wrote to us, so a free-form reply is allowed on Meta too
    await sendStoreMessage(store, account, conversation.phone_e164, contact, orderVars(store, order), { body: replyText }, 'store')
      .catch((err) => console.error(`[wa-store] reply for order ${order.id}: ${err.message}`));
  }
  await queueOrderSync(order.id, status);
  return true;
}

// ─── Abandoned carts ───

async function upsertCart(store: any, cart: StoreCheckoutData) {
  const settings = storeSettings(store);
  if (cart.completed) return markPurchased(store, cart.external_id, cart.total);

  const existing = await db('whatsapp_store_carts').where({ store_id: store.id, external_id: cart.external_id }).first();
  if (existing && ['purchased', 'recovered'].includes(existing.status)) return;
  if (!existing && !settings.cart.enabled) return;

  const now = new Date();
  const phone = toE164(cart.phone, settings.default_country);
  const skip = !phone ? (cart.phone ? `"${cart.phone}" is not a valid phone number` : 'No phone number')
    : !cart.recover_url ? 'No link to finish the purchase'
      : (cart.total ?? 0) < settings.cart.min_total ? 'Below the minimum cart value'
        : null;
  const fields = {
    phone_e164: phone,
    email: cart.email,
    customer_name: [cart.first_name, cart.last_name].filter(Boolean).join(' ') || null,
    total: cart.total,
    currency: cart.currency,
    items: cart.items,
    recover_url: cart.recover_url,
    last_activity_at: now,
    updated_at: now,
  };

  if (!existing) {
    await db('whatsapp_store_carts').insert({
      org_id: store.org_id,
      store_id: store.id,
      external_id: cart.external_id,
      ...fields,
      status: skip ? 'skipped' : 'open',
      skip_reason: skip,
      next_reminder_at: skip ? null : nextReminderAt(settings.cart.steps, 0, now),
    }).onConflict(['store_id', 'external_id']).merge(fields);
    return;
  }
  // Still shopping: the first reminder's clock restarts from their latest activity
  const schedule = existing.reminders_sent === 0
    ? { status: skip ? 'skipped' : 'open', skip_reason: skip, next_reminder_at: skip ? null : nextReminderAt(settings.cart.steps, 0, now) }
    : {};
  await db('whatsapp_store_carts').where('id', existing.id).update({ ...fields, ...schedule });
}

async function markPurchased(store: any, externalId: string, total: number | null) {
  const cart = await db('whatsapp_store_carts')
    .where({ store_id: store.id, external_id: externalId })
    .whereIn('status', ['open', 'reminded', 'skipped'])
    .first();
  if (!cart) return;
  const recovered = cart.reminders_sent > 0;
  const updated = await db('whatsapp_store_carts').where({ id: cart.id }).whereIn('status', ['open', 'reminded', 'skipped'])
    .update({ status: recovered ? 'recovered' : 'purchased', purchased_at: new Date(), next_reminder_at: null, updated_at: new Date() });
  if (updated && recovered) {
    await db('whatsapp_stores').where('id', store.id).increment({
      stat_cart_recovered: 1,
      stat_recovered_value: Number(total ?? cart.total ?? 0),
    });
  }
}

async function sendCartReminder(store: any, cart: any) {
  const settings = storeSettings(store);
  const step = settings.cart.steps[cart.reminders_sent];
  const stop = (status: string, reason: string | null) => db('whatsapp_store_carts').where('id', cart.id)
    .update({ status, skip_reason: reason, next_reminder_at: null, updated_at: new Date() });

  if (!step || !store.is_active || !settings.cart.enabled) return stop(cart.reminders_sent ? 'reminded' : 'open', null);
  if (Date.now() - new Date(cart.created_at).getTime() > CART_MAX_AGE_MS) return stop(cart.reminders_sent ? 'reminded' : 'skipped', cart.reminders_sent ? null : 'Too old to remind');

  const { account, problem } = await usableAccount(store);
  if (problem) return stop(cart.reminders_sent ? 'reminded' : 'skipped', problem);

  // One shopper, one reminder thread: don't chase two carts in the same half-day
  const recent = await db('whatsapp_store_carts')
    .where({ store_id: store.id, phone_e164: cart.phone_e164 })
    .whereNot('id', cart.id)
    .where('reminders_sent', '>', 0)
    .where('updated_at', '>', new Date(Date.now() - CART_REMINDER_GAP_MS))
    .first();
  if (recent && cart.reminders_sent === 0) return stop('skipped', 'Already reminded about another cart');

  const name = splitName(cart.customer_name);
  const contact = await findOrCreateContact(store, cart.phone_e164, { ...name, email: cart.email });
  if (contact?.whatsapp_opt_out) return stop(cart.reminders_sent ? 'reminded' : 'skipped', 'The customer opted out of WhatsApp messages');

  const vars = storeMessageVars({ ...name, total: cart.total === null ? null : Number(cart.total), currency: cart.currency, items: cart.items, recover_url: cart.recover_url }, store.name);
  try {
    const message = await sendStoreMessage(store, account, cart.phone_e164, contact, vars,
      { body: step.message, template_id: step.template_id, variable_mapping: step.variable_mapping }, 'cart');
    const sent = cart.reminders_sent + 1;
    const due = nextReminderAt(settings.cart.steps, sent, new Date(cart.last_activity_at || cart.created_at));
    await db('whatsapp_store_carts').where('id', cart.id).update({
      status: 'reminded',
      skip_reason: null,
      reminders_sent: sent,
      last_message_id: message.id,
      contact_id: contact?.id ?? cart.contact_id ?? null,
      next_reminder_at: due ? new Date(Math.max(due.getTime(), Date.now() + MIN_REMINDER_SPACING_MS)) : null,
      updated_at: new Date(),
    });
    await db('whatsapp_stores').where('id', store.id).increment('stat_cart_reminded', 1);
  } catch (err: any) {
    await stop(cart.reminders_sent ? 'reminded' : 'skipped', err.message || 'Could not queue the reminder');
  }
}

// ─── Webhook processing (worker) ───

async function handleCancelledInStore(store: any, externalId: string) {
  await db('whatsapp_store_orders').where({ store_id: store.id, external_id: externalId, cod_status: 'pending' })
    .update({ cod_status: 'cancelled', note: 'Cancelled in the store', next_action_at: null, updated_at: new Date() });
}

export async function processStoreWebhook(storeId: string, topic: string, payload: any) {
  const store = await db('whatsapp_stores').where('id', storeId).first();
  if (!store || !store.is_active) return;
  await db('whatsapp_stores').where('id', store.id).update({ last_event_at: new Date(), last_error: null });

  if (store.platform === 'shopify') {
    if (topic === 'orders/create') {
      const order = parseShopifyOrder(payload);
      if (order.checkout_ref) await markPurchased(store, order.checkout_ref, order.total);
      if (order.is_cod) await handleCodOrder(store, order);
    } else if (topic === 'checkouts/create' || topic === 'checkouts/update') {
      await upsertCart(store, parseShopifyCheckout(payload));
    } else if (topic === 'orders/cancelled') {
      await handleCancelledInStore(store, String(payload?.id ?? ''));
    }
    return;
  }

  if (topic === 'order.created' || topic === 'order.updated') {
    const order = parseWooOrder(payload);
    const cartId = `order-${order.external_id}`;
    const fresh = isRecentOrder(order);
    if (wooIsUnpaid(order)) {
      if (!fresh) return;
      await upsertCart(store, {
        external_id: cartId, phone: order.phone, email: order.email, first_name: order.first_name, last_name: order.last_name,
        total: order.total, currency: order.currency, items: order.items, recover_url: order.payment_url, completed: false,
      });
    } else if (wooIsPlaced(order)) {
      await markPurchased(store, cartId, order.total);
      if (order.is_cod && fresh) await handleCodOrder(store, order);
    } else if (order.status === 'cancelled') {
      await handleCancelledInStore(store, order.external_id);
    }
  }
}

/** Every minute: COD reminders and give-ups, and due cart reminders. Rows are claimed so overlapping runs don't double-send. */
export async function runStoreTick() {
  const orders = await db.raw(`
    UPDATE whatsapp_store_orders SET next_action_at = NULL, updated_at = now()
    WHERE id IN (
      SELECT id FROM whatsapp_store_orders
      WHERE cod_status = 'pending' AND next_action_at <= now()
      ORDER BY next_action_at LIMIT ? FOR UPDATE SKIP LOCKED
    ) RETURNING *`, [TICK_BATCH]);
  for (const order of orders.rows) {
    await codFollowUp(order).catch((err) => console.error(`[wa-store] COD follow-up ${order.id}: ${err.message}`));
  }

  const carts = await db.raw(`
    UPDATE whatsapp_store_carts SET next_reminder_at = NULL
    WHERE id IN (
      SELECT id FROM whatsapp_store_carts
      WHERE status IN ('open', 'reminded') AND next_reminder_at <= now()
      ORDER BY next_reminder_at LIMIT ? FOR UPDATE SKIP LOCKED
    ) RETURNING *`, [TICK_BATCH]);
  for (const cart of carts.rows) {
    const store = await db('whatsapp_stores').where('id', cart.store_id).first();
    if (!store) continue;
    await sendCartReminder(store, cart).catch((err) => console.error(`[wa-store] cart ${cart.id}: ${err.message}`));
  }
  return { orders: orders.rows.length, carts: carts.rows.length };
}

async function codFollowUp(order: any) {
  const store = await db('whatsapp_stores').where('id', order.store_id).first();
  if (!store) return;
  const settings = storeSettings(store);
  const giveUp = async () => {
    const done = await db('whatsapp_store_orders').where({ id: order.id, cod_status: 'pending' })
      .update({ cod_status: 'no_response', updated_at: new Date() });
    if (done) await queueOrderSync(order.id, 'no_response');
  };

  if (order.reminded_at || !settings.cod.reminder_after_hours || !store.is_active) return giveUp();
  const { account, problem } = await usableAccount(store);
  if (problem || !order.phone_e164) return giveUp();
  const contact = order.contact_id ? await db('contacts').where('id', order.contact_id).first() : null;
  try {
    await sendStoreMessage(store, account, order.phone_e164, contact, orderVars(store, order), codMessage(settings), 'store');
    await db('whatsapp_store_orders').where('id', order.id)
      .update({ reminded_at: new Date(), next_action_at: new Date(Date.now() + COD_GIVE_UP_MS), updated_at: new Date() });
  } catch (err: any) {
    await db('whatsapp_store_orders').where('id', order.id).update({ note: `Reminder not sent: ${err.message}` });
    await giveUp();
  }
}

// ─── Writing the answer back to the store ───

type SyncAction = 'confirmed' | 'cancelled' | 'no_response';

async function queueOrderSync(orderId: string, action: SyncAction) {
  await safeQueueAdd(whatsappStoreQueue, 'sync', { order_id: orderId, action }, {
    jobId: `store-sync-${orderId}-${action}`, attempts: 4, backoff: { type: 'exponential', delay: 30_000 },
    removeOnComplete: 1000, removeOnFail: 1000,
  });
}

const SHOPIFY_TAGS: Record<SyncAction, string> = { confirmed: 'COD confirmed', cancelled: 'COD cancelled', no_response: 'COD no response' };
const WOO_NOTES: Record<SyncAction, string> = {
  confirmed: 'The customer confirmed this cash-on-delivery order on WhatsApp.',
  cancelled: 'The customer cancelled this cash-on-delivery order on WhatsApp.',
  no_response: 'The customer did not answer the WhatsApp request to confirm this cash-on-delivery order.',
};

async function storeFetch(url: string, init: RequestInit) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} from the store: ${text.slice(0, 200) || res.statusText}`);
  return text ? JSON.parse(text) : null;
}

export async function syncOrderToStore(orderId: string, action: SyncAction) {
  const order = await db('whatsapp_store_orders').where('id', orderId).first();
  if (!order || order.is_test) return;
  const store = await db('whatsapp_stores').where('id', order.store_id).first();
  if (!store) return;
  const settings = storeSettings(store);
  const cancel = action === 'cancelled' && settings.cod.cancel_in_store;
  if (!settings.cod.update_store && !cancel) return;
  const creds = decrypt(store.api_credentials_encrypted);
  if (!creds) return;

  try {
    if (store.platform === 'shopify') {
      const base = `https://${store.shop_url}/admin/api/2025-01`;
      const headers = { 'X-Shopify-Access-Token': creds, 'Content-Type': 'application/json' };
      if (settings.cod.update_store) {
        const current = await storeFetch(`${base}/orders/${order.external_id}.json?fields=id,tags`, { headers });
        const tags = String(current?.order?.tags || '').split(',').map((t) => t.trim()).filter(Boolean)
          .filter((t) => !Object.values(SHOPIFY_TAGS).includes(t));
        await storeFetch(`${base}/orders/${order.external_id}.json`, {
          method: 'PUT', headers, body: JSON.stringify({ order: { id: Number(order.external_id), tags: [...tags, SHOPIFY_TAGS[action]].join(', ') } }),
        });
      }
      if (cancel) {
        await storeFetch(`${base}/orders/${order.external_id}/cancel.json`, { method: 'POST', headers, body: JSON.stringify({ reason: 'customer', email: false }) });
      }
    } else {
      const base = `${store.shop_url}/wp-json/wc/v3/orders/${order.external_id}`;
      const headers = { Authorization: `Basic ${Buffer.from(creds).toString('base64')}`, 'Content-Type': 'application/json' };
      if (settings.cod.update_store) {
        await storeFetch(`${base}/notes`, { method: 'POST', headers, body: JSON.stringify({ note: WOO_NOTES[action], customer_note: false }) });
      }
      if (cancel) await storeFetch(base, { method: 'PUT', headers, body: JSON.stringify({ status: 'cancelled' }) });
    }
    await db('whatsapp_store_orders').where('id', order.id).update({ sync_status: 'ok', sync_error: null, updated_at: new Date() });
  } catch (err: any) {
    const message = err?.name === 'TimeoutError' ? 'The store did not answer in time' : (err?.message || 'Update failed');
    await db('whatsapp_store_orders').where('id', order.id).update({ sync_status: 'failed', sync_error: message.slice(0, 500), updated_at: new Date() });
    throw err; // retried by the queue
  }
}

// ─── Test messages ───

/** Send the COD question (a real, answerable test order) or the first cart reminder to a phone, with sample details. */
export async function sendStoreTest(orgId: string, storeId: string, input: { phone: string; kind: 'cod' | 'cart' }) {
  const store = await getStoreRow(orgId, storeId);
  const settings = storeSettings(store);
  const phone = toE164(input.phone, settings.default_country);
  if (!phone) throw new AppError(400, 'Enter a valid phone number');
  const { account, problem } = await usableAccount(store);
  if (problem) throw new AppError(400, problem);

  if (input.kind === 'cod') {
    const order = await handleCodOrder(store, {
      external_id: `test-${Date.now()}`, order_number: '#TEST', phone, email: null, first_name: 'Test', last_name: null,
      total: 999, currency: 'INR', items: 'Sample product', payment_method: 'Cash on Delivery', is_cod: true,
      status: null, checkout_ref: null, payment_url: null, created_at: new Date(),
    }, true);
    if (order?.cod_status === 'not_sent') throw new AppError(400, order.note || 'Not sent');
    return { sent: true };
  }
  const step = settings.cart.steps[0];
  const vars = storeMessageVars({ first_name: 'Test', total: 999, currency: 'INR', items: 'Sample product', recover_url: store.platform === 'shopify' ? `https://${store.shop_url}` : store.shop_url }, store.name);
  // A test goes out now, not in the paced bulk queue
  await sendStoreMessage(store, account, phone, null, vars, { body: step.message, template_id: step.template_id, variable_mapping: step.variable_mapping }, 'store');
  return { sent: true };
}
