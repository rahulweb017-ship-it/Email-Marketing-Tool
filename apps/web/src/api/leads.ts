import api from './client';

export type LeadSource = 'whatsapp' | 'call' | 'email' | 'website' | 'social' | 'ads' | 'manual' | 'api' | 'indiamart' | 'tradeindia' | 'justdial';
export type LeadStatus = 'new' | 'contacted' | 'interested' | 'negotiation' | 'won' | 'lost';
export type Temperature = 'hot' | 'warm' | 'cold';

/** Pipeline stages, in order */
export const LEAD_STAGES: { value: LeadStatus; label: string; color: string }[] = [
  { value: 'new', label: 'New', color: 'bg-blue-100 text-blue-700' },
  { value: 'contacted', label: 'Contacted', color: 'bg-indigo-100 text-indigo-700' },
  { value: 'interested', label: 'Interested', color: 'bg-amber-100 text-amber-700' },
  { value: 'negotiation', label: 'Negotiation', color: 'bg-purple-100 text-purple-700' },
  { value: 'won', label: 'Won', color: 'bg-green-100 text-green-700' },
  { value: 'lost', label: 'Lost', color: 'bg-gray-100 text-gray-600' },
];
export const stageLabel = (s: string) => LEAD_STAGES.find((x) => x.value === s)?.label ?? s;
export const stageColor = (s: string) => LEAD_STAGES.find((x) => x.value === s)?.color ?? 'bg-gray-100 text-gray-600';
export const isClosedStage = (s: string) => s === 'won' || s === 'lost';

export const TEMPERATURE_STYLES: Record<Temperature, { label: string; active: string; dot: string }> = {
  hot: { label: 'Hot', active: 'bg-red-600 text-white border-red-600', dot: 'bg-red-500' },
  warm: { label: 'Warm', active: 'bg-amber-500 text-white border-amber-500', dot: 'bg-amber-400' },
  cold: { label: 'Cold', active: 'bg-sky-600 text-white border-sky-600', dot: 'bg-sky-400' },
};

export const formatMoney = (v: number | string | null | undefined, currency = 'INR') => {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  if (!Number.isFinite(n)) return '';
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(n);
};

export interface LeadQualification {
  score: number; summary: string; need: string; budget: string; timeline: string;
  missing_info: string[]; suggested_status: string; next_step: string; reply_draft: string;
}

export interface Lead {
  id: string; source: LeadSource; source_detail: string | null;
  name: string | null; email: string | null; phone: string | null; company: string | null; message: string | null;
  status: LeadStatus; score: number | null; temperature: Temperature | null; temperature_set_by: 'ai' | 'user' | null;
  ai_summary: string | null; contact_id: string | null; conversation_id: string | null;
  value: string | number | null; currency: string; tags: string[]; follow_up_at: string | null; follow_up_note: string | null;
  assigned_to: string | null; assigned_name: string | null; lost_reason: string | null; stage_changed_at: string | null;
  campaign_type: 'email' | 'whatsapp' | null; campaign_id: string | null;
  last_activity_at: string; created_at: string;
  sequence_step?: number; sequence_next_at?: string | null; sequence_ended?: string | null;
  /** Answers to the qualifying questions (question → answer) */
  fields?: Record<string, string> | null; first_reply_at?: string | null;
}

export interface LeadEvent { id: number; type: string; body: string | null; created_at: string; user_name: string | null }
export interface LeadDetail extends Lead {
  notes: string | null; ai_qualification: LeadQualification | null; ai_qualified_at: string | null;
  won_at: string | null; campaign_name: string | null; events: LeadEvent[];
}

export interface LeadStats {
  by_status: Partial<Record<LeadStatus, number>>; by_source: Partial<Record<LeadSource, number>>;
  hot_open: number; overdue: number; due_today: number; pipeline_value: number; won_value: number;
}

export interface LeadFilters {
  status?: string; source?: string; temperature?: string; search?: string;
  owner?: string; tag?: string; due?: string; sort?: string;
}

export interface LeadUpdate {
  status: LeadStatus; temperature: Temperature | null; value: number | null; lost_reason: string | null;
  tags: string[]; follow_up_at: string | null; follow_up_note: string | null; assigned_to: string | null;
  notes: string | null; name: string; email: string; phone: string; company: string;
}

export interface LeadBadge {
  id: string; status: LeadStatus; temperature: Temperature | null; value: string | number | null;
  contact_id: string | null; conversation_id: string | null; follow_up_at: string | null;
}

export interface LeadRules {
  wa_reply: boolean; wa_button: boolean; email_click: boolean; temperature: Temperature; assign_to: string | null;
}

export interface TeamMember { id: string; name: string | null; email: string; role: string }

export const listLeads = (params: LeadFilters & { page?: number }) =>
  api.get<{ data: Lead[]; total: number; total_pages: number }>('/leads', { params: { per_page: 25, ...params } }).then((r) => r.data);
