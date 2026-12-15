import api from './client';

export type WaProvider = 'meta_cloud' | 'web_qr';
export type WaAccountStatus = 'pending_qr' | 'connected' | 'disconnected' | 'logged_out' | 'banned' | 'paused' | 'error';

export interface QuietHours { start: string; end: string; tz?: string }

export interface WaAccount {
  id: string;
  provider: WaProvider;
  name: string;
  phone_e164: string | null;
  display_name: string | null;
  status: WaAccountStatus;
  daily_limit: number | null;
  min_interval_sec: number | null;
  max_interval_sec: number | null;
  quiet_hours: QuietHours | null;
  warmup_started_at: string | null;
  last_seen_at: string | null;
  last_error: string | null;
  ai_enabled: boolean;
  ai_settings: {
    business_name?: string;
    business_profile?: string;
    tone?: string;
    language?: string;
    handoff_keywords?: string[];
    stop_keywords?: string[];
  };
  sent_today: number;
  daily_cap: number;
  warmup_day: number | null;
  created_at: string;
}

export interface WaTemplate {
  id: string;
  account_id: string | null;
  source: 'meta' | 'local';
  name: string;
  language: string;
  category: string | null;
  status: string;
  body: string;
  variables: string[];
  rejection_reason: string | null;
  updated_at: string;
  /** Meta's template components (BODY, BUTTONS, ...) for synced templates */
  components?: unknown;
}

/** Quick-reply button titles of a Meta template. */
export function templateQuickReplies(t: Pick<WaTemplate, 'components'> | null | undefined): string[] {
  const raw = t?.components;
  const list = typeof raw === 'string' ? (() => { try { return JSON.parse(raw); } catch { return []; } })() : raw;
  if (!Array.isArray(list)) return [];
  const block = list.find((c: any) => String(c?.type).toUpperCase() === 'BUTTONS');
  return (Array.isArray(block?.buttons) ? block.buttons : [])
    .filter((b: any) => String(b?.type).toUpperCase() === 'QUICK_REPLY' && b?.text)
    .map((b: any) => String(b.text));
}

export interface WaConversation {
  id: string;
  account_id: string;
  account_name: string;
  account_provider: WaProvider;
  account_status?: WaAccountStatus;
  contact_id: string | null;
  phone_e164: string;
  profile_name: string | null;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  last_message_preview: string | null;
  last_message_at: string | null;
  last_inbound_at: string | null;
  unread_count: number;
  status: 'open' | 'closed' | 'needs_human';
  ai_paused: boolean;
  ai_enabled?: boolean;
  ai_intent?: string | null;
  ai_sentiment?: 'positive' | 'neutral' | 'negative' | null;
  ai_summary?: string | null;
  ai_hot_lead?: boolean;
  whatsapp_opt_out?: boolean;
  within_service_window?: boolean;
  assigned_user_id?: string | null;
  assigned_name?: string | null;
}

export interface WaMessage {
  id: string;
  direction: 'in' | 'out';
  type: string;
  body: string | null;
  media: { type: string; url?: string; filename?: string } | null;
  status: string;
  error: string | null;
  sent_by: 'user' | 'campaign' | 'ai' | 'api' | 'system' | 'automation' | 'bot' | 'store' | 'cart' | null;
  campaign_id: string | null;
  created_at: string;
  sent_at: string | null;
  delivered_at: string | null;
  read_at: string | null;
  buttons?: string[] | null;
  button_reply?: string | null;
  replied_at?: string | null;
  /** Teammate who wrote it (sent_by 'user') */
  user_id?: string | null;
  user_name?: string | null;
}

export interface WaCampaign {
  id: string;
  name: string;
  account_id: string;
  account_name: string;
  account_provider: WaProvider;
  account_status?: WaAccountStatus;
  template_id: string | null;
  template_name?: string | null;
  template_body?: string | null;
  message_body: string | null;
  media: { type: 'image' | 'document' | 'video'; url: string; filename?: string } | null;
  variable_mapping: Record<string, string>;
  state: 'draft' | 'scheduled' | 'queued' | 'sending' | 'paused' | 'done' | 'cancelled' | 'failed';
  require_consent: boolean;
  schedule_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  failure_reason: string | null;
  stat_total: number;
  stat_sent: number;
  stat_delivered: number;
  stat_read: number;
  stat_failed: number;
  stat_replied: number;
  stat_opted_out: number;
  stat_skipped: number;
  lists?: { id: string; name: string }[];
  list_ids?: string[];
  created_at: string;
}

