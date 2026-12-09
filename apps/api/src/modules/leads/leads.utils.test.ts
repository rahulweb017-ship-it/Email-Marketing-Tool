import { describe, expect, it } from 'vitest';
import {
  CLOSED_STATUSES, LEAD_STATUSES, OPEN_STATUSES, aiMayUpdateTemperature, followUpDue, isValidEmail, mapWebhookPayload,
  matchesLeadTrigger, parseAudienceWho, splitName, temperatureFor,
} from './leads.utils.js';
import { leadRulesSchema, markLeadSchema, updateLeadSchema } from './leads.schema.js';

describe('mapWebhookPayload', () => {
  it('maps common ad-platform field names', () => {
    const lead = mapWebhookPayload({
      full_name: 'Asha Rao', email_address: 'ASHA@Example.com', phone_number: '+91 98765 43210',
      campaign_name: 'Diwali leads', leadgen_id: 12345, source: 'Ads', comments: 'Need a quote',
    });
    expect(lead).toMatchObject({
      name: 'Asha Rao', email: 'asha@example.com', phone: '+91 98765 43210', source: 'ads',
      source_detail: 'Diwali leads', external_ref: '12345', message: 'Need a quote',
    });
  });

  it('joins first and last name and defaults the source to api', () => {
    expect(mapWebhookPayload({ first_name: 'Ravi', last_name: 'K' })).toMatchObject({ name: 'Ravi K', source: 'api' });
  });

  it('rejects unknown or manual sources', () => {
    expect(mapWebhookPayload({ source: 'manual' }).source).toBe('api');
    expect(mapWebhookPayload({ source: 'fax' }).source).toBe('api');
    expect(mapWebhookPayload({ source: 'social' }).source).toBe('social');
  });

  it('ignores non-object bodies and blank values', () => {
    expect(mapWebhookPayload(null)).toMatchObject({ source: 'api', name: undefined });
    expect(mapWebhookPayload({ email: '   ' }).email).toBeUndefined();
  });
});

describe('helpers', () => {
  it('splits names', () => {
    expect(splitName('Asha Rao Kumar')).toEqual({ first_name: 'Asha', last_name: 'Rao Kumar' });
    expect(splitName('Asha')).toEqual({ first_name: 'Asha', last_name: undefined });
    expect(splitName('')).toEqual({});
  });

  it('buckets scores', () => {
    expect(temperatureFor(85)).toBe('hot');
    expect(temperatureFor(40)).toBe('warm');
    expect(temperatureFor(10)).toBe('cold');
  });

  it('checks emails', () => {
    expect(isValidEmail('a@b.co')).toBe(true);
    expect(isValidEmail('nope')).toBe(false);
  });
});

describe('pipeline stages', () => {
  it('closes only won and lost, and every stage is either open or closed', () => {
    expect(CLOSED_STATUSES).toEqual(['won', 'lost']);
    expect([...OPEN_STATUSES, ...CLOSED_STATUSES].sort()).toEqual([...LEAD_STATUSES].sort());
  });
});

describe('aiMayUpdateTemperature', () => {
  it('keeps a temperature a person chose', () => {
    expect(aiMayUpdateTemperature('user')).toBe(false);
    expect(aiMayUpdateTemperature('ai')).toBe(true);
    expect(aiMayUpdateTemperature(null)).toBe(true);
  });
});

describe('followUpDue', () => {
  const now = new Date('2026-12-10T10:00:00Z');
  it('is due once the time has passed and nobody was reminded', () => {
    expect(followUpDue('2026-12-10T09:00:00Z', null, now)).toBe(true);
    expect(followUpDue('2026-12-10T11:00:00Z', null, now)).toBe(false);
    expect(followUpDue(null, null, now)).toBe(false);
  });
  it('reminds once per follow-up time', () => {
    expect(followUpDue('2026-12-10T09:00:00Z', '2026-12-10T09:05:00Z', now)).toBe(false);
    // Moved to a new time after the last reminder
    expect(followUpDue('2026-12-10T09:30:00Z', '2026-12-10T09:05:00Z', now)).toBe(true);
  });
});

describe('parseAudienceWho', () => {
  it('accepts the choices each campaign type has', () => {
    expect(parseAudienceWho('email', 'clicked')).toEqual({ kind: 'clicked' });
    expect(parseAudienceWho('email', 'opened')).toEqual({ kind: 'opened' });
    expect(parseAudienceWho('whatsapp', 'replied')).toEqual({ kind: 'replied' });
    expect(parseAudienceWho('whatsapp', 'read')).toEqual({ kind: 'read' });
    expect(parseAudienceWho('whatsapp', 'button: Yes, call me ')).toEqual({ kind: 'button', button: 'Yes, call me' });
  });
  it('rejects choices that do not apply', () => {
    expect(parseAudienceWho('email', 'replied')).toBeNull();
    expect(parseAudienceWho('email', 'button:Yes')).toBeNull();
    expect(parseAudienceWho('whatsapp', 'clicked')).toBeNull();
    expect(parseAudienceWho('whatsapp', 'button:')).toBeNull();
    expect(parseAudienceWho('whatsapp', 'anything')).toBeNull();
  });
});

describe('matchesLeadTrigger', () => {
  it('matches the event, and a stage rule without a stage matches any stage', () => {
    expect(matchesLeadTrigger({ event: 'created' }, { type: 'created' })).toBe(true);
    expect(matchesLeadTrigger({ event: 'hot' }, { type: 'created' })).toBe(false);
    expect(matchesLeadTrigger({ event: 'stage', stage: 'won' }, { type: 'stage', stage: 'won' })).toBe(true);
    expect(matchesLeadTrigger({ event: 'stage', stage: 'won' }, { type: 'stage', stage: 'lost' })).toBe(false);
    expect(matchesLeadTrigger({ event: 'stage' }, { type: 'stage', stage: 'negotiation' })).toBe(true);
    expect(matchesLeadTrigger(null, { type: 'hot' })).toBe(false);
  });
});

describe('lead schemas', () => {
  it('needs a reason to mark a lead lost', () => {
    expect(updateLeadSchema.safeParse({ status: 'lost' }).success).toBe(false);
    expect(updateLeadSchema.safeParse({ status: 'lost', lost_reason: 'Too expensive' }).success).toBe(true);
    expect(updateLeadSchema.safeParse({ status: 'qualified' }).success).toBe(false);
  });
  it('cleans tags', () => {
    expect(updateLeadSchema.parse({ tags: ['VIP', 'vip', ' Diwali '] }).tags).toEqual(['vip', 'diwali']);
  });
  it('marks from a chat or a contact, with campaign fields together', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    expect(markLeadSchema.safeParse({ temperature: 'hot' }).success).toBe(false);
    expect(markLeadSchema.safeParse({ contact_id: id, temperature: 'hot' }).success).toBe(true);
    expect(markLeadSchema.safeParse({ conversation_id: id, campaign_type: 'whatsapp' }).success).toBe(false);
    expect(markLeadSchema.safeParse({ conversation_id: id, campaign_type: 'whatsapp', campaign_id: id }).success).toBe(true);
  });
  it('has auto-capture rules off by default', () => {
    expect(leadRulesSchema.parse({})).toEqual({ wa_reply: false, wa_button: false, email_click: false, temperature: 'warm', assign_to: null });
  });
});
