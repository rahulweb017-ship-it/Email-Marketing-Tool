import { z } from 'zod';
import { VOICE_LANGUAGE_CODES } from './voice.utils.js';

const language = z.enum(VOICE_LANGUAGE_CODES as [string, ...string[]]);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');
const phone = z.string().min(5).max(30);

export const createAccountSchema = z.discriminatedUnion('provider', [
  z.object({
    provider: z.literal('plivo'),
    name: z.string().min(1).max(255),
    credentials: z.object({ auth_id: z.string().min(5).max(100), auth_token: z.string().min(5).max(200) }),
  }),
  z.object({
    provider: z.literal('twilio'),
    name: z.string().min(1).max(255),
    credentials: z.object({ account_sid: z.string().min(5).max(100), auth_token: z.string().min(5).max(200) }),
  }),
]);

export const numberSchema = z.object({
  account_id: z.string().uuid(),
  phone: phone,
  label: z.string().max(255).optional().nullable(),
  caller_id_type: z.enum(['regular', '140', '160']).default('regular'),
  inbound_agent_id: z.string().uuid().optional().nullable(),
  is_active: z.boolean().optional(),
});
export const updateNumberSchema = numberSchema.omit({ account_id: true, phone: true }).partial();

const extractionField = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, 'Use lowercase letters, numbers and _'),
  label: z.string().min(1).max(100),
  description: z.string().max(300).optional(),
});

/** A WhatsApp message the agent may send during the call. Meta numbers need an approved template. */
const whatsappMessage = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, 'Use lowercase letters, numbers and _'),
  label: z.string().min(1).max(100),
  when: z.string().max(300).default(''),
  body: z.string().max(2000).nullable().default(null),
  template_id: z.string().uuid().nullable().default(null),
  media_url: z.string().url().max(1000).nullable().default(null),
}).refine((m) => m.body?.trim() || m.template_id || m.media_url, { message: 'Each WhatsApp message needs text, a template or an attachment' });

const whatsappMessages = z.array(whatsappMessage).max(10)
  .refine((list) => new Set(list.map((m) => m.key)).size === list.length, { message: 'WhatsApp message names must be different' });

export const agentSchema = z.object({
  name: z.string().min(1).max(255),
  agent_name: z.string().min(1).max(100).default('Priya'),
  goal: z.string().max(2000).default(''),
  greeting: z.string().max(500).default(''),
  instructions: z.string().max(8000).default(''),
  knowledge: z.string().max(30000).default(''),
  default_language: language.default('hi-IN'),
  languages: z.array(language).min(1).max(5).default(['hi-IN', 'en-IN']),
  voices: z.record(z.string().max(60)).default({}),
  pace: z.number().min(0.5).max(2).default(1),
  max_duration_s: z.number().int().min(30).max(1800).default(300),
  transfer_number: phone.optional().nullable(),
  extraction_fields: z.array(extractionField).max(15).default([]),
  whatsapp_account_id: z.string().uuid().nullable().default(null),
  whatsapp_messages: whatsappMessages.default([]),
  is_active: z.boolean().optional(),
}).refine((a) => a.languages.includes(a.default_language), { message: 'The default language must be one of the agent languages', path: ['default_language'] });

export const updateAgentSchema = z.object({
  name: z.string().min(1).max(255),
  agent_name: z.string().min(1).max(100),
  goal: z.string().max(2000),
  greeting: z.string().max(500),
  instructions: z.string().max(8000),
  knowledge: z.string().max(30000),
  default_language: language,
  languages: z.array(language).min(1).max(5),
  voices: z.record(z.string().max(60)),
  pace: z.number().min(0.5).max(2),
  max_duration_s: z.number().int().min(30).max(1800),
  transfer_number: phone.nullable(),
  extraction_fields: z.array(extractionField).max(15),
  whatsapp_account_id: z.string().uuid().nullable(),
  whatsapp_messages: whatsappMessages,
  is_active: z.boolean(),
}).partial();

export const browserTestSchema = z.object({
  /** Optional: the tester's own WhatsApp number, so in-call WhatsApp messages really arrive. */
  phone: phone.optional().nullable(),
});

export const previewVoiceSchema = z.object({
  language,
  speaker: z.string().min(1).max(60),
  text: z.string().min(1).max(300).optional(),
  pace: z.number().min(0.5).max(2).optional(),
});

export const startCallSchema = z.object({
  agent_id: z.string().uuid(),
  number_id: z.string().uuid(),
  to: phone.optional(),
  contact_id: z.string().uuid().optional(),
}).refine((c) => c.to || c.contact_id, { message: 'Give a phone number or a contact', path: ['to'] });

export const campaignSchema = z.object({
  name: z.string().min(1).max(255),
  agent_id: z.string().uuid(),
  number_id: z.string().uuid(),
  list_ids: z.array(z.string().uuid()).min(1),
  call_type: z.enum(['transactional', 'promotional']).default('transactional'),
  require_consent: z.boolean().default(true),
  window_start: hhmm.default('09:00'),
  window_end: hhmm.default('21:00'),
  max_concurrent: z.number().int().min(1).max(50).default(2),
  max_attempts: z.number().int().min(1).max(5).default(2),
  retry_delay_min: z.number().int().min(5).max(1440).default(60),
});
export const updateCampaignSchema = campaignSchema.partial();

export const startCampaignSchema = z.object({ schedule_at: z.string().datetime().optional() });

export type AgentInput = z.infer<typeof agentSchema>;
export type AgentWhatsAppMessage = z.infer<typeof whatsappMessage>;
export type CampaignInput = z.infer<typeof campaignSchema>;
export type NumberInput = z.infer<typeof numberSchema>;
