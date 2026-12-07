import api from './client';

export type VoiceProvider = 'plivo' | 'twilio';
export type CallStatus = 'queued' | 'dialing' | 'ringing' | 'in_progress' | 'completed' | 'no_answer' | 'busy' | 'failed' | 'canceled';
export type CallOutcome =
  | 'interested' | 'not_interested' | 'callback_requested' | 'do_not_call' | 'wrong_number'
  | 'voicemail' | 'transferred' | 'completed' | 'no_conversation';

export const LANGUAGES: Record<string, string> = {
  'hi-IN': 'Hindi',
  'en-IN': 'English (India)',
  'ta-IN': 'Tamil',
  'te-IN': 'Telugu',
  'kn-IN': 'Kannada',
};

export interface VoiceOption { id: string; label: string; languages: string[]; tier: 'flash' | 'classic' }

const ALL_LANGUAGES = Object.keys(LANGUAGES);
const flash = (id: string, label: string, languages: string[]): VoiceOption => ({ id, label, languages, tier: 'flash' });
const classic = (id: string, label: string): VoiceOption => ({ id, label, languages: ALL_LANGUAGES, tier: 'classic' });

/**
 * Mirrors SUGGESTED_VOICES in apps/api/src/modules/voice/speech/sarvam.ts. Flash voices cost a third less
 * than classic ones; "Hinglish" voices mix Hindi and English the way most callers do.
 */
export const VOICES: VoiceOption[] = [
  flash('simran_enhi_customer', 'Simran, Hinglish customer care (female)', ['hi-IN', 'en-IN']),
  flash('ishita_enhi_customer', 'Ishita, Hinglish customer care (female)', ['hi-IN', 'en-IN']),
  flash('shalini_enhi_customer', 'Shalini, Hinglish customer care (female)', ['hi-IN', 'en-IN']),
  flash('sunny_enhi_customer', 'Sunny, Hinglish customer care (male)', ['hi-IN', 'en-IN']),
  flash('shubh_enhi_banking', 'Shubh, Hinglish banking (male)', ['hi-IN', 'en-IN']),
  flash('ritu_hi_customer', 'Ritu, Hindi customer care (female)', ['hi-IN']),
  flash('simran_hi_sales', 'Simran, Hindi sales (female)', ['hi-IN']),
  flash('aarti_hi_customer', 'Aarti, Hindi customer care (female)', ['hi-IN']),
  flash('shubh_hi_customer', 'Shubh, Hindi customer care (male)', ['hi-IN']),
  flash('aditya_hi_sales', 'Aditya, Hindi sales (male)', ['hi-IN']),
  flash('tarun_hi_sales', 'Tarun, Hindi sales (male)', ['hi-IN']),
  flash('simran_en_customer', 'Simran, English customer care (female)', ['en-IN']),
  flash('neha_en_customer', 'Neha, English customer care (female)', ['en-IN']),
  flash('shalini_en_customer', 'Shalini, English customer care (female)', ['en-IN']),
  flash('dev_en_conversational', 'Dev, English conversational (male)', ['en-IN']),
  flash('gokul_ta_narration', 'Gokul, Tamil (male)', ['ta-IN']),
  flash('vijay_ta_narration', 'Vijay, Tamil (male)', ['ta-IN']),
  flash('aravind_ta_ads', 'Aravind, Tamil (male)', ['ta-IN']),
  flash('kavitha_te_conversation', 'Kavitha, Telugu (female)', ['te-IN']),
  flash('pooja_te_conversation', 'Pooja, Telugu (female)', ['te-IN']),
  flash('tarun_te_narration', 'Tarun, Telugu (male)', ['te-IN']),
  flash('chaitra_kn_conversation', 'Chaitra, Kannada (female)', ['kn-IN']),
  flash('chetan_kn_conversation', 'Chetan, Kannada (male)', ['kn-IN']),
  classic('priya', 'Priya, classic (female)'),
  classic('ritu', 'Ritu, classic (female)'),
  classic('neha', 'Neha, classic (female)'),
  classic('shubh', 'Shubh, classic (male)'),
  classic('aditya', 'Aditya, classic (male)'),
  classic('rahul', 'Rahul, classic (male)'),
];

