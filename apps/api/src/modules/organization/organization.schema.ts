import { z } from 'zod';
import { GOAL_KEYS, MODULE_KEYS } from './modules.config.js';

const switches = z.object(Object.fromEntries(MODULE_KEYS.map((k) => [k, z.boolean().optional()])) as Record<typeof MODULE_KEYS[number], z.ZodOptional<z.ZodBoolean>>).strict();

/** { whatsapp: false, email: true, … } — only the modules being changed */
export const updateModulesSchema = switches;

export const onboardingSchema = z.object({
  goals: z.array(z.enum(GOAL_KEYS)).max(GOAL_KEYS.length).default([]),
  /** Full on/off choice from the setup screen; leave out to keep every module on ("skip") */
  modules: switches.optional(),
});

export type UpdateModulesInput = z.infer<typeof updateModulesSchema>;
export type OnboardingInput = z.infer<typeof onboardingSchema>;
