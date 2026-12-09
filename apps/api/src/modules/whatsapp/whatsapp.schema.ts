import { z } from 'zod';

const quietHoursSchema = z.object({
  start: z.string().regex(/^\d{2}:\d{2}$/),
  end: z.string().regex(/^\d{2}:\d{2}$/),
  tz: z.string().max(64).optional(),
}).nullable();

export const createMetaAccountSchema = z.object({
  provider: z.literal('meta_cloud'),
  name: z.string().min(1).max(255),
  access_token: z.string().min(20),
  phone_number_id: z.string().regex(/^\d+$/, 'Phone number ID is numeric'),
  waba_id: z.string().regex(/^\d+$/, 'WhatsApp Business Account ID is numeric'),
});

export const createQrAccountSchema = z.object({
  provider: z.literal('web_qr'),
  name: z.string().min(1).max(255),
  accept_risk: z.literal(true, { errorMap: () => ({ message: 'You must accept the QR-linking risk notice' }) }),
});

export const createAccountSchema = z.discriminatedUnion('provider', [createMetaAccountSchema, createQrAccountSchema]);

export const updateAccountSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  daily_limit: z.number().int().min(1).max(100000).nullable().optional(),
  min_interval_sec: z.number().min(0.1).max(600).nullable().optional(),
  max_interval_sec: z.number().min(0.1).max(900).nullable().optional(),
  quiet_hours: quietHoursSchema.optional(),
  ai_enabled: z.boolean().optional(),
  ai_settings: z.object({
    business_name: z.string().max(255).optional(),
    business_profile: z.string().max(4000).optional(),
    tone: z.string().max(100).optional(),
    language: z.string().max(50).optional(),
    handoff_keywords: z.array(z.string().max(50)).max(30).optional(),
    stop_keywords: z.array(z.string().max(50)).max(30).optional(),
  }).optional(),
});

const mediaSchema = z.object({
  type: z.enum(['image', 'document', 'video']),
  url: z.string().url(),
  filename: z.string().max(255).optional(),
});

export const sendMessageSchema = z.object({
  account_id: z.string().uuid(),
  contact_id: z.string().uuid().optional(),
  phone: z.string().max(30).optional(),
  body: z.string().max(4096).optional(),
  media: mediaSchema.optional(),
  template_id: z.string().uuid().optional(),
  variable_mapping: z.record(z.string()).optional(),
}).refine((v) => v.contact_id || v.phone, { message: 'contact_id or phone is required' })
  .refine((v) => v.body || v.media || v.template_id, { message: 'A message body, media or template is required' });

export const replySchema = z.object({
  body: z.string().max(4096).optional(),
  media: mediaSchema.optional(),
  template_id: z.string().uuid().optional(),
  variable_mapping: z.record(z.string()).optional(),
  /** Set when the text came from a saved reply, to keep the most-used ones on top */
  saved_reply_id: z.string().uuid().optional(),
}).refine((v) => v.body || v.media || v.template_id, { message: 'A message body, media or template is required' });

export const updateConversationSchema = z.object({
  status: z.enum(['open', 'closed', 'needs_human']).optional(),
  ai_paused: z.boolean().optional(),
  /** null = unassigned */
  assigned_user_id: z.string().uuid().nullable().optional(),
});

// ─── Team inbox ───

export const noteSchema = z.object({
  body: z.string().trim().min(1, 'Write something first').max(4000),
});

export const savedReplySchema = z.object({
  shortcut: z.string().trim().max(40)
    .transform((v) => v.replace(/^\/+/, '').toLowerCase())
    .refine((v) => /^[a-z0-9][a-z0-9_-]*$/.test(v), 'Use letters, numbers, - or _ (no spaces), e.g. price-list'),
  body: z.string().trim().min(1, 'The reply text is empty').max(4096),
});
export const updateSavedReplySchema = savedReplySchema.partial();
export type SavedReplyInput = z.infer<typeof savedReplySchema>;