export interface WaOverview {
  days: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  attempted: number;
  failure_rate: number;
  failure_reasons: { reason: string; count: number }[];
  queued: number;
  received: number;
  conversations_with_replies: number;
  ai_replies: number;
  opted_out: number;
  delivery_rate: number;
  read_rate: number;
  campaign_reply_rate: number;
  open_conversations: number;
  needs_human: number;
  unread_conversations: number;
  usage_this_month: number;
  monthly_limit: number;
}

export interface WaDaily { day: string; sent: number; delivered: number; read: number; failed: number; received: number }

export interface WaAccountHealth {
  id: string;
  name: string;
  provider: WaProvider;
  status: WaAccountStatus;
  phone_e164: string | null;
  sent_today: number;
  daily_cap: number;
  warmup_day: number | null;
  queued: number;
  sent_7d: number;
  failure_rate_7d: number;
  last_error: string | null;
}

export interface WaKnowledge {
  id: string;
  account_id: string | null;
  title: string;
  content: string;
  source: 'manual' | 'taught_from_reply';
  is_active: boolean;
  updated_at: string;
}

export interface Paginated<T> { data: T[]; total: number; page: number; per_page: number; total_pages: number }

// ─── Accounts ───
export const listWaAccounts = () => api.get<{ data: WaAccount[] }>('/whatsapp/accounts').then((r) => r.data.data);
export const createMetaAccount = (body: { name: string; access_token: string; phone_number_id: string; waba_id: string }) =>
  api.post<WaAccount>('/whatsapp/accounts', { provider: 'meta_cloud', ...body }).then((r) => r.data);
export const createQrAccount = (name: string) =>
  api.post<WaAccount>('/whatsapp/accounts', { provider: 'web_qr', name, accept_risk: true }).then((r) => r.data);
export const updateWaAccount = (id: string, body: Partial<Pick<WaAccount, 'name' | 'daily_limit' | 'min_interval_sec' | 'max_interval_sec' | 'quiet_hours' | 'ai_enabled' | 'ai_settings'>>) =>
  api.patch<WaAccount>(`/whatsapp/accounts/${id}`, body).then((r) => r.data);
export const deleteWaAccount = (id: string) => api.delete(`/whatsapp/accounts/${id}`);
export const getWaQr = (id: string) =>
  api.get<{ status: WaAccountStatus; qr: string | null; phone_e164: string | null; last_error: string | null }>(`/whatsapp/accounts/${id}/qr`).then((r) => r.data);
export const connectWaAccount = (id: string) => api.post<WaAccount>(`/whatsapp/accounts/${id}/connect`).then((r) => r.data);
export const logoutWaAccount = (id: string) => api.post<WaAccount>(`/whatsapp/accounts/${id}/logout`).then((r) => r.data);

// ─── Templates ───
export const listWaTemplates = (accountId?: string) =>
  api.get<{ data: WaTemplate[] }>('/whatsapp/templates', { params: accountId ? { account_id: accountId } : {} }).then((r) => r.data.data);
export const syncWaTemplates = (accountId: string) => api.post<{ synced: number }>(`/whatsapp/accounts/${accountId}/templates/sync`).then((r) => r.data);
export const createWaTemplate = (body: { account_id: string; name: string; body: string; language?: string; category?: string; submit_to_meta?: boolean; examples?: string[] }) =>
  api.post<WaTemplate>('/whatsapp/templates', body).then((r) => r.data);
export const deleteWaTemplate = (id: string) => api.delete(`/whatsapp/templates/${id}`);

// ─── Messages / inbox ───
export type WaMediaInput = { type: 'image' | 'document' | 'video'; url: string; filename?: string };
export const sendWaMessage = (body: { account_id: string; contact_id?: string; phone?: string; body?: string; media?: WaMediaInput; template_id?: string; variable_mapping?: Record<string, string> }) =>
  api.post<WaMessage>('/whatsapp/messages', body).then((r) => r.data);
