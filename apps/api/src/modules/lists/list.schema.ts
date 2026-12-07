import { z } from 'zod';

export const LIST_CHANNELS = ['email', 'whatsapp', 'voice'] as const;
export type ListChannel = (typeof LIST_CHANNELS)[number];

export const createListSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(1000).optional(),
  is_public: z.boolean().default(false),
  is_double_optin: z.boolean().default(false),
  channels: z.array(z.enum(LIST_CHANNELS)).min(1).default(['email']),
});

export const updateListSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(1000).optional(),
  is_public: z.boolean().optional(),
  is_double_optin: z.boolean().optional(),
  channels: z.array(z.enum(LIST_CHANNELS)).min(1).optional(),
});

export const addSubscribersSchema = z.object({
  contact_ids: z.array(z.string().uuid()).min(1).max(10000),
});

export const unsubscribeSchema = z.object({
  contact_id: z.string().uuid(),
  reason_id: z.string().uuid().optional(),
  reason_text: z.string().max(500).optional(),
});

export type CreateListInput = z.infer<typeof createListSchema>;
export type UpdateListInput = z.infer<typeof updateListSchema>;
export type AddSubscribersInput = z.infer<typeof addSubscribersSchema>;
export type UnsubscribeInput = z.infer<typeof unsubscribeSchema>;
