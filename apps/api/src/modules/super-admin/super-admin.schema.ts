import { z } from 'zod';

export const createTenantSchema = z.object({
  org_name: z.string().min(2).max(100),
  admin_email: z.string().email(),
  admin_name: z.string().min(2).max(100),
  admin_password: z.string().min(8).max(128),
  plan_id: z.string().uuid().optional(),
});

export const updateTenantSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  plan_id: z.string().uuid().nullable().optional(),
  /** Module plans on top of (or instead of) the base plan ("Build your own") */
  addon_plan_ids: z.array(z.string().uuid()).max(10).optional(),
  /** null = a hand-assigned plan that never ends */
  plan_cycle: z.enum(['trial', 'monthly', 'yearly', 'free']).nullable().optional(),
  plan_expires_at: z.coerce.date().nullable().optional(),
  trial_ends_at: z.coerce.date().nullable().optional(),
  billing_email: z.string().email().optional(),
  limits_override: z.record(z.unknown()).optional(),
});

export const updateTenantStatusSchema = z.object({
  status: z.enum(['active', 'suspended', 'pending']),
  reason: z.string().max(500).optional(),
});

export const createPlanSchema = z.object({
  name: z.string().min(2).max(100),
  display_name: z.string().min(2).max(255),
  max_contacts: z.number().int().min(0).default(500),
  max_emails_per_month: z.number().int().min(0).default(1000),
  max_campaigns: z.number().int().min(0).nullable().default(null),
  max_automations: z.number().int().min(0).nullable().default(null),
  max_sending_configs: z.number().int().min(0).default(1),
  max_users: z.number().int().min(1).default(1),
  max_lists: z.number().int().min(0).default(5),
  max_whatsapp_messages_per_month: z.number().int().min(0).default(0),
  max_whatsapp_accounts: z.number().int().min(0).default(0),
  max_ai_credits_per_month: z.number().int().min(0).default(0),
  max_call_minutes_per_month: z.number().int().min(0).default(0),
  max_concurrent_calls: z.number().int().min(0).default(0),
  max_voice_numbers: z.number().int().min(0).default(0),
  features: z.record(z.boolean()).default({}),
  price_monthly: z.number().min(0).default(0),
  price_yearly: z.number().min(0).default(0),
  is_default: z.boolean().default(false),
  sort_order: z.number().int().default(0),
  kind: z.enum(['bundle', 'module', 'legacy']).default('bundle'),
  module_key: z.enum(['email', 'whatsapp', 'social', 'voice']).nullable().default(null),
  is_public: z.boolean().default(false),
  tagline: z.string().max(255).nullable().default(null),
  highlights: z.array(z.string().trim().min(1).max(120)).max(12).default([]),
});

export const updatePlanSchema = createPlanSchema.partial();

export const resetUserPasswordSchema = z.object({
  new_password: z.string().min(8).max(128).optional(),
});

export const updateUserStatusSchema = z.object({
  is_active: z.boolean(),
});

export type CreateTenantInput = z.infer<typeof createTenantSchema>;
export type UpdateTenantInput = z.infer<typeof updateTenantSchema>;
export type UpdateTenantStatusInput = z.infer<typeof updateTenantStatusSchema>;
export type CreatePlanInput = z.infer<typeof createPlanSchema>;
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;
export type ResetUserPasswordInput = z.infer<typeof resetUserPasswordSchema>;
export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;