/** Same defaults as DEFAULT_VOICES in apps/api/src/modules/voice/voice.utils.ts. */
export const DEFAULT_VOICES: Record<string, string> = {
  'hi-IN': 'simran_enhi_customer',
  'en-IN': 'simran_en_customer',
  'ta-IN': 'gokul_ta_narration',
  'te-IN': 'kavitha_te_conversation',
  'kn-IN': 'chaitra_kn_conversation',
};

export const voiceFor = (voices: Record<string, string>, lang: string) => voices[lang] || DEFAULT_VOICES[lang] || DEFAULT_VOICES['hi-IN'];

/** Short name for a voice id, e.g. "Simran". */
export const voiceName = (id: string) => VOICES.find((v) => v.id === id)?.label.split(',')[0] || id;

export interface VoiceAccount { id: string; provider: VoiceProvider; name: string; status: string; last_error: string | null; created_at: string }

export interface VoiceNumber {
  id: string;
  account_id: string;
  account_name: string;
  provider: VoiceProvider;
  phone_e164: string;
  label: string | null;
  caller_id_type: 'regular' | '140' | '160';
  inbound_agent_id: string | null;
  inbound_agent_name: string | null;
  inbound_url: string;
  is_active: boolean;
}

export interface ExtractionField { key: string; label: string; description?: string }

/** A WhatsApp message the agent may send during a call, when the caller agrees. */
export interface AgentWhatsAppMessage {
  key: string;
  label: string;
  when: string;
  body: string | null;
  template_id: string | null;
  media_url: string | null;
}

export interface VoiceAgent {
  id: string;
  name: string;
  agent_name: string;
  goal: string;
  greeting: string;
  instructions: string;
  knowledge: string;
  default_language: string;
  languages: string[];
  voices: Record<string, string>;
  pace: number;
  max_duration_s: number;
  transfer_number: string | null;
  extraction_fields: ExtractionField[];
  whatsapp_account_id: string | null;
  whatsapp_messages: AgentWhatsAppMessage[];
  is_active: boolean;
  calls?: number;
  created_at: string;
}

export type AgentInput = Omit<VoiceAgent, 'id' | 'calls' | 'created_at'>;

export interface CallRow {
  id: string;
  direction: 'outbound' | 'inbound';
  source: string;
  status: CallStatus;
  outcome: CallOutcome | null;
  sentiment: 'positive' | 'neutral' | 'negative' | null;
  summary: string | null;
  language: string | null;
  from_e164: string;
  to_e164: string;
  duration_s: number | null;
  attempt: number;
  created_at: string;
  answered_at: string | null;
  ended_at: string | null;
  error: string | null;
  contact_id: string | null;
  lead_id: string | null;
  campaign_id: string | null;
  agent_name: string | null;
  campaign_name: string | null;
  first_name: string | null;
  last_name: string | null;
}

export interface CallTurn { id: number; role: 'agent' | 'user' | 'tool'; text: string; language: string | null; at_ms: number; latency_ms: number | null; interrupted: boolean }

export interface CallDetail extends CallRow {
  extracted: Record<string, string>;
  flags: Record<string, any>;
  recording_url: string | null;
  end_reason: string | null;
  billed_minutes: number;
  avg_latency_ms: number | null;
  contact_email: string | null;
  turns: CallTurn[];
}

export interface VoiceCampaign {
  id: string;
  name: string;
  agent_id: string | null;
  number_id: string | null;
  agent_name?: string | null;
  number_e164?: string | null;
  call_type: 'transactional' | 'promotional';
  require_consent: boolean;
  state: string;
  schedule_at: string | null;
  window_start: string;
  window_end: string;
  max_concurrent: number;
  max_attempts: number;
  retry_delay_min: number;
  failure_reason: string | null;
  stat_total: number;
  stat_skipped: number;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  list_ids?: string[];
  lists?: Array<{ id: string; name: string }>;
  queued?: number; live?: number; answered?: number; unanswered?: number; failed?: number; interested?: number; minutes?: number;
  stats?: { queued: number; live: number; answered: number; unanswered: number; failed: number; interested: number; minutes: number };
  outcomes?: Record<string, number>;
}

