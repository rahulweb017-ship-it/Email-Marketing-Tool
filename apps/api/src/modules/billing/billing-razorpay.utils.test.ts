import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import { paidOrderFromWebhook, toPaise, verifyCheckoutSignature, verifyWebhookSignature } from './billing-razorpay.utils.js';

const secret = 'test_secret';
const hmac = (data: string | Buffer, key = secret) => crypto.createHmac('sha256', key).update(data).digest('hex');

describe('Razorpay plan payments', () => {
  it('accepts only a checkout signed with our secret', () => {
    const sig = hmac('order_1|pay_1');
    expect(verifyCheckoutSignature('order_1', 'pay_1', sig, secret)).toBe(true);
    expect(verifyCheckoutSignature('order_2', 'pay_1', sig, secret)).toBe(false);
    expect(verifyCheckoutSignature('order_1', 'pay_1', hmac('order_1|pay_1', 'other'), secret)).toBe(false);
    expect(verifyCheckoutSignature('order_1', 'pay_1', sig, '')).toBe(false);
    expect(verifyCheckoutSignature('order_1', 'pay_1', 'short', secret)).toBe(false);
  });

  it('checks the webhook body signature', () => {
    const body = Buffer.from('{"event":"order.paid"}');
    expect(verifyWebhookSignature(body, hmac(body), secret)).toBe(true);
    expect(verifyWebhookSignature(body, hmac(Buffer.from('{}')), secret)).toBe(false);
    expect(verifyWebhookSignature(undefined, 'x', secret)).toBe(false);
  });

  it('reads paid orders from webhooks', () => {
    expect(paidOrderFromWebhook({ event: 'order.paid', payload: { order: { entity: { id: 'order_1', amount_paid: 199900 } }, payment: { entity: { id: 'pay_1', order_id: 'order_1', amount: 199900 } } } }))
      .toEqual({ orderId: 'order_1', paymentId: 'pay_1', amountPaise: 199900 });
    expect(paidOrderFromWebhook({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_2', order_id: 'order_2', amount: 500 } } } }))
      .toEqual({ orderId: 'order_2', paymentId: 'pay_2', amountPaise: 500 });
    expect(paidOrderFromWebhook({ event: 'payment.failed', payload: {} })).toBeNull();
  });

  it('converts rupees to paise', () => {
    expect(toPaise(1999)).toBe(199900);
    expect(toPaise(19.99)).toBe(1999);
  });
});