export const listConversations = (params: { page?: number; per_page?: number; account_id?: string; status?: string; unread?: boolean; search?: string; intent?: string; hot?: boolean; assigned?: string }) =>
  api.get<Paginated<WaConversation>>('/whatsapp/conversations', { params }).then((r) => r.data);
export const getConversation = (id: string) => api.get<WaConversation>(`/whatsapp/conversations/${id}`).then((r) => r.data);
export const getConversationMessages = (id: string) =>
  api.get<{ data: WaMessage[] }>(`/whatsapp/conversations/${id}/messages`, { params: { limit: 100 } }).then((r) => r.data.data);
export const replyToConversation = (id: string, body: { body?: string; media?: WaMediaInput; template_id?: string; variable_mapping?: Record<string, string>; saved_reply_id?: string }) =>
  api.post<WaMessage>(`/whatsapp/conversations/${id}/reply`, body).then((r) => r.data);
export const updateConversation = (id: string, body: { status?: string; ai_paused?: boolean; assigned_user_id?: string | null }) =>
  api.patch<WaConversation>(`/whatsapp/conversations/${id}`, body).then((r) => r.data);
export const saveConversationContact = (id: string, body: { email?: string; first_name?: string; last_name?: string; whatsapp_consent?: boolean }) =>
  api.post<WaConversation>(`/whatsapp/conversations/${id}/save-contact`, body).then((r) => r.data);
export const suggestReplies = (id: string) => api.post<{ suggestions: string[] }>(`/whatsapp/conversations/${id}/suggest`).then((r) => r.data.suggestions);
export const getContactWaActivity = (contactId: string) =>
  api.get<{ data: Array<WaMessage & { campaign_name: string | null; conversation_id: string }> }>(`/whatsapp/contacts/${contactId}/activity`).then((r) => r.data.data);

// ─── Campaigns ───
export interface CampaignBody {
  name: string;
  account_id: string;
  template_id?: string | null;
  message_body?: string | null;
  media?: WaCampaign['media'];
  variable_mapping?: Record<string, string>;
  list_ids: string[];
  require_consent?: boolean;
}
export const listWaCampaigns = (params: { page?: number; per_page?: number; state?: string; search?: string }) =>
  api.get<Paginated<WaCampaign>>('/whatsapp/campaigns', { params }).then((r) => r.data);
export const getWaCampaign = (id: string) => api.get<WaCampaign>(`/whatsapp/campaigns/${id}`).then((r) => r.data);
export const createWaCampaign = (body: CampaignBody) => api.post<WaCampaign>('/whatsapp/campaigns', body).then((r) => r.data);
export const updateWaCampaign = (id: string, body: Partial<CampaignBody>) => api.patch<WaCampaign>(`/whatsapp/campaigns/${id}`, body).then((r) => r.data);
export const deleteWaCampaign = (id: string) => api.delete(`/whatsapp/campaigns/${id}`);
export const getWaAudience = (id: string) =>
  api.get<{
    list_members: number; eligible: number; skipped: number; daily_cap: number; remaining_today: number; estimated_days: number;
    skipped_reasons?: { no_phone: number; opted_out: number; no_consent: number; not_on_whatsapp?: number; duplicate_phone: number };
    require_consent?: boolean;
    unchecked?: number;
    can_check_numbers?: boolean;
    number_check?: WaNumberCheck | null;
  }>(`/whatsapp/campaigns/${id}/audience`).then((r) => r.data);

export interface WaNumberCheck {
  state: 'queued' | 'running' | 'done' | 'error';
  total: number; checked: number; valid: number; invalid: number; message?: string;
}
export const startWaNumberCheck = (id: string) => api.post<WaNumberCheck>(`/whatsapp/campaigns/${id}/check-numbers`).then((r) => r.data);
export const getWaNumberCheck = (id: string) => api.get<WaNumberCheck | null>(`/whatsapp/campaigns/${id}/check-numbers`).then((r) => r.data);
export const scheduleWaCampaign = (id: string, schedule_at?: string) => api.post<WaCampaign>(`/whatsapp/campaigns/${id}/schedule`, { schedule_at }).then((r) => r.data);
export const pauseWaCampaign = (id: string) => api.post<WaCampaign>(`/whatsapp/campaigns/${id}/pause`).then((r) => r.data);
export const resumeWaCampaign = (id: string) => api.post<WaCampaign>(`/whatsapp/campaigns/${id}/resume`).then((r) => r.data);
export const cancelWaCampaign = (id: string) => api.post<WaCampaign>(`/whatsapp/campaigns/${id}/cancel`).then((r) => r.data);
export const testWaCampaign = (id: string, phones: string[]) =>
  api.post<{ results: { phone: string; ok: boolean; error?: string }[] }>(`/whatsapp/campaigns/${id}/test`, { phones }).then((r) => r.data.results);
