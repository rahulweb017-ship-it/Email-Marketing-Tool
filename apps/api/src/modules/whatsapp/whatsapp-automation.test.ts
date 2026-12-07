import { describe, expect, it } from 'vitest';
import { whatsappStepConfigError } from './whatsapp.utils.js';

const qr = { provider: 'web_qr' };
const meta = { provider: 'meta_cloud' };
const metaTemplate = { source: 'meta', status: 'APPROVED' };
const localTemplate = { source: 'local' };

describe('whatsappStepConfigError', () => {
  it('needs a number', () => {
    expect(whatsappStepConfigError({ body: 'Hi' }, qr)).toMatch(/WhatsApp number/);
  });

  it('needs a message, template or attachment', () => {
    expect(whatsappStepConfigError({ account_id: 'a', body: '   ' }, qr)).toMatch(/message/);
    expect(whatsappStepConfigError({ account_id: 'a', body: 'Hi {{first_name}}' }, qr)).toBeNull();
    expect(whatsappStepConfigError({ account_id: 'a', media: { type: 'document', url: 'https://x/y.pdf' } }, qr)).toBeNull();
    expect(whatsappStepConfigError({ account_id: 'a', template_id: 't' }, qr, localTemplate)).toBeNull();
  });

  it('requires an approved Meta template on Meta numbers', () => {
    expect(whatsappStepConfigError({ account_id: 'a', body: 'Hi' }, meta)).toMatch(/Meta template/);
    expect(whatsappStepConfigError({ account_id: 'a', template_id: 't' }, meta, localTemplate)).toMatch(/Meta template/);
    expect(whatsappStepConfigError({ account_id: 'a', template_id: 't' }, meta, metaTemplate)).toBeNull();
    expect(whatsappStepConfigError({ account_id: 'a', template_id: 't' }, meta, { source: 'meta', status: 'PENDING' }))
      .toMatch(/PENDING/);
  });

  it('accepts a config before the account is loaded (editor save of a QR step)', () => {
    expect(whatsappStepConfigError({ account_id: 'a', body: 'Hello' })).toBeNull();
  });
});
