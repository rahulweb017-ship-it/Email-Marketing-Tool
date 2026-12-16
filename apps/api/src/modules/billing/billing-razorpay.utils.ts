// Pure Razorpay helpers for plan payments: signatures and webhook reading. Unit tested.
import crypto from 'crypto';

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/** Checkout success: Razorpay signs `order_id|payment_id` with the key secret (hex HMAC-SHA256). */
export function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string, keySecret: string): boolean {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  const expected = crypto.createHmac('sha256', keySecret).update(`${orderId}|${paymentId}`).digest('hex');
  return safeEqual(expected, signature);
}

/** Webhook: hex HMAC-SHA256 of the raw body with the webhook secret, in X-Razorpay-Signature. */
export function verifyWebhookSignature(rawBody: Buffer | undefined, signature: string | undefined, secret: string): boolean {
  if (!rawBody || !signature || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return safeEqual(expected, signature);
}

/** The paid order in a webhook (`payment.captured` or `order.paid`), or null for anything else. */
export function paidOrderFromWebhook(body: any): { orderId: string; paymentId: string | null; amountPaise: number } | null {
  if (!['payment.captured', 'order.paid'].includes(body?.event)) return null;
  const payment = body?.payload?.payment?.entity;
  const order = body?.payload?.order?.entity;
  const orderId = order?.id || payment?.order_id;
  if (!orderId) return null;
  return { orderId, paymentId: payment?.id ?? null, amountPaise: Number(order?.amount_paid ?? payment?.amount ?? 0) };
}

export const toPaise = (rupees: number) => Math.round(rupees * 100);