export const previewWaMessage = (body: { account_id: string; template_id?: string | null; message_body?: string | null; variable_mapping?: Record<string, string> }) =>
  api.post<{ body: string | null; type: string }>('/whatsapp/campaigns/preview-message', body).then((r) => r.data);
export const getWaCampaignStats = (id: string) =>
  api.get<{ campaign: WaCampaign; by_status: Record<string, number>; reads_by_hour: { hour: number; count: number }[]; button_replies?: { button: string; count: number }[] }>(`/whatsapp/campaigns/${id}/stats`).then((r) => r.data);
export const getWaCampaignMessages = (id: string, params: { page?: number; per_page?: number; status?: string; engaged?: string }) =>
  api.get<Paginated<{
    id: string; phone_e164: string; status: string; error: string | null; sent_at: string | null; delivered_at: string | null; read_at: string | null;
    first_name: string | null; last_name: string | null; replied_at: string | null; button_reply: string | null;
    contact_id: string | null; conversation_id: string | null;
  }>>(`/whatsapp/campaigns/${id}/messages`, { params }).then((r) => r.data);

// ─── Stats ───
export const getWaOverview = (days = 30) => api.get<WaOverview>('/whatsapp/stats/overview', { params: { days } }).then((r) => r.data);
export const getWaDaily = (days = 30) => api.get<{ data: WaDaily[] }>('/whatsapp/stats/daily', { params: { days } }).then((r) => r.data.data);
export const getWaAccountHealth = () => api.get<{ data: WaAccountHealth[] }>('/whatsapp/stats/accounts').then((r) => r.data.data);

// ─── AI ───
export const composeWaMessage = (body: { goal: string; tone?: string; language?: string; length?: 'short' | 'medium' | 'long'; for_template?: boolean }) =>
  api.post<{ message: string; variables_used: string[]; notes: string }>('/whatsapp/ai/compose', body).then((r) => r.data);
export const testWaBot = (account_id: string, messages: { role: 'customer' | 'business'; text: string }[]) =>
  api.post<{ action: 'reply' | 'handoff'; reply: string; reason: string }>('/whatsapp/ai/test', { account_id, messages }).then((r) => r.data);
export const teachWaAi = (message_id: string, question?: string) => api.post<WaKnowledge>('/whatsapp/ai/teach', { message_id, question }).then((r) => r.data);
export const listKnowledge = () => api.get<{ data: WaKnowledge[] }>('/whatsapp/ai/knowledge').then((r) => r.data.data);
export const createKnowledge = (body: { title: string; content: string; account_id?: string | null }) => api.post<WaKnowledge>('/whatsapp/ai/knowledge', body).then((r) => r.data);
export const updateKnowledge = (id: string, body: Partial<{ title: string; content: string; is_active: boolean; account_id: string | null }>) =>
  api.patch<WaKnowledge>(`/whatsapp/ai/knowledge/${id}`, body).then((r) => r.data);
export const deleteKnowledge = (id: string) => api.delete(`/whatsapp/ai/knowledge/${id}`);

export function apiError(err: unknown, fallback: string): string {
  return (err as any)?.response?.data?.message || fallback;
}

export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return '';
  const m = e164.match(/^\+91(\d{5})(\d{5})$/);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
}

// ─── Click-to-WhatsApp links ───

export interface WaLinkWidget {
  color: string;
  position: 'right' | 'left';
  greeting: string;
  button_text: string;
  delay_sec: number;
}

