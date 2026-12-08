import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import {
  codReplyIntent, formatMoney, isCodGateway, isRecentOrder, itemsSummary, nextReminderAt, normalizeShopifyDomain, normalizeSiteUrl,
  parseShopifyCheckout, parseShopifyOrder, parseWooOrder, storeMessageVars, verifyStoreSignature, wooIsPlaced, wooIsUnpaid,
} from './whatsapp-store.utils.js';

describe('itemsSummary', () => {
  it('lists items with quantities', () => {
    expect(itemsSummary([{ title: 'Blue T-shirt', quantity: 2 }, { name: 'Cap', quantity: 1 }])).toBe('2 × Blue T-shirt, Cap');
  });
  it('cuts long lists with a count', () => {
    const items = Array.from({ length: 30 }, (_, i) => ({ title: `Product number ${i}`, quantity: 1 }));
    const text = itemsSummary(items);
    expect(text.length).toBeLessThan(200);
    expect(text).toMatch(/and \d+ more$/);
  });
  it('handles junk', () => {
    expect(itemsSummary(null)).toBe('');
    expect(itemsSummary([{}])).toBe('');
  });
});

describe('isCodGateway', () => {
  it('recognises COD gateway names', () => {
    expect(isCodGateway('Cash on Delivery (COD)')).toBe(true);
    expect(isCodGateway('COD')).toBe(true);
    expect(isCodGateway('cash on delivery')).toBe(true);
    expect(isCodGateway('Razorpay')).toBe(false);
    expect(isCodGateway('Codepay')).toBe(false);
    expect(isCodGateway(null)).toBe(false);
  });
});

describe('parseShopifyOrder', () => {
  const order = {
    id: 5512345, name: '#1042', order_number: 1042, phone: null, email: 'a@b.com',
    total_price: '1299.00', currency: 'INR', financial_status: 'pending',
    payment_gateway_names: ['Cash on Delivery (COD)'], checkout_token: 'tok123',
    shipping_address: { first_name: 'Asha', last_name: 'Rao', phone: '98765 43210' },
    line_items: [{ title: 'Kurta', quantity: 1 }],
  };
  it('reads the COD order', () => {
    const o = parseShopifyOrder(order);
    expect(o).toMatchObject({
      external_id: '5512345', order_number: '#1042', phone: '98765 43210', first_name: 'Asha', total: 1299,
      currency: 'INR', is_cod: true, checkout_ref: 'tok123', items: 'Kurta', payment_method: 'Cash on Delivery (COD)',
    });
  });
  it('prepaid orders are not COD', () => {
    expect(parseShopifyOrder({ ...order, payment_gateway_names: ['Razorpay'] }).is_cod).toBe(false);
  });
});

describe('parseShopifyCheckout', () => {
  it('reads the recovery link and completion', () => {
    const c = parseShopifyCheckout({
      token: 'ck_1', phone: '+919876543210', total_price: '499.00', presentment_currency: 'INR',
      abandoned_checkout_url: 'https://shop/recover', completed_at: null, line_items: [{ title: 'Mug', quantity: 2 }],
    });
    expect(c).toMatchObject({ external_id: 'ck_1', phone: '+919876543210', total: 499, recover_url: 'https://shop/recover', completed: false, items: '2 × Mug' });
    expect(parseShopifyCheckout({ token: 'x', completed_at: '2026-12-08T10:00:00Z' }).completed).toBe(true);
  });
});

describe('parseWooOrder', () => {
  const base = {
    id: 77, number: '77', status: 'processing', currency: 'INR', total: '850.00', payment_method: 'cod',
    payment_method_title: 'Cash on delivery', billing: { first_name: 'Ravi', phone: '9123456780', email: 'r@x.in' },
    line_items: [{ name: 'Saree', quantity: 1 }], payment_url: 'https://shop/pay/77',
  };
  it('reads a COD order', () => {
    const o = parseWooOrder(base);
    expect(o).toMatchObject({ external_id: '77', is_cod: true, phone: '9123456780', first_name: 'Ravi', total: 850 });
    expect(wooIsUnpaid(o)).toBe(false);
    expect(wooIsPlaced(o)).toBe(true);
  });
  it('an unpaid online order is a cart to chase', () => {
    const o = parseWooOrder({ ...base, status: 'pending', payment_method: 'razorpay', payment_method_title: 'Razorpay' });
    expect(o.is_cod).toBe(false);
    expect(wooIsUnpaid(o)).toBe(true);
    expect(o.payment_url).toBe('https://shop/pay/77');
  });
});

