import api from './client';

export const getContactConsent = (contactId: string) =>
  api.get(`/consent/contacts/${contactId}/consent`);

export const grantConsent = (contactId: string, data: { consent_type: string; source: string }) =>
  api.post(`/consent/contacts/${contactId}/consent`, data);

export const revokeConsent = (contactId: string, type: string) =>
  api.delete(`/consent/contacts/${contactId}/consent/${type}`);

export const exportConsent = () =>
  api.get('/consent/export');

export const getConsentOverview = () =>
  api.get('/consent/overview');

export const getRecentConsentChanges = () =>
  api.get('/consent/recent-changes');

export type MarketingConsentType = 'email_marketing' | 'whatsapp_marketing' | 'voice_marketing';

/** Record consent for every member of a list, or for specific contacts. Opted-out people are skipped server-side. */
export const bulkGrantConsent = (data: { consent_type: MarketingConsentType; list_id?: string; contact_ids?: string[]; source?: string }) =>
  api.post<{ matched: number; result: { granted: number; total: number } }>('/consent/bulk', data);