export interface WaLink {
  id: string;
  name: string;
  code: string;
  account_id: string;
  account_name: string;
  account_phone: string | null;
  account_provider: WaProvider;
  account_status: WaAccountStatus;
  message: string;
  list_id: string | null;
  list_name: string | null;
  tag_id: string | null;
  tag_name: string | null;
  record_consent: boolean;
  welcome_message: string | null;
  widget: WaLinkWidget;
  is_active: boolean;
  stat_clicks: number;
  stat_chats: number;
  stat_new_contacts: number;
  created_at: string;
  /** Public short link, widget <script> tag and the text WhatsApp opens with */
  url: string;
  widget_snippet: string;
  prefill: string;
}

export type WaLinkBody = Pick<WaLink, 'name' | 'account_id' | 'message' | 'list_id' | 'tag_id' | 'record_consent' | 'welcome_message' | 'widget' | 'is_active'>;

export const listWaLinks = () => api.get<{ data: WaLink[] }>('/whatsapp/links').then((r) => r.data.data);
export const createWaLink = (body: WaLinkBody) => api.post<WaLink>('/whatsapp/links', body).then((r) => r.data);
export const updateWaLink = (id: string, body: Partial<WaLinkBody>) => api.patch<WaLink>(`/whatsapp/links/${id}`, body).then((r) => r.data);
export const deleteWaLink = (id: string) => api.delete(`/whatsapp/links/${id}`);

// ─── Keyword replies and chatbots ───

export type BotAction = 'add_tag' | 'add_to_list' | 'handoff' | 'ai' | 'end';
export type BotMedia = { type: 'image' | 'document' | 'video'; url: string; filename?: string } | null;

export interface BotNodeData {
  text?: string;
  media?: BotMedia;
  options?: string[];
  action?: BotAction;
  tag_id?: string | null;
  list_id?: string | null;
}
export interface BotFlowNode { id: string; type: 'start' | 'message' | 'action'; position?: { x: number; y: number }; data: BotNodeData }
export interface BotFlowEdge { id: string; source: string; target: string; sourceHandle?: string | null }
export interface BotFlow { nodes: BotFlowNode[]; edges: BotFlowEdge[] }

export interface WaBot {
  id: string;
  name: string;
  account_id: string | null;
  account_name: string | null;
  kind: 'reply' | 'flow';
  keywords: string[];
  match_type: 'exact' | 'contains';
  flow: BotFlow;
  is_active: boolean;
  stat_triggered: number;
  updated_at: string;
}
export type WaBotBody = Pick<WaBot, 'name' | 'account_id' | 'kind' | 'keywords' | 'match_type' | 'flow' | 'is_active'>;

export type BotOutput =
  | { kind: 'message'; text: string; media?: BotMedia; options: string[] }
  | { kind: 'add_tag'; tag_id: string }
  | { kind: 'add_to_list'; list_id: string }
  | { kind: 'handoff' }
  | { kind: 'ai' };
export interface BotState { nodeId: string; misses: number }
export interface BotTurn { handled: boolean; outputs: BotOutput[]; state: BotState | null }

export const listWaBots = () => api.get<{ data: WaBot[] }>('/whatsapp/bots').then((r) => r.data.data);
export const getWaBot = (id: string) => api.get<WaBot>(`/whatsapp/bots/${id}`).then((r) => r.data);
export const createWaBot = (body: WaBotBody) => api.post<WaBot>('/whatsapp/bots', body).then((r) => r.data);
export const updateWaBot = (id: string, body: Partial<WaBotBody>) => api.patch<WaBot>(`/whatsapp/bots/${id}`, body).then((r) => r.data);
export const deleteWaBot = (id: string) => api.delete(`/whatsapp/bots/${id}`);
export const simulateWaBot = (flow: BotFlow, state: BotState | null, text: string | null) =>
  api.post<BotTurn>('/whatsapp/bots/simulate', { flow, state, text }).then((r) => r.data);

/** A keyword reply: Start → one message (same shape the API builds). */
export function simpleReplyFlow(text: string, media?: BotMedia): BotFlow {
  return {
    nodes: [
      { id: 'start', type: 'start', position: { x: 250, y: 0 }, data: {} },
      { id: 'reply', type: 'message', position: { x: 250, y: 150 }, data: { text, media: media || null, options: [] } },
    ],
    edges: [{ id: 'e-start-reply', source: 'start', target: 'reply', sourceHandle: 'next' }],
  };
}