export const getLeadBoard = (params: LeadFilters) => api.get<{ data: Lead[] }>('/leads/board', { params }).then((r) => r.data.data);
export const getLeadStats = () => api.get<LeadStats>('/leads/stats').then((r) => r.data);
export const getLeadTeam = () => api.get<{ data: TeamMember[] }>('/leads/team').then((r) => r.data.data);
export const getLead = (id: string) => api.get<LeadDetail>(`/leads/${id}`).then((r) => r.data);
export const createLead = (input: { name?: string; email?: string; phone?: string; company?: string; message?: string }) =>
  api.post<LeadDetail>('/leads', input).then((r) => r.data);
export const updateLead = (id: string, input: Partial<LeadUpdate>) => api.patch<LeadDetail>(`/leads/${id}`, input).then((r) => r.data);
export const deleteLead = (id: string) => api.delete(`/leads/${id}`);
export const addLeadNote = (id: string, body: string) => api.post<LeadDetail>(`/leads/${id}/notes`, { body }).then((r) => r.data);
export const convertLead = (id: string, list_ids?: string[]) => api.post<LeadDetail>(`/leads/${id}/convert`, { list_ids }).then((r) => r.data);
export const qualifyLead = (id: string) => api.post<LeadDetail>(`/leads/${id}/qualify`).then((r) => r.data);
export const replyLeadWhatsApp = (id: string, body: string) => api.post<LeadDetail>(`/leads/${id}/whatsapp-reply`, { body }).then((r) => r.data);
export const getLeadWebhook = () => api.get<{ url: string }>('/leads/webhook').then((r) => r.data);
export const rotateLeadWebhook = () => api.post<{ url: string }>('/leads/webhook/rotate').then((r) => r.data);

export interface MarkLeadInput {
  contact_id?: string; conversation_id?: string; temperature?: Temperature; status?: LeadStatus;
  value?: number | null; note?: string; follow_up_at?: string | null;
  campaign_type?: 'email' | 'whatsapp'; campaign_id?: string;
}
export const markLead = (input: MarkLeadInput) => api.post<LeadDetail>('/leads/mark', input).then((r) => r.data);
export const lookupLeads = (ids: { contact_ids?: string[]; conversation_ids?: string[] }) =>
  api.get<{ data: LeadBadge[] }>('/leads/lookup', {
    params: { contact_ids: ids.contact_ids?.join(',') || undefined, conversation_ids: ids.conversation_ids?.join(',') || undefined },
  }).then((r) => r.data.data);
export const markCampaignLeads = (input: { campaign_type: 'email' | 'whatsapp'; campaign_id: string; who: string; temperature: Temperature }) =>
  api.post<{ created: number; skipped: number; total: number; capped: boolean }>('/leads/mark-campaign', input).then((r) => r.data);
export interface LeadIntake {
  whatsapp: { enabled: boolean; account_id: string | null; template_id: string | null; media_url: string | null; media_type: 'document' | 'image'; variable_mapping: Record<string, string> };
  call: { enabled: boolean; agent_id: string | null; number_id: string | null; delay_minutes: number };
  notify: boolean; assign_user_ids: string[]; questions: string[]; auto_junk: boolean;
  sequence: { enabled: boolean; steps: SequenceStep[] };
}
export interface SequenceStep { day: number; message: string; template_id: string | null; variable_mapping: Record<string, string> }
export interface LeadSourceRow {
  id: string; kind: 'indiamart'; name: string; push_url: string; status: 'active' | 'error' | 'paused';
  last_error: string | null; last_synced_at: string | null; last_lead_at: string | null; leads_imported: number;
}
export interface IntakeReportRow { source: LeadSource; leads: number; hot: number; won: number; junk: number; replied: number; median_reply_seconds: number | null }
export const getLeadIntake = () =>
  api.get<{ settings: LeadIntake; sources: LeadSourceRow[]; presets: { pharma: string[]; pharma_sequence: { day: number; message: string }[] } }>('/leads/intake').then((r) => r.data);
export const saveLeadIntake = (s: LeadIntake) => api.put<LeadIntake>('/leads/intake', s).then((r) => r.data);
export const getIntakeReport = () => api.get<IntakeReportRow[]>('/leads/intake/report').then((r) => r.data);
export const connectIndiamart = (key: string) => api.post<LeadSourceRow>('/leads/sources/indiamart', { key }).then((r) => r.data);
export const pauseLeadSource = (id: string, pause: boolean) => api.post(`/leads/sources/${id}/${pause ? 'pause' : 'resume'}`);
export const deleteLeadSource = (id: string) => api.delete(`/leads/sources/${id}`);

export const getLeadRules = () => api.get<LeadRules>('/leads/rules').then((r) => r.data);
export const saveLeadRules = (rules: LeadRules) => api.put<LeadRules>('/leads/rules', rules).then((r) => r.data);