// ─── Payment links ───

export const DEFAULT_PAYMENT_MESSAGE = 'Hi {{first_name|there}}, here is your payment link for {{description}} ({{amount}}):\n{{link}}';
export const DEFAULT_PAID_REPLY = 'Payment of {{amount}} received. Thank you!';

const optionalText = (max: number) => z.preprocess((v) => (typeof v === 'string' && !v.trim() ? null : v), z.string().trim().max(max).nullable().optional());

export const paymentSettingsSchema = z.object({
  razorpay_key_id: z.preprocess((v) => (typeof v === 'string' && !v.trim() ? null : v),
    z.string().trim().regex(/^rzp_(live|test)_[A-Za-z0-9]+$/, 'A Razorpay key id starts with rzp_live_ or rzp_test_').nullable().optional()),
  /** undefined keeps the saved secret, '' clears it */
  razorpay_key_secret: z.string().trim().max(200).optional(),
  razorpay_webhook_secret: z.string().trim().max(200).optional(),
  upi_id: z.preprocess((v) => (typeof v === 'string' && !v.trim() ? null : v),
    z.string().trim().regex(/^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9.-]{1,63}$/, 'Enter a UPI ID like yourshop@okaxis').nullable().optional()),
  upi_payee_name: optionalText(100),
  request_message: optionalText(1024),
  paid_reply: optionalText(1024),
});
export type PaymentSettingsInput = z.infer<typeof paymentSettingsSchema>;

export const paymentLinkSchema = z.object({
  provider: z.enum(['razorpay', 'upi']),
  amount: z.coerce.number().min(1, 'The amount must be at least ₹1').max(5_000_000),
  description: z.string().trim().min(1, 'Say what the payment is for').max(255),
  conversation_id: z.string().uuid().optional(),
  /** Hours until the link stops working; Razorpay needs at least 16 minutes */
  expires_in_hours: z.coerce.number().int().min(1).max(24 * 90).optional(),
  /** Send the link to the chat right away (needs conversation_id) */
  send: z.boolean().default(true),
  message: z.string().max(1024).optional(),
});
export type PaymentLinkInput = z.infer<typeof paymentLinkSchema>;

export const saveContactSchema = z.object({
  email: z.preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().email().optional()),
  first_name: z.string().max(255).optional(),
  last_name: z.string().max(255).optional(),
  list_ids: z.array(z.string().uuid()).optional(),
  whatsapp_consent: z.boolean().optional(),
});

export const createTemplateSchema = z.object({
  account_id: z.string().uuid(),
  name: z.string().min(1).max(255),
  body: z.string().min(1).max(1024),
  language: z.string().max(20).default('en'),
  category: z.enum(['MARKETING', 'UTILITY', 'AUTHENTICATION']).optional(),
  /** Submit to Meta for approval (Meta accounts only); otherwise it's a local template for QR numbers */
  submit_to_meta: z.boolean().default(false),
  examples: z.array(z.string()).optional(),
});

export const campaignSchema = z.object({
  name: z.string().min(1).max(255),
  account_id: z.string().uuid(),
  template_id: z.string().uuid().nullable().optional(),
  message_body: z.string().max(4096).nullable().optional(),
  media: mediaSchema.nullable().optional(),
  variable_mapping: z.record(z.string()).optional(),
  list_ids: z.array(z.string().uuid()).min(1, 'Pick at least one list'),
  require_consent: z.boolean().optional(),
});

export const updateCampaignSchema = campaignSchema.partial();

export const scheduleCampaignSchema = z.object({
  schedule_at: z.string().datetime().optional(),
});

export const testCampaignSchema = z.object({
  phones: z.array(z.string().max(30)).min(1).max(3),
});

export const knowledgeSchema = z.object({
  account_id: z.string().uuid().nullable().optional(),
  title: z.string().min(1).max(255),
  content: z.string().min(1).max(8000),
  is_active: z.boolean().optional(),
});