describe('isRecentOrder', () => {
  const now = new Date('2026-12-08T12:00:00Z');
  it('reads WooCommerce GMT dates and Shopify offsets', () => {
    expect(isRecentOrder(parseWooOrder({ id: 1, date_created_gmt: '2026-12-08T10:00:00' }), now)).toBe(true);
    expect(isRecentOrder(parseWooOrder({ id: 1, date_created_gmt: '2026-11-01T10:00:00' }), now)).toBe(false);
    expect(isRecentOrder(parseShopifyOrder({ id: 1, created_at: '2026-12-08T15:30:00+05:30' }), now)).toBe(true);
  });
  it('an order without a date is not treated as recent', () => {
    expect(isRecentOrder(parseWooOrder({ id: 1 }), now)).toBe(false);
  });
});

describe('codReplyIntent', () => {
  const buttons = ['Confirm order', 'Cancel order'];
  it('reads button taps and numbers', () => {
    expect(codReplyIntent('Confirm order', buttons)).toBe('confirm');
    expect(codReplyIntent('2', buttons)).toBe('cancel');
    expect(codReplyIntent('1.', buttons)).toBe('confirm');
  });
  it('reads plain words in English and Hindi', () => {
    expect(codReplyIntent('Yes', buttons)).toBe('confirm');
    expect(codReplyIntent('haan ji', buttons)).toBe('confirm');
    expect(codReplyIntent('हाँ', buttons)).toBe('confirm');
    expect(codReplyIntent('nahi', buttons)).toBe('cancel');
    expect(codReplyIntent('please cancel', buttons)).toBe('cancel');
    expect(codReplyIntent("don't cancel", buttons)).toBe(null);
    expect(codReplyIntent('cancel it', buttons)).toBe('cancel');
  });
  it('does not read "no problem" as a cancel', () => {
    expect(codReplyIntent('no problem, send it', buttons)).toBe(null);
  });
  it('leaves STOP to the opt-out handling', () => {
    expect(codReplyIntent('STOP', buttons)).toBe(null);
    expect(codReplyIntent('unsubscribe', buttons)).toBe(null);
  });
  it('ignores questions', () => {
    expect(codReplyIntent('When will it arrive?', buttons)).toBe(null);
    expect(codReplyIntent(null, buttons)).toBe(null);
  });
  it('uses the template order: first quick reply confirms, second cancels', () => {
    expect(codReplyIntent('Haan, bhejo', ['Haan, bhejo', 'Nahi chahiye'])).toBe('confirm');
    expect(codReplyIntent('Nahi chahiye', ['Haan, bhejo', 'Nahi chahiye'])).toBe('cancel');
  });
});

describe('nextReminderAt', () => {
  const at = new Date('2026-12-08T10:00:00Z');
  const steps = [{ delay_minutes: 60 }, { delay_minutes: 1440 }];
  it('counts each step from the last activity', () => {
    expect(nextReminderAt(steps, 0, at)?.toISOString()).toBe('2026-12-08T11:00:00.000Z');
    expect(nextReminderAt(steps, 1, at)?.toISOString()).toBe('2026-12-09T10:00:00.000Z');
    expect(nextReminderAt(steps, 2, at)).toBe(null);
  });
});

describe('verifyStoreSignature', () => {
  const body = Buffer.from('{"id":1}');
  const sig = crypto.createHmac('sha256', 'shh').update(body).digest('base64');
  it('accepts the right signature only', () => {
    expect(verifyStoreSignature(body, sig, 'shh')).toBe(true);
    expect(verifyStoreSignature(body, sig, 'other')).toBe(false);
    expect(verifyStoreSignature(body, 'bad', 'shh')).toBe(false);
    expect(verifyStoreSignature(undefined, sig, 'shh')).toBe(false);
    expect(verifyStoreSignature(body, sig, null)).toBe(false);
  });
});

describe('formatting', () => {
  it('formats rupees', () => {
    expect(formatMoney(1299, 'INR')).toBe('₹1,299');
    expect(formatMoney(12.5, 'INR')).toBe('₹12.50');
    expect(formatMoney(null, 'INR')).toBe('');
    expect(formatMoney(10, 'RUPEES')).toBe('RUPEES 10');
  });
  it('builds message variables', () => {
    expect(storeMessageVars({ first_name: 'Asha', order_number: '#1042', total: 1299, currency: 'INR', items: 'Kurta' }, 'Shop'))
      .toMatchObject({ first_name: 'Asha', order_number: '#1042', order_total: '₹1,299', items: 'Kurta', store_name: 'Shop' });
  });
  it('normalises store addresses', () => {
    expect(normalizeShopifyDomain('MyStore')).toBe('mystore.myshopify.com');
    expect(normalizeShopifyDomain('https://mystore.myshopify.com/admin')).toBe('mystore.myshopify.com');
    expect(normalizeSiteUrl('shop.com/')).toBe('https://shop.com');
  });
});
