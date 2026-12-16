import api from './client';

export type Cycle = 'monthly' | 'yearly';
export type BillingState = 'trial' | 'active' | 'paused' | 'legacy' | 'free';
export type ModuleKey = 'email' | 'whatsapp' | 'social' | 'voice';

export interface Plan {
  id: string;
  name: string;
  display_name: string;
  kind: 'bundle' | 'module' | 'legacy';
  module_key: ModuleKey | null;
  price_monthly: number;
  price_yearly: number;
  currency: string;
  tagline: string | null;
  highlights: string[];
  sort_order: number;
  max_contacts: number | null;
  max_emails_per_month: number | null;
  max_users: number | null;
  max_whatsapp_messages_per_month: number | null;
  max_whatsapp_accounts: number | null;
  max_ai_credits_per_month: number | null;
  max_call_minutes_per_month: number | null;
  max_concurrent_calls: number | null;
  max_voice_numbers: number | null;
  features: Record<string, boolean>;
}

export interface PaymentInstructions {
  upi_id: string | null;
  payee: string;
  upi_uri: string | null;
  bank_details: string | null;
  contact_email: string | null;
  reference: string;
}

export interface PlanRequest {
  id: string;
  org_id: string;
  bundle_plan_id: string | null;
  module_plan_ids: string[];
  kind: 'plan' | 'topup';
  topup_key: string | null;
  cycle: Cycle | null;
  amount: number;
  currency: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  customer_note: string | null;
  payment_ref: string | null;
  paid_marked_at: string | null;
  admin_note: string | null;
  handled_at: string | null;
  created_at: string;
  reference: string;
  plan_names: string[];
  payment: PaymentInstructions | null;
  // super-admin list only
  org_name?: string;
  org_cycle?: string | null;
  org_expires_at?: string | null;
  org_trial_ends_at?: string | null;
  user_name?: string | null;
  user_email?: string | null;
}

export interface Meter { used: number; limit: number | null }

export interface BillingInfo {
  razorpay_enabled?: boolean;
  state: BillingState;
  cycle: 'trial' | Cycle | null;
  period_end: string | null;
  days_left: number | null;
  trial_ends_at: string | null;
  plan_expires_at: string | null;
  plans: Plan[];
  modules: Record<string, { enabled: boolean; in_plan: boolean; switched_on: boolean }>;
  usage: Record<'contacts' | 'users' | 'emails' | 'whatsapp' | 'ai_credits' | 'call_minutes', Meter>;
  pending_request: PlanRequest | null;
  pending_topup: PlanRequest | null;
  topup_packs: TopupPack[];
  topups_this_month: { topup_key: string; label: string; topup_ai_credits: number; topup_call_minutes: number; handled_at: string }[];
  recent_requests: PlanRequest[];
  payment_configured: boolean;
}

export interface TopupPack { key: string; label: string; ai_credits: number; call_minutes: number; price: number }

/** "Monthly", "Yearly" or "Top-up" for a request. */
export const requestKindLabel = (r: Pick<PlanRequest, 'kind' | 'cycle'>) =>
  r.kind === 'topup' ? 'Top-up for this month' : r.cycle === 'yearly' ? 'Yearly' : 'Monthly';

/** What the customer picked: one bundle, or their own set of modules. */
export type Selection = { plan: string } | { modules: ModuleKey[] };

export const MODULE_ORDER: ModuleKey[] = ['email', 'whatsapp', 'social', 'voice'];

/** Limits of 1e12 or more come from "unlimited" plans. */
export const isUnlimited = (n: number | null | undefined) => n === null || n === undefined || n >= 1e11;

export const formatINR = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

export const formatCount = (n: number | null | undefined) =>
  isUnlimited(n) ? 'Unlimited' : new Intl.NumberFormat('en-IN').format(n as number);

export const priceOf = (p: Plan, cycle: Cycle) => (cycle === 'yearly' ? p.price_yearly : p.price_monthly);