export const teachSchema = z.object({
  message_id: z.string().uuid(),
  question: z.string().max(2000).optional(),
});

export const composeSchema = z.object({
  goal: z.string().min(3).max(1000),
  tone: z.string().max(100).optional(),
  language: z.string().max(50).optional(),
  length: z.enum(['short', 'medium', 'long']).optional(),
  for_template: z.boolean().optional(),
});

export const aiTestSchema = z.object({
  account_id: z.string().uuid(),
  messages: z.array(z.object({ role: z.enum(['customer', 'business']), text: z.string().max(2000) })).min(1).max(20),
});

export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type ReplyInput = z.infer<typeof replySchema>;
export type CampaignInput = z.infer<typeof campaignSchema>;
export type CreateTemplateInput = z.infer<typeof createTemplateSchema>;

// ─── Click-to-WhatsApp links ───

export const linkWidgetSchema = z.object({
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#25D366'),
  position: z.enum(['right', 'left']).default('right'),
  /** Speech bubble next to the button; empty = no bubble */
  greeting: z.string().max(200).default('Hi! How can we help you?'),
  button_text: z.string().max(40).default('Chat on WhatsApp'),
  /** Seconds before the greeting bubble pops up */
  delay_sec: z.number().int().min(0).max(120).default(3),
});

export const linkSchema = z.object({
  name: z.string().trim().min(1).max(120),
  account_id: z.string().uuid(),
  message: z.string().trim().min(1).max(500),
  list_id: z.string().uuid().nullable().optional(),
  tag_id: z.string().uuid().nullable().optional(),
  record_consent: z.boolean().default(true),
  welcome_message: z.string().trim().max(1000).nullable().optional(),
  widget: linkWidgetSchema.default({}),
  is_active: z.boolean().default(true),
});
export const updateLinkSchema = linkSchema.partial();

export type LinkInput = z.infer<typeof linkSchema>;
export type LinkWidget = z.infer<typeof linkWidgetSchema>;

// ─── Keyword replies and chatbots ───

const botMediaSchema = z.object({
  type: z.enum(['image', 'document', 'video']),
  url: z.string().url().max(2000),
  filename: z.string().max(255).optional(),
}).nullable().optional();

export const botFlowSchema = z.object({
  nodes: z.array(z.object({
    id: z.string().min(1).max(64),
    type: z.enum(['start', 'message', 'action']),
    position: z.object({ x: z.number(), y: z.number() }).optional(),
    data: z.object({
      text: z.string().max(4000).optional(),
      media: botMediaSchema,
      options: z.array(z.string().max(24)).max(10).optional(),
      action: z.enum(['add_tag', 'add_to_list', 'handoff', 'ai', 'end']).optional(),
      tag_id: z.string().uuid().nullable().optional(),
      list_id: z.string().uuid().nullable().optional(),
    }),
  })).max(100),
  edges: z.array(z.object({
    id: z.string().min(1).max(100),
    source: z.string().min(1).max(64),
    target: z.string().min(1).max(64),
    sourceHandle: z.string().max(20).nullable().optional(),
  })).max(300),
});

export const botSchema = z.object({
  name: z.string().trim().min(1).max(120),
  account_id: z.string().uuid().nullable().optional(),
  kind: z.enum(['reply', 'flow']).default('flow'),
  keywords: z.array(z.string().trim().min(1).max(60)).min(1, 'Add at least one keyword').max(30),
  match_type: z.enum(['exact', 'contains']).default('exact'),
  flow: botFlowSchema,
  is_active: z.boolean().default(true),
});
export const updateBotSchema = botSchema.partial();

export const botSimulateSchema = z.object({
  flow: botFlowSchema,
  state: z.object({ nodeId: z.string().max(64), misses: z.number().int().min(0).max(10) }).nullable(),
  text: z.string().max(2000).nullable(),
});

export type BotInput = z.infer<typeof botSchema>;

// ─── Shopify / WooCommerce stores ───