// ─── Shopify / WooCommerce stores ───

export type StorePlatform = 'shopify' | 'woocommerce';

export interface StoreTemplateChoice { template_id?: string | null; variable_mapping: Record<string, string> }

export interface StoreCodSettings extends StoreTemplateChoice {
  enabled: boolean;
  message: string;
  confirm_label: string;
  cancel_label: string;
  confirmed_reply: string;
  cancelled_reply: string;
  reminder_after_hours: number;
  update_store: boolean;
  cancel_in_store: boolean;
}

export interface StoreCartStep extends StoreTemplateChoice { delay_minutes: number; message: string }

export interface StoreSettings {
  cod: StoreCodSettings;
  cart: { enabled: boolean; steps: StoreCartStep[]; min_total: number };
  default_country: string;
}

export interface WaStore {
  id: string;
  platform: StorePlatform;
  name: string;
  shop_url: string;
  account_id: string | null;
  account_name: string | null;
  account_phone: string | null;
  account_provider: WaProvider | null;
  account_status: WaAccountStatus | null;
  settings: StoreSettings;
  is_active: boolean;
  webhook_url: string;
  webhook_secret: string | null;
  has_webhook_secret: boolean;
  has_api_credentials: boolean;
  last_event_at: string | null;
  last_error: string | null;
  stat_cod_sent: number;
  stat_cod_confirmed: number;
  stat_cod_cancelled: number;
  stat_cart_reminded: number;
  stat_cart_recovered: number;
  stat_recovered_value: number;
  created_at: string;
}

export interface WaStoreBody {
  platform?: StorePlatform;
  name: string;
  shop_url: string;
  account_id: string | null;
  webhook_secret?: string;
  api_key?: string;
  api_secret?: string;
  settings: StoreSettings;
  is_active: boolean;
}

export interface WaStoreOrder {
  id: string;
  order_number: string | null;
  is_test: boolean;
  customer_name: string | null;
  phone_e164: string | null;
  total: number | null;
  currency: string | null;
  items: string | null;
  cod_status: 'pending' | 'confirmed' | 'cancelled' | 'no_response' | 'not_sent';
  note: string | null;
  reminded_at: string | null;
  responded_at: string | null;
  sync_status: 'ok' | 'failed' | null;
  sync_error: string | null;
  created_at: string;
}

export interface WaStoreCart {
  id: string;
  customer_name: string | null;
  phone_e164: string | null;
  total: number | null;
  currency: string | null;
  items: string | null;
  status: 'open' | 'reminded' | 'recovered' | 'purchased' | 'skipped';
  skip_reason: string | null;
  reminders_sent: number;
  next_reminder_at: string | null;
  purchased_at: string | null;
  created_at: string;
}

export const listWaStores = () => api.get<{ data: WaStore[] }>('/whatsapp/stores').then((r) => r.data.data);
export const createWaStore = (body: WaStoreBody) => api.post<WaStore>('/whatsapp/stores', body).then((r) => r.data);
export const updateWaStore = (id: string, body: Partial<WaStoreBody>) => api.patch<WaStore>(`/whatsapp/stores/${id}`, body).then((r) => r.data);
export const deleteWaStore = (id: string) => api.delete(`/whatsapp/stores/${id}`);
export const getWaStoreActivity = (id: string) =>
  api.get<{ orders: WaStoreOrder[]; carts: WaStoreCart[] }>(`/whatsapp/stores/${id}/activity`).then((r) => r.data);
export const testWaStore = (id: string, body: { phone: string; kind: 'cod' | 'cart' }) =>
  api.post<{ sent: boolean }>(`/whatsapp/stores/${id}/test`, body).then((r) => r.data);

