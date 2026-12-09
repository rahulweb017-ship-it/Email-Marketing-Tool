import { z } from 'zod';
import { LEAD_STATUSES, TEMPERATURES } from './leads.utils.js';

const opt = (max: number) => z.string().trim().max(max).optional();

export const createLeadSchema = z.object({
  name: opt(255),
  email: z.string().trim().email().max(255).optional().or(z.literal('').transform(() => undefined)),
  phone: opt(40),
  company: opt(255),
  message: opt(5000),
  source_detail: opt(200),
});

const tagsSchema = z.array(z.string().trim().min(1).max(40)).max(20)
  .transform((tags) => [...new Set(tags.map((t) => t.toLowerCase()))]);

export const updateLeadSchema = z.object({
  status: z.enum(LEAD_STATUSES).optional(),
  temperature: z.enum(TEMPERATURES).nullable().optional(),
  value: z.coerce.number().min(0).max(1e11).nullable().optional(),
  lost_reason: z.string().trim().max(255).nullable().optional(),
  tags: tagsSchema.optional(),
  follow_up_at: z.coerce.date().nullable().optional(),
  follow_up_note: z.string().trim().max(500).nullable().optional(),
  notes: z.string().max(10000).nullable().optional(),
  assigned_to: z.string().uuid().nullable().optional(),
  name: opt(255),
  email: opt(255),
  phone: opt(40),
  company: opt(255),
}).refine((v) => v.status !== 'lost' || !!v.lost_reason?.trim(), { message: 'Say why the lead was lost', path: ['lost_reason'] });

/** Mark a person as a lead from a chat, a contact or a campaign row */
export const markLeadSchema = z.object({
  contact_id: z.string().uuid().optional(),
  conversation_id: z.string().uuid().optional(),
  temperature: z.enum(TEMPERATURES).optional(),
  status: z.enum(LEAD_STATUSES).optional(),
  value: z.coerce.number().min(0).max(1e11).nullable().optional(),
  note: z.string().trim().max(5000).optional(),
  follow_up_at: z.coerce.date().nullable().optional(),
  campaign_type: z.enum(['email', 'whatsapp']).optional(),
  campaign_id: z.string().uuid().optional(),
}).refine((v) => v.contact_id || v.conversation_id, { message: 'Pick a contact or a chat' })
  .refine((v) => !v.campaign_type === !v.campaign_id, { message: 'campaign_type and campaign_id go together' });

export const markCampaignSchema = z.object({
  campaign_type: z.enum(['email', 'whatsapp']),
  campaign_id: z.string().uuid(),
  /** clicked | opened (email) | replied | read | button:<label> (WhatsApp) */
  who: z.string().trim().min(1).max(80),
  temperature: z.enum(TEMPERATURES).default('warm'),
});

export const leadRulesSchema = z.object({
  wa_reply: z.boolean().default(false),
  wa_button: z.boolean().default(false),
  email_click: z.boolean().default(false),
  temperature: z.enum(TEMPERATURES).default('warm'),
  assign_to: z.string().uuid().nullable().default(null),
});
export type LeadRules = z.infer<typeof leadRulesSchema>;

export const noteSchema = z.object({ body: z.string().trim().min(1).max(5000) });
export const convertSchema = z.object({ list_ids: z.array(z.string().uuid()).max(20).optional() });
export const whatsappReplySchema = z.object({ body: z.string().trim().min(1).max(4096) });