/** Price of a selection for the cycle (same maths as the server's quote). */
export function quote(plans: Plan[], sel: Selection, cycle: Cycle): number {
  if ('plan' in sel) {
    const b = plans.find((p) => p.kind === 'bundle' && p.name === sel.plan);
    return b ? priceOf(b, cycle) : 0;
  }
  return plans.filter((p) => p.kind === 'module' && p.module_key && sel.modules.includes(p.module_key))
    .reduce((sum, p) => sum + priceOf(p, cycle), 0);
}

/** The cheapest bundle that costs no more than this module mix (to suggest it instead). */
export function cheaperBundle(plans: Plan[], modules: ModuleKey[], cycle: Cycle): Plan | null {
  if (modules.length < 2) return null;
  const total = quote(plans, { modules }, cycle);
  const bundles = plans.filter((p) => p.kind === 'bundle')
    .filter((b) => modules.every((m) => b.features?.[m] !== false))
    .sort((a, b) => priceOf(a, cycle) - priceOf(b, cycle));
  const b = bundles[0];
  return b && priceOf(b, cycle) <= total ? b : null;
}

export const STATE_LABELS: Record<BillingState, string> = {
  trial: 'Free trial',
  active: 'Active',
  paused: 'Paused',
  legacy: 'Active',
  free: 'Free plan',
};

/** The ₹0 plan: switched to straight away, never paid for. */
export const isFreePlan = (p: Pick<Plan, 'price_monthly' | 'price_yearly'> | null | undefined) =>
  !!p && Number(p.price_monthly) === 0 && Number(p.price_yearly) === 0;

export const billingApi = {
  plans: () => api.get<{ data: Plan[] }>('/billing/plans').then((r) => r.data.data),
  get: () => api.get<BillingInfo>('/billing').then((r) => r.data),
  switchTrial: (sel: Selection) => api.post<BillingInfo>('/billing/trial', sel).then((r) => r.data),
  request: (sel: Selection, cycle: Cycle, note?: string) =>
    api.post<PlanRequest>('/billing/request', { ...sel, cycle, note: note || undefined }).then((r) => r.data),
  razorpayOrder: (id: string) => api.post<RazorpayOrder>(`/billing/request/${id}/razorpay`).then((r) => r.data),
  razorpayConfirm: (body: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) =>
    api.post<{ status: string }>('/billing/razorpay/confirm', body).then((r) => r.data),
  markPaid: (id: string, payment_ref: string) =>
    api.post<PlanRequest>(`/billing/request/${id}/paid`, { payment_ref }).then((r) => r.data),
  cancel: (id: string) => api.post(`/billing/request/${id}/cancel`),
  switchFree: () => api.post<BillingInfo>('/billing/free').then((r) => r.data),
  topups: () => api.get<{ data: TopupPack[] }>('/billing/topups').then((r) => r.data.data),
  requestTopup: (pack: string, note?: string) =>
    api.post<PlanRequest>('/billing/topup', { pack, note: note || undefined }).then((r) => r.data),
};

export const planRequestsAdminApi = {
  list: (status?: string) =>
    api.get<{ data: PlanRequest[]; pending: number }>('/super-admin/plan-requests', { params: { status } }).then((r) => r.data),
  approve: (id: string, body: { payment_ref?: string; cycle?: Cycle; admin_note?: string }) =>
    api.post<PlanRequest>(`/super-admin/plan-requests/${id}/approve`, body).then((r) => r.data),
  reject: (id: string, admin_note: string) =>
    api.post<PlanRequest>(`/super-admin/plan-requests/${id}/reject`, { admin_note }).then((r) => r.data),
};

export interface RazorpayOrder {
  key_id: string; order_id: string; amount: number; currency: string; name: string; description: string;
  prefill: { name: string; email: string }; notes: Record<string, string>;
}

/** Load Razorpay's checkout script once. */
export function loadRazorpay(): Promise<any> {
  const w = window as any;
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error('Razorpay did not load')));
    s.onerror = () => reject(new Error('Could not load Razorpay. Check your internet connection.'));
    document.body.appendChild(s);
  });
}