export const STORE_VARIABLES: { key: string; label: string }[] = [
  { key: 'first_name', label: 'First name' },
  { key: 'order_number', label: 'Order number' },
  { key: 'order_total', label: 'Order total' },
  { key: 'items', label: 'Items' },
  { key: 'store_name', label: 'Store name' },
  { key: 'checkout_url', label: 'Checkout link (carts)' },
];

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  cod: {
    enabled: true,
    message: 'Hi {{first_name|there}}, thanks for your order {{order_number}} from {{store_name}}!\n\nItems: {{items}}\nAmount to pay on delivery: {{order_total}}\n\nPlease confirm so we can ship it.',
    confirm_label: 'Confirm order',
    cancel_label: 'Cancel order',
    template_id: null,
    variable_mapping: {},
    confirmed_reply: 'Thank you! Your order {{order_number}} is confirmed and will be shipped soon.',
    cancelled_reply: 'Your order {{order_number}} has been cancelled. If this was a mistake, just reply here.',
    reminder_after_hours: 6,
    update_store: true,
    cancel_in_store: false,
  },
  cart: {
    enabled: true,
    steps: [{
      delay_minutes: 60,
      message: 'Hi {{first_name|there}}, you left {{items}} in your cart at {{store_name}}. Your order of {{order_total}} is still waiting. Complete it here: {{checkout_url}}',
      template_id: null,
      variable_mapping: {},
    }],
    min_total: 0,
  },
  default_country: 'IN',
};

// ─── Team inbox ───

export interface WaTeammate { id: string; name: string | null; email: string; role: string }
export interface WaNote {
  id: string;
  kind: 'note' | 'event';
  body: string;
  user_id: string | null;
  user_name: string | null;
  user_email: string | null;
  created_at: string;
}
export interface WaSavedReply { id: string; shortcut: string; body: string; use_count: number; created_by: string | null }

export const teammateName = (u: Pick<WaTeammate, 'name' | 'email'>) => u.name?.trim() || u.email;

export const listTeam = () => api.get<{ data: WaTeammate[] }>('/whatsapp/team').then((r) => r.data.data);
export const listNotes = (conversationId: string) =>
  api.get<{ data: WaNote[] }>(`/whatsapp/conversations/${conversationId}/notes`).then((r) => r.data.data);
export const addNote = (conversationId: string, body: string) =>
  api.post<WaNote>(`/whatsapp/conversations/${conversationId}/notes`, { body }).then((r) => r.data);
export const deleteNote = (id: string) => api.delete(`/whatsapp/notes/${id}`);
export const listSavedReplies = () => api.get<{ data: WaSavedReply[] }>('/whatsapp/saved-replies').then((r) => r.data.data);
export const createSavedReply = (body: { shortcut: string; body: string }) =>
  api.post<WaSavedReply>('/whatsapp/saved-replies', body).then((r) => r.data);
export const updateSavedReply = (id: string, body: { shortcut?: string; body?: string }) =>
  api.patch<WaSavedReply>(`/whatsapp/saved-replies/${id}`, body).then((r) => r.data);
export const deleteSavedReply = (id: string) => api.delete(`/whatsapp/saved-replies/${id}`);

// ─── Payment links ───

export type PaymentProvider = 'razorpay' | 'upi';
export type PaymentStatus = 'created' | 'partially_paid' | 'paid' | 'expired' | 'cancelled';

export interface PaymentSettings {
  razorpay_key_id: string | null;
  has_razorpay_secret: boolean;
  has_webhook_secret: boolean;
  razorpay_ready: boolean;
  razorpay_test_mode: boolean;
  upi_id: string | null;
  upi_payee_name: string | null;
  upi_ready: boolean;
  webhook_url: string;
  request_message: string;
  paid_reply: string;
  last_webhook_at: string | null;
  last_error: string | null;
}

export interface PaymentLink {
  id: string;
  provider: PaymentProvider;
  code: string;
  url: string;
  amount: number;
  amount_paid: number;
  currency: string;
  description: string;
  conversation_id: string | null;
  contact_id: string | null;
  phone_e164: string | null;
  customer_name: string | null;
  status: PaymentStatus;
  paid_via: 'webhook' | 'manual' | 'refresh' | null;
  paid_at: string | null;
  expires_at: string | null;
  created_at: string;
  created_by_name?: string | null;
  send_error?: string | null;
}

export interface PaymentStats { days: number; requested: number; requested_amount: number; paid: number; collected: number }

