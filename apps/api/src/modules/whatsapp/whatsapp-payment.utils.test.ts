import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import {
  effectiveStatus, fillPaymentMessage, linkExpiry, parseRazorpayEvent, paymentCode, razorpayLinkBody, razorpayStatus,
  toPaise, upiUri, verifyRazorpaySignature,
} from './whatsapp-payment.utils.js';
import { paymentLinkSchema, paymentSettingsSchema, savedReplySchema } from './whatsapp.schema.js';
import { renderMessage } from './whatsapp.utils.js';

describe('payment codes and amounts', () => {
  it('makes 10-character codes without look-alike characters', () => {
    for (let i = 0; i < 50; i++) {
      const code = paymentCode();
      expect(code).toMatch(/^[A-Za-z0-9]{10}$/);
      expect(code).not.toMatch(/[0O1lI]/);
    }
  });

  it('converts rupees to paise without float drift', () => {
    expect(toPaise(499.99)).toBe(49999);
    expect(toPaise(0.1 + 0.2)).toBe(30);
    expect(toPaise(1250)).toBe(125000);
  });
});

describe('fillPaymentMessage', () => {
  it('fills payment placeholders and leaves contact ones for renderMessage', () => {
    const filled = fillPaymentMessage('Hi {{first_name|there}}, pay {{amount}} for {{ description }}: {{link}}',
      { amount: 1499, description: 'Kurta', link: 'https://rzp.io/i/abc' });
    expect(filled).toBe('Hi {{first_name|there}}, pay ₹1,499 for Kurta: https://rzp.io/i/abc');
    expect(renderMessage(filled, { first_name: 'Asha' })).toBe('Hi Asha, pay ₹1,499 for Kurta: https://rzp.io/i/abc');
    expect(renderMessage(filled, {})).toBe('Hi there, pay ₹1,499 for Kurta: https://rzp.io/i/abc');
  });

  it('shows paise when there are any', () => {
    expect(fillPaymentMessage('{{amount}}', { amount: 99.5, description: '', link: '' })).toBe('₹99.50');
  });
});

describe('upiUri', () => {
  it('builds an NPCI deep link with two-decimal amount and %20 spaces', () => {
    const uri = upiUri({ vpa: 'shop@okaxis', payee: 'Asha Stores', amount: 250, note: 'Order 12', ref: 'AbCdEfGhJk' });
    expect(uri.startsWith('upi://pay?')).toBe(true);
    const params = new URLSearchParams(uri.slice('upi://pay?'.length));
    expect(params.get('pa')).toBe('shop@okaxis');
    expect(params.get('pn')).toBe('Asha Stores');
    expect(params.get('am')).toBe('250.00');
    expect(params.get('cu')).toBe('INR');
    expect(params.get('tr')).toBe('AbCdEfGhJk');
    expect(uri).not.toContain('+');
  });
});

describe('effectiveStatus', () => {
  const now = new Date('2026-12-09T10:00:00Z');
  it('treats an unpaid link past its expiry as expired', () => {
    expect(effectiveStatus({ status: 'created', expires_at: '2026-12-09T09:59:00Z' }, now)).toBe('expired');
    expect(effectiveStatus({ status: 'created', expires_at: '2026-12-10T00:00:00Z' }, now)).toBe('created');
    expect(effectiveStatus({ status: 'created', expires_at: null }, now)).toBe('created');
  });
  it('never turns a paid or cancelled link into expired', () => {
    expect(effectiveStatus({ status: 'paid', expires_at: '2026-01-01T00:00:00Z' }, now)).toBe('paid');
    expect(effectiveStatus({ status: 'cancelled', expires_at: '2026-01-01T00:00:00Z' }, now)).toBe('cancelled');
  });
});

describe('razorpayLinkBody', () => {
  it('sends paise, our reference, no Razorpay SMS/email, and expire_by in seconds', () => {
    const expiresAt = new Date('2026-12-10T10:00:00Z');
    const body = razorpayLinkBody({ amount: 499.5, description: 'Order', code: 'AbCdEfGhJk', expiresAt, customer: { name: 'Asha', phone: '+919876543210', email: null } });
    expect(body).toMatchObject({
      amount: 49950, currency: 'INR', reference_id: 'AbCdEfGhJk', notify: { sms: false, email: false },
      customer: { name: 'Asha', contact: '+919876543210' }, expire_by: Math.floor(expiresAt.getTime() / 1000),
    });
    expect((body as any).customer.email).toBeUndefined();
  });
  it('leaves out customer and expiry when there are none', () => {
    const body = razorpayLinkBody({ amount: 10, description: 'x', code: 'c', expiresAt: null, customer: {} });
    expect(body).not.toHaveProperty('customer');
    expect(body).not.toHaveProperty('expire_by');
  });
});