export interface CampaignInput {
  name: string;
  agent_id: string;
  number_id: string;
  list_ids: string[];
  call_type: 'transactional' | 'promotional';
  require_consent: boolean;
  window_start: string;
  window_end: string;
  max_concurrent: number;
  max_attempts: number;
  retry_delay_min: number;
}

export interface VoiceOverview {
  days: number;
  totals: { total: number; answered: number; talk_seconds: number; avg_duration_s: number; avg_latency_ms: number | null };
  by_status: Record<string, number>;
  by_outcome: Record<string, number>;
  by_language: Record<string, number>;
  live_calls: number;
  usage: { minutes_used: number; minutes_limit: number; max_concurrent_calls: number; max_voice_numbers: number };
  setup: { speech_configured: boolean; ai_configured: boolean; public_url: string; public_url_ok: boolean };
}

export interface Paginated<T> { data: T[]; total: number; page: number; per_page: number; total_pages: number }

export const getVoiceOverview = (days = 30) => api.get<VoiceOverview>('/voice/overview', { params: { days } }).then((r) => r.data);

// Accounts & numbers
export const listVoiceAccounts = () => api.get<{ data: VoiceAccount[] }>('/voice/accounts').then((r) => r.data.data);
export const createVoiceAccount = (body: { provider: VoiceProvider; name: string; credentials: Record<string, string> }) =>
  api.post<VoiceAccount>('/voice/accounts', body).then((r) => r.data);
export const deleteVoiceAccount = (id: string) => api.delete(`/voice/accounts/${id}`);
export const listVoiceNumbers = () => api.get<{ data: VoiceNumber[] }>('/voice/numbers').then((r) => r.data.data);
export const createVoiceNumber = (body: { account_id: string; phone: string; label?: string; caller_id_type: string; inbound_agent_id?: string | null }) =>
  api.post<VoiceNumber>('/voice/numbers', body).then((r) => r.data);
export const updateVoiceNumber = (id: string, body: Partial<Pick<VoiceNumber, 'label' | 'caller_id_type' | 'inbound_agent_id' | 'is_active'>>) =>
  api.patch<VoiceNumber>(`/voice/numbers/${id}`, body).then((r) => r.data);
export const deleteVoiceNumber = (id: string) => api.delete(`/voice/numbers/${id}`);

// Agents
const parseAgent = (a: any): VoiceAgent => ({
  ...a,
  languages: typeof a.languages === 'string' ? JSON.parse(a.languages) : a.languages || [],
  voices: typeof a.voices === 'string' ? JSON.parse(a.voices) : a.voices || {},
  extraction_fields: typeof a.extraction_fields === 'string' ? JSON.parse(a.extraction_fields) : a.extraction_fields || [],
  whatsapp_messages: typeof a.whatsapp_messages === 'string' ? JSON.parse(a.whatsapp_messages) : a.whatsapp_messages || [],
  whatsapp_account_id: a.whatsapp_account_id ?? null,
  pace: Number(a.pace ?? 1),
});
export const listVoiceAgents = () => api.get<{ data: any[] }>('/voice/agents').then((r) => r.data.data.map(parseAgent));
export const getVoiceAgent = (id: string) => api.get(`/voice/agents/${id}`).then((r) => parseAgent(r.data));
export const createVoiceAgent = (body: Partial<AgentInput>) => api.post('/voice/agents', body).then((r) => parseAgent(r.data));
export const updateVoiceAgent = (id: string, body: Partial<AgentInput>) => api.patch(`/voice/agents/${id}`, body).then((r) => parseAgent(r.data));
export const deleteVoiceAgent = (id: string) => api.delete(`/voice/agents/${id}`);
/** Start a talk-in-the-browser test; connect to `stream_path` on this site with a WebSocket. */
export const startBrowserTest = (agentId: string, phone?: string | null) =>
  api.post<{ call_id: string; stream_path: string }>(`/voice/agents/${agentId}/browser-test`, { phone: phone || null }).then((r) => r.data);