const storeTemplateFields = {
  /** Meta numbers: the approved template to send instead of the text (outside the 24-hour window only templates go out) */
  template_id: z.string().uuid().nullable().optional(),
  /** {"1": "first_name", "2": "order_number"} or "=literal" */
  variable_mapping: z.record(z.string().regex(/^\d{1,2}$/), z.string().max(200)).default({}),
};

export const DEFAULT_COD_MESSAGE = 'Hi {{first_name|there}}, thanks for your order {{order_number}} from {{store_name}}!\n\n'
  + 'Items: {{items}}\nAmount to pay on delivery: {{order_total}}\n\nPlease confirm so we can ship it.';

export const storeCodSchema = z.object({
  enabled: z.boolean().default(true),
  message: z.string().trim().min(1).max(1000).default(DEFAULT_COD_MESSAGE),
  confirm_label: z.string().trim().min(1).max(20).default('Confirm order'),
  cancel_label: z.string().trim().min(1).max(20).default('Cancel order'),
  ...storeTemplateFields,
  confirmed_reply: z.string().trim().max(1000).default('Thank you! Your order {{order_number}} is confirmed and will be shipped soon.'),
  cancelled_reply: z.string().trim().max(1000).default('Your order {{order_number}} has been cancelled. If this was a mistake, just reply here.'),
  /** Ask once more after this many hours without an answer (0 = don't) */
  reminder_after_hours: z.number().int().min(0).max(48).default(6),
  /** Tag the order (Shopify) or add an order note (WooCommerce) with the customer's answer */
  update_store: z.boolean().default(true),
  /** Cancel the order in the store when the customer cancels */
  cancel_in_store: z.boolean().default(false),
});

export const DEFAULT_CART_MESSAGE = 'Hi {{first_name|there}}, you left {{items}} in your cart at {{store_name}}. '
  + 'Your order of {{order_total}} is still waiting. Complete it here: {{checkout_url}}';

export const storeCartStepSchema = z.object({
  delay_minutes: z.number().int().min(15).max(10_080),
  message: z.string().trim().min(1).max(1000),
  ...storeTemplateFields,
});

export const storeCartSchema = z.object({
  enabled: z.boolean().default(true),
  steps: z.array(storeCartStepSchema).min(1).max(3)
    .default([{ delay_minutes: 60, message: DEFAULT_CART_MESSAGE }])
    .refine((steps) => steps.every((s, i) => i === 0 || s.delay_minutes > steps[i - 1].delay_minutes), 'Each reminder must come later than the one before'),
  /** Skip carts below this value */
  min_total: z.number().min(0).max(10_000_000).default(0),
});

export const storeSettingsSchema = z.object({
  cod: storeCodSchema.default({}),
  cart: storeCartSchema.default({}),
  /** Country for phone numbers typed without a country code */
  default_country: z.string().length(2).toUpperCase().default('IN'),
});

export const storeSchema = z.object({
  platform: z.enum(['shopify', 'woocommerce']),
  name: z.string().trim().min(1).max(120),
  shop_url: z.string().trim().min(3).max(255),
  account_id: z.string().uuid().nullable(),
  /** Shopify: the webhook signing key from Settings → Notifications → Webhooks. WooCommerce: generated for you. */
  webhook_secret: z.string().trim().max(200).optional(),
  /** Shopify Admin API access token, or WooCommerce consumer key */
  api_key: z.string().trim().max(300).optional(),
  /** WooCommerce consumer secret */
  api_secret: z.string().trim().max(300).optional(),
  settings: storeSettingsSchema.default({}),
  is_active: z.boolean().default(true),
});
export const updateStoreSchema = storeSchema.omit({ platform: true }).partial();

export const storeTestSchema = z.object({
  phone: z.string().trim().min(5).max(30),
  kind: z.enum(['cod', 'cart']),
});

export type StoreInput = z.infer<typeof storeSchema>;
export type StoreSettings = z.infer<typeof storeSettingsSchema>;
