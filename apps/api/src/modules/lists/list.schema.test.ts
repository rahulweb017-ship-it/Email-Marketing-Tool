import { describe, expect, it } from 'vitest';
import { createListSchema, updateListSchema } from './list.schema.js';

describe('list channels', () => {
  it('defaults new lists to email', () => {
    expect(createListSchema.parse({ name: 'Leads' }).channels).toEqual(['email']);
  });

  it('accepts WhatsApp and voice lists', () => {
    expect(createListSchema.parse({ name: 'Leads', channels: ['whatsapp', 'voice'] }).channels).toEqual(['whatsapp', 'voice']);
  });

  it('rejects unknown or empty channel sets', () => {
    expect(() => createListSchema.parse({ name: 'Leads', channels: ['sms'] })).toThrow();
    expect(() => createListSchema.parse({ name: 'Leads', channels: [] })).toThrow();
  });

  it('leaves channels alone on a partial update', () => {
    expect(updateListSchema.parse({ name: 'New name' }).channels).toBeUndefined();
  });
});
