// Razorpay checkout for Rabbit Growth plans and top-ups (paid to Softdeviser). The admin picks a plan,
// which makes a pending plan_request as before; "Pay now" makes a Razorpay order for exactly that
// amount. The plan starts when the checkout's signed callback, or Razorpay's webhook, confirms payment.
import { db } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { decrypt, encrypt } from '../sending/secret.js';
import { approveRequest } from './billing.service.js';
import { paidOrderFromWebhook, toPaise, verifyCheckoutSignature, verifyWebhookSignature } from './billing-razorpay.utils.js';

// ---------- Keys: set by the super admin (Payment settings), else from the server env ----------

interface Creds { keyId: string; keySecret: string; webhookSecret: string }
let cache: { at: number; creds: Creds } | null = null;
const SETTING = 'razorpay';
const dec = (v: unknown) => { try { return typeof v === 'string' && v ? decrypt(v) : ''; } catch { return ''; } };

export async function razorpayCreds(): Promise<Creds> {
  if (cache && Date.now() - cache.at < 60_000) return cache.creds;
  const row = await db('platform_settings').where('key', SETTING).first('value').catch(() => null);
  const v = row?.value || {};
  const creds = {
    keyId: v.key_id || env.RAZORPAY_KEY_ID,
    keySecret: dec(v.key_secret) || env.RAZORPAY_KEY_SECRET,
    webhookSecret: dec(v.webhook_secret) || env.RAZORPAY_WEBHOOK_SECRET,
  };
  cache = { at: Date.now(), creds };
  return creds;
}

export async function razorpayEnabled() {
  const c = await razorpayCreds();
  return !!(c.keyId && c.keySecret);
}

export const webhookUrl = () => `${env.APP_URL.replace(/\/+$/, '')}/webhooks/billing/razorpay`;

/** What the super admin sees: never the secrets themselves. */
export async function getRazorpaySettings() {
  const c = await razorpayCreds();
  return {
    key_id: c.keyId || null, has_key_secret: !!c.keySecret, has_webhook_secret: !!c.webhookSecret,
    live: c.keyId.startsWith('rzp_live_'), webhook_url: webhookUrl(),
  };
}

