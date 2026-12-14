import api from './client';

export interface SendCounts { sent: number; bounced: number; complaints: number; blocked: number }
export interface Hold { reason: string; at: string; by: string }
export type Level = 'ok' | 'warning' | 'critical';

export interface SenderAccount {
  org_id: string;
  org_name: string;
  org_status: string;
  created_at: string;
  trusted: boolean;
  hold: Hold | null;
  level: Level;
  issues: { kind: string; level: Level; message: string }[];
  day: SendCounts;
  week: SendCounts;
  bounce_rate: string;
  complaint_rate: string;
  block_rate: string;
}

export interface SenderAlert {
  id: string;
  org_id: string;
  org_name: string;
  kind: 'bounce_rate' | 'complaint_rate' | 'block_rate' | 'new_account_review' | 'list_quality';
  level: 'warning' | 'critical';
  message: string;
  metrics: Record<string, unknown> | null;
  status: 'open' | 'resolved' | 'dismissed';
  created_at: string;
  updated_at: string;
  email_hold: Hold | null;
  email_trusted_at: string | null;
}

export const senderHealthApi = {
  get: (status = 'open') =>
    api.get<{ accounts: SenderAccount[]; alerts: SenderAlert[]; open: number }>('/super-admin/sender-health', { params: { status } }).then((r) => r.data),
  count: () => api.get<{ open: number }>('/super-admin/sender-health/count').then((r) => r.data.open),
  dismiss: (id: string) => api.post(`/super-admin/sender-health/alerts/${id}/dismiss`),
  pause: (orgId: string, reason: string) => api.post(`/super-admin/sender-health/${orgId}/pause`, { reason }),
  resume: (orgId: string) => api.post(`/super-admin/sender-health/${orgId}/resume`),
  trust: (orgId: string) => api.post(`/super-admin/sender-health/${orgId}/trust`),
};