export interface PublicPayment {
  provider: PaymentProvider;
  status: PaymentStatus;
  redirect_url?: string;
  business?: string;
  payee?: string;
  upi_id?: string | null;
  amount?: number;
  amount_label?: string;
  description?: string;
  reference?: string;
  expires_at?: string | null;
  upi_uri?: string | null;
}

export const DEFAULT_PAYMENT_MESSAGE = 'Hi {{first_name|there}}, here is your payment link for {{description}} ({{amount}}):\n{{link}}';

export const formatInr = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);

export const getPaymentSettings = () => api.get<PaymentSettings>('/whatsapp/payments/settings').then((r) => r.data);
export const savePaymentSettings = (body: Partial<{
  razorpay_key_id: string; razorpay_key_secret: string; razorpay_webhook_secret: string;
  upi_id: string; upi_payee_name: string; request_message: string; paid_reply: string;
}>) => api.put<PaymentSettings>('/whatsapp/payments/settings', body).then((r) => r.data);
export const listPayments = (params: { page?: number; per_page?: number; status?: string; conversation_id?: string; search?: string }) =>
  api.get<Paginated<PaymentLink>>('/whatsapp/payments', { params }).then((r) => r.data);
export const getPaymentStats = () => api.get<PaymentStats>('/whatsapp/payments/stats').then((r) => r.data);
export const createPaymentLink = (body: {
  provider: PaymentProvider; amount: number; description: string; conversation_id?: string;
  expires_in_hours?: number; send?: boolean; message?: string;
}) => api.post<PaymentLink>('/whatsapp/payments', body).then((r) => r.data);
export const markPaymentPaid = (id: string) => api.post<PaymentLink>(`/whatsapp/payments/${id}/mark-paid`).then((r) => r.data);
export const cancelPayment = (id: string) => api.post<PaymentLink>(`/whatsapp/payments/${id}/cancel`).then((r) => r.data);
export const refreshPayment = (id: string) => api.post<PaymentLink>(`/whatsapp/payments/${id}/refresh`).then((r) => r.data);

// ---------- Payment reminders (unpaid bills) ----------
export interface Bill {
  id: string; customer_name: string; phone_e164: string; invoice_no: string | null; amount: string | number; due_date: string;
  status: 'open' | 'paid' | 'cancelled'; paused: boolean; payment_url: string | null; reminders_sent: number;
  last_reminded_at: string | null; next_reminder_at: string | null; called_at: string | null; last_error: string | null;
  notes: string | null; paid_at: string | null; paid_via: 'link' | 'manual' | null; created_at: string;
}
export interface BillStats { outstanding: number; open_count: number; overdue: number; overdue_count: number; paid_this_month: number; paid_by_link: number }
export interface BillSettings {
  enabled: boolean; account_id: string | null; template_id: string | null; variable_mapping: Record<string, string>;
  message: string; days: number[]; link_provider: 'razorpay' | 'upi' | 'none';
  call: { enabled: boolean; agent_id: string | null; number_id: string | null; after_days_overdue: number };
}
export const listBills = (params: { page?: number; per_page?: number; status?: string; search?: string }) =>
  api.get<{ data: Bill[]; total: number; total_pages: number }>('/whatsapp/bills', { params }).then((r) => r.data);
export const getBillStats = () => api.get<BillStats>('/whatsapp/bills/stats').then((r) => r.data);
export const getBillSettings = () => api.get<BillSettings>('/whatsapp/bills/settings').then((r) => r.data);
export const saveBillSettings = (s: BillSettings) => api.put<BillSettings>('/whatsapp/bills/settings', s).then((r) => r.data);
export const importBills = (rows: Record<string, string>[]) =>
  api.post<{ added: number; updated: number; error_count: number; errors: { row: number; error: string }[] }>('/whatsapp/bills/import', { rows }).then((r) => r.data);
export const addBill = (b: { name: string; phone: string; invoice_no?: string; amount: string; due_date: string }) => api.post('/whatsapp/bills', b);
export const billAction = (id: string, action: 'paid' | 'cancel' | 'pause' | 'resume' | 'remind') => api.post<Bill>(`/whatsapp/bills/${id}/${action}`).then((r) => r.data);
export const deleteBill = (id: string) => api.delete(`/whatsapp/bills/${id}`);