/** Save keys (blank secret = keep the current one). The keys are checked with Razorpay before saving. */
export async function saveRazorpaySettings(adminId: string, input: { key_id?: string; key_secret?: string; webhook_secret?: string }) {
  const keyId = String(input.key_id ?? '').trim();
  if (keyId && !/^rzp_(live|test)_[A-Za-z0-9]{8,40}$/.test(keyId)) throw new AppError(400, 'The Key ID should look like rzp_live_… or rzp_test_…');
  const row = await db('platform_settings').where('key', SETTING).first('value');
  const prev = row?.value || {};
  const value: Record<string, string> = { key_id: keyId };
  const secret = String(input.key_secret ?? '').trim();
  const hook = String(input.webhook_secret ?? '').trim();
  value.key_secret = secret ? encrypt(secret) : (keyId ? prev.key_secret || '' : '');
  value.webhook_secret = hook ? encrypt(hook) : (keyId ? prev.webhook_secret || '' : '');
  if (keyId && value.key_secret) {
    const res = await fetch('https://api.razorpay.com/v1/orders?count=1', {
      headers: { Authorization: `Basic ${Buffer.from(`${keyId}:${dec(value.key_secret)}`).toString('base64')}` },
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    if (!res) throw new AppError(502, 'Could not reach Razorpay to check the keys. Try again.');
    if (res.status === 401) throw new AppError(400, 'Razorpay did not accept this Key ID and Secret');
  }
  await db('platform_settings').insert({ key: SETTING, value: JSON.stringify(value), updated_by: adminId, updated_at: new Date() })
    .onConflict('key').merge();
  cache = null;
  return getRazorpaySettings();
}

async function razorpay(method: 'GET' | 'POST', path: string, body?: unknown) {
  const c = await razorpayCreds();
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${c.keyId}:${c.keySecret}`).toString('base64')}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new AppError(502, `Razorpay: ${data?.error?.description || `error ${res.status}`}`);
  return data;
}

/** Make (or reuse) the Razorpay order for a pending request and return what the checkout needs. */
export async function startCheckout(orgId: string, userId: string, requestId: string) {
  if (!(await razorpayEnabled())) throw new AppError(400, 'Online payment is not available yet. Please pay by UPI or bank transfer.');
  const req = await db('plan_requests').where({ id: requestId, org_id: orgId }).first();
  if (!req) throw new AppError(404, 'Request not found');
  if (req.status !== 'pending') throw new AppError(400, `This request is already ${req.status}`);
  const amount = toPaise(Number(req.amount));
  let orderId = req.razorpay_order_id as string | null;
  if (orderId) {
    const order = await razorpay('GET', `/orders/${orderId}`).catch(() => null);
    if (!order || order.amount !== amount || order.status === 'paid') orderId = null;
  }
  if (!orderId) {
    const order = await razorpay('POST', '/orders', {
      amount, currency: 'INR', receipt: `RG-${req.id.slice(0, 8).toUpperCase()}`,
      notes: { request_id: req.id, org_id: orgId, kind: req.kind },
    });
    orderId = order.id as string;
    await db('plan_requests').where('id', req.id).update({ razorpay_order_id: orderId, updated_at: new Date() });
  }
  const [org, user] = await Promise.all([
    db('organizations').where('id', orgId).first('name'),
    db('users').where('id', userId).first('name', 'email'),
  ]);
  return {
    key_id: (await razorpayCreds()).keyId, order_id: orderId, amount, currency: 'INR',
    name: 'Rabbit Growth', description: req.kind === 'topup' ? 'Top-up pack' : 'Plan payment',
    prefill: { name: user?.name || '', email: user?.email || '' }, notes: { organization: org?.name || '' },
  };
}

/** Mark the request paid and start the plan. Safe to call more than once for the same order. */
async function settle(orderId: string, paymentId: string | null) {
  const req = await db('plan_requests').where('razorpay_order_id', orderId).first();
  if (!req) return null;
  if (req.status === 'pending') {
    await db('plan_requests').where('id', req.id).update({ razorpay_payment_id: paymentId, paid_via: 'razorpay', paid_marked_at: new Date() });
    try {
      await approveRequest(null, req.id, { payment_ref: paymentId ? `Razorpay ${paymentId}` : 'Razorpay', admin_note: 'Paid online (Razorpay)' });
    } catch (err) {
      if (!(err instanceof AppError && err.statusCode === 409)) throw err;
    }
  }
  return db('plan_requests').where('id', req.id).first();
}

/** The checkout's success callback, checked with the key secret. */
export async function confirmCheckout(orgId: string, input: { razorpay_order_id?: string; razorpay_payment_id?: string; razorpay_signature?: string }) {
  const { razorpay_order_id: orderId = '', razorpay_payment_id: paymentId = '', razorpay_signature: sig = '' } = input;
  if (!verifyCheckoutSignature(orderId, paymentId, sig, (await razorpayCreds()).keySecret)) throw new AppError(400, 'The payment could not be verified');
  const req = await db('plan_requests').where({ razorpay_order_id: orderId, org_id: orgId }).first();
  if (!req) throw new AppError(404, 'Request not found');
  const done = await settle(orderId, paymentId);
  return { status: done?.status ?? req.status };
}

/** Razorpay's webhook (payment.captured / order.paid): settles payments whose browser closed early. */
export async function handleWebhook(rawBody: Buffer | undefined, signature: string | undefined, body: any) {
  const { webhookSecret } = await razorpayCreds();
  if (!webhookSecret) throw new AppError(404, 'Not configured');
  if (!verifyWebhookSignature(rawBody, signature, webhookSecret)) throw new AppError(401, 'Bad signature');
  const paid = paidOrderFromWebhook(body);
  if (!paid) return;
  const req = await db('plan_requests').where('razorpay_order_id', paid.orderId).first('amount');
  if (!req) return;
  if (paid.amountPaise && paid.amountPaise < toPaise(Number(req.amount))) return; // part payment: leave it for a person
  await settle(paid.orderId, paid.paymentId);
}
