import { z } from 'zod';

export const MODULE_PLAN_KEYS = ['email', 'whatsapp', 'social', 'voice'] as const;

/** A bundle (by plan id or name) or a set of modules for "Build your own" */
const selection = {
  bundle_plan_id: z.string().uuid().optional(),
  plan: z.string().trim().max(50).optional(),
  modules: z.array(z.enum(MODULE_PLAN_KEYS)).max(4).optional(),
};
const hasSelection = (v: { bundle_plan_id?: string; plan?: string; modules?: string[] }) => !!(v.bundle_plan_id || v.plan || v.modules?.length);

export const planRequestSchema = z.object({
  ...selection,
  cycle: z.enum(['monthly', 'yearly']),
  note: z.string().trim().max(1000).optional(),
}).refine(hasSelection, { message: 'Choose a plan or at least one module' });

export const trialSchema = z.object(selection).refine(hasSelection, { message: 'Choose a plan or at least one module' });

export const topupRequestSchema = z.object({
  pack: z.string().trim().min(1).max(40),
  note: z.string().trim().max(1000).optional(),
});

export const markPaidSchema = z.object({ payment_ref: z.string().trim().min(3).max(120) });

export const approveRequestSchema = z.object({
  payment_ref: z.string().trim().max(120).optional(),
  cycle: z.enum(['monthly', 'yearly']).optional(),
  admin_note: z.string().trim().max(1000).optional(),
});

export const rejectRequestSchema = z.object({ admin_note: z.string().trim().min(1).max(1000) });

export type PlanRequestInput = z.infer<typeof planRequestSchema>;
export type TrialInput = z.infer<typeof trialSchema>;