export const previewVoice = (body: { language: string; speaker: string; text?: string; pace?: number }) =>
  api.post('/voice/voices/preview', body, { responseType: 'blob' }).then((r) => r.data as Blob);

// Calls
export const listCalls = (params: Record<string, string | number | undefined>) =>
  api.get<Paginated<CallRow>>('/voice/calls', { params }).then((r) => r.data);
export const getCall = (id: string) => api.get<CallDetail>(`/voice/calls/${id}`).then((r) => {
  const c: any = r.data;
  return { ...c, extracted: typeof c.extracted === 'string' ? JSON.parse(c.extracted) : c.extracted || {}, flags: typeof c.flags === 'string' ? JSON.parse(c.flags) : c.flags || {} } as CallDetail;
});
export const startCall = (body: { agent_id: string; number_id: string; to?: string; contact_id?: string }) =>
  api.post<CallRow>('/voice/calls', body).then((r) => r.data);
export const hangupCall = (id: string) => api.post(`/voice/calls/${id}/hangup`).then((r) => r.data);

// Campaigns
export const listVoiceCampaigns = (params: { page?: number; per_page?: number; state?: string }) =>
  api.get<Paginated<VoiceCampaign>>('/voice/campaigns', { params }).then((r) => r.data);
export const getVoiceCampaign = (id: string) => api.get<VoiceCampaign>(`/voice/campaigns/${id}`).then((r) => r.data);
export const createVoiceCampaign = (body: CampaignInput) => api.post<VoiceCampaign>('/voice/campaigns', body).then((r) => r.data);
export const updateVoiceCampaign = (id: string, body: Partial<CampaignInput>) => api.patch<VoiceCampaign>(`/voice/campaigns/${id}`, body).then((r) => r.data);
export const deleteVoiceCampaign = (id: string) => api.delete(`/voice/campaigns/${id}`);
export const previewVoiceCampaign = (id: string) =>
  api.get<{
    list_members: number; eligible: number; skipped: number; estimated_hours: number;
    skipped_reasons?: { no_phone: number; opted_out: number; no_consent: number; duplicate_phone: number };
  }>(`/voice/campaigns/${id}/preview`).then((r) => r.data);
export const startVoiceCampaign = (id: string, schedule_at?: string) => api.post<VoiceCampaign>(`/voice/campaigns/${id}/start`, { schedule_at }).then((r) => r.data);
export const pauseVoiceCampaign = (id: string) => api.post(`/voice/campaigns/${id}/pause`).then((r) => r.data);
export const resumeVoiceCampaign = (id: string) => api.post(`/voice/campaigns/${id}/resume`).then((r) => r.data);
export const cancelVoiceCampaign = (id: string) => api.post(`/voice/campaigns/${id}/cancel`).then((r) => r.data);

export function apiError(err: unknown, fallback: string): string {
  return (err as any)?.response?.data?.message || fallback;
}

/** Browser tests store this instead of a phone number. */
export const isBrowserNumber = (phone: string | null | undefined) => phone === 'browser';
export const displayPhone = (phone: string | null | undefined) => (isBrowserNumber(phone) ? 'Browser test' : phone || '');

export function formatDuration(s: number | null | undefined): string {
  if (!s) return '0:00';
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const OUTCOME_LABELS: Record<string, string> = {
  interested: 'Interested',
  not_interested: 'Not interested',
  callback_requested: 'Callback requested',
  do_not_call: 'Do not call',
  wrong_number: 'Wrong number',
  voicemail: 'Voicemail',
  transferred: 'Transferred to team',
  completed: 'Completed',
  no_conversation: 'No conversation',
};