describe('Razorpay webhooks', () => {
  const secret = 'whsec-test';
  const raw = Buffer.from(JSON.stringify({ event: 'payment_link.paid' }));
  const sig = crypto.createHmac('sha256', secret).update(raw).digest('hex');

  it('accepts the right hex signature only', () => {
    expect(verifyRazorpaySignature(raw, sig, secret)).toBe(true);
    expect(verifyRazorpaySignature(raw, sig.toUpperCase(), secret)).toBe(true);
    expect(verifyRazorpaySignature(raw, sig, 'other')).toBe(false);
    expect(verifyRazorpaySignature(raw, 'not-hex', secret)).toBe(false);
    expect(verifyRazorpaySignature(raw, sig.slice(2), secret)).toBe(false);
    expect(verifyRazorpaySignature(raw, sig, null)).toBe(false);
    expect(verifyRazorpaySignature(undefined, sig, secret)).toBe(false);
  });

  it('reads a payment_link.paid event', () => {
    const event = parseRazorpayEvent({
      event: 'payment_link.paid',
      payload: {
        payment_link: { entity: { id: 'plink_1', status: 'paid', amount_paid: 149900, reference_id: 'AbCdEfGhJk' } },
        payment: { entity: { id: 'pay_9' } },
      },
    });
    expect(event).toEqual({ event: 'payment_link.paid', linkId: 'plink_1', status: 'paid', amountPaid: 1499, paymentId: 'pay_9', referenceId: 'AbCdEfGhJk' });
  });

  it('maps expired/cancelled and ignores other events', () => {
    expect(parseRazorpayEvent({ event: 'payment_link.expired', payload: { payment_link: { entity: { id: 'plink_2', status: 'expired' } } } })?.status).toBe('expired');
    expect(parseRazorpayEvent({ event: 'payment_link.cancelled', payload: { payment_link: { entity: { id: 'plink_3' } } } })?.status).toBe('cancelled');
    expect(parseRazorpayEvent({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1' } } } })).toBeNull();
    expect(parseRazorpayEvent(null)).toBeNull();
  });

  it('maps link statuses from the API', () => {
    expect(razorpayStatus('paid')).toBe('paid');
    expect(razorpayStatus('weird')).toBeNull();
  });
});

describe('schemas', () => {
  it('cleans saved reply shortcuts', () => {
    expect(savedReplySchema.parse({ shortcut: '/Price-List', body: 'x' }).shortcut).toBe('price-list');
    expect(() => savedReplySchema.parse({ shortcut: 'two words', body: 'x' })).toThrow();
  });

  it('checks UPI IDs and Razorpay key ids', () => {
    expect(paymentSettingsSchema.parse({ upi_id: 'shop.name@okaxis' }).upi_id).toBe('shop.name@okaxis');
    expect(paymentSettingsSchema.parse({ upi_id: '' }).upi_id).toBeNull();
    expect(() => paymentSettingsSchema.parse({ upi_id: 'not a upi' })).toThrow();
    expect(() => paymentSettingsSchema.parse({ razorpay_key_id: 'abc' })).toThrow();
    expect(paymentSettingsSchema.parse({ razorpay_key_id: 'rzp_test_AbC123' }).razorpay_key_id).toBe('rzp_test_AbC123');
  });

  it('needs at least ₹1 and defaults to sending', () => {
    expect(() => paymentLinkSchema.parse({ provider: 'upi', amount: 0.5, description: 'x' })).toThrow();
    expect(paymentLinkSchema.parse({ provider: 'upi', amount: '250', description: 'x' })).toMatchObject({ amount: 250, send: true });
  });

  it('computes expiry from hours', () => {
    const now = new Date('2026-12-09T10:00:00Z');
    expect(linkExpiry(24, now)?.toISOString()).toBe('2026-12-10T10:00:00.000Z');
    expect(linkExpiry(undefined, now)).toBeNull();
  });
});
