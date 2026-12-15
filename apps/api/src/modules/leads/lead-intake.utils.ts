// Pure helpers for lead intake: reading IndiaMART enquiries, pull windows, calling hours, sharing leads
// out and the qualifying questions. No DB or network here, so all of it is unit tested.
import { z } from 'zod/v4';
import type { LeadFields } from './leads.utils.js';

// ---------- Settings (organizations.settings.lead_intake) ----------

export const PHARMA_QUESTIONS = [
  'PCD franchise, third-party manufacturing or distribution?',
  'Which district and state?',
  'How much do they plan to invest?',
  'Do they have a drug licence?',
];

/** Ready-made follow-ups for pharma PCD / third-party enquiries (QR numbers send them as written). */
export const PHARMA_SEQUENCE = [
  { day: 1, message: 'Hello {{first_name|there}}, thank you for your enquiry about {{lead_product|our products}}. Did you get a chance to look at our product list? Reply here with any question and our team will help you.' },
  { day: 3, message: 'Hi {{first_name|there}}, we offer PCD franchise and third-party manufacturing with marketing support for our partners. Would you like our latest rates and scheme details? Just reply YES.' },
  { day: 7, message: 'Hello {{first_name|there}}, franchise districts are being allotted to new partners. Reply with your district name and we will check if it is still available for you.' },
  { day: 15, message: 'Hi {{first_name|there}}, checking in one last time. If you are still looking for a pharma franchise or third-party manufacturing, reply here and we will call you at a time that suits you.' },
];

const sequenceStepSchema = z.object({
  day: z.number().int().min(1).max(90),
  /** Sent as written on QR-linked numbers */
  message: z.string().trim().max(1024).default(''),
  /** Meta numbers need an approved template for each step */
  template_id: z.string().uuid().nullable().default(null),
  variable_mapping: z.record(z.string(), z.string().max(200)).default({}),
});
export type SequenceStep = z.infer<typeof sequenceStepSchema>;

export const leadIntakeSchema = z.object({
  /** Applies to leads from connected portals and the lead webhook. */
  whatsapp: z.object({
    enabled: z.boolean().default(false),
    account_id: z.string().uuid().nullable().default(null),
    template_id: z.string().uuid().nullable().default(null),
    /** Brochure / product list sent as the template's header (PDF or image link) */
    media_url: z.string().url().max(1000).nullable().default(null),
    media_type: z.enum(['document', 'image']).default('document'),
    variable_mapping: z.record(z.string(), z.string().max(200)).default({}),
  }).default({ enabled: false, account_id: null, template_id: null, media_url: null, media_type: 'document', variable_mapping: {} }),
  call: z.object({
    enabled: z.boolean().default(false),
    agent_id: z.string().uuid().nullable().default(null),
    number_id: z.string().uuid().nullable().default(null),
    delay_minutes: z.number().int().min(0).max(1440).default(5),
  }).default({ enabled: false, agent_id: null, number_id: null, delay_minutes: 5 }),
  notify: z.boolean().default(true),
  /** Share new leads out in turn between these people (empty = leave unassigned). */
  assign_user_ids: z.array(z.string().uuid()).max(50).default([]),
  /** What the AI should find out; answers are stored on the lead. */
  questions: z.array(z.string().trim().min(2).max(200)).max(8).default([]),
  /** Let the AI move obvious junk (job seekers, students, wrong product) to Lost. */
  auto_junk: z.boolean().default(false),
  /** Follow-up messages after the first reply, from the same WhatsApp number; they stop when the lead replies. */
  sequence: z.object({
    enabled: z.boolean().default(false),
    steps: z.array(sequenceStepSchema).max(8).default([]),
  }).default({ enabled: false, steps: [] }),
});
export type LeadIntake = z.infer<typeof leadIntakeSchema>;

export function readIntake(raw: unknown): LeadIntake {
  const parsed = leadIntakeSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : leadIntakeSchema.parse({});
}

// ---------- IndiaMART ----------

/** IndiaMART's CRM (pull) API. One call per 5 minutes per key, windows of at most 7 days. */
export const INDIAMART_URL = 'https://mapi.indiamart.com/wservce/crm/crmListing/v2/';
export const INDIAMART_MAX_WINDOW_MS = 7 * 24 * 3600_000;
export const INDIAMART_FIRST_PULL_MS = 24 * 3600_000;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const IST_MS = 5.5 * 3600_000;
const pad = (n: number) => String(n).padStart(2, '0');

/** IndiaMART wants India time as `dd-Mon-yyyyHH:mm:ss`, e.g. 15-Dec-202614:05:00. */
export function indiamartTime(d: Date): string {
  const t = new Date(d.getTime() + IST_MS);
  return `${pad(t.getUTCDate())}-${MONTHS[t.getUTCMonth()]}-${t.getUTCFullYear()}${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:${pad(t.getUTCSeconds())}`;
}

/** The next window to pull: from where we stopped (or a day back) to now, at most 7 days. */
export function pullWindow(syncedUntil: Date | null, now = new Date()): { from: Date; to: Date } {
  const earliest = now.getTime() - INDIAMART_MAX_WINDOW_MS + 60_000;
  const from = new Date(Math.max(syncedUntil ? syncedUntil.getTime() : now.getTime() - INDIAMART_FIRST_PULL_MS, earliest));
  return { from, to: now };
}

const QUERY_TYPES: Record<string, string> = { W: 'Direct enquiry', B: 'Buy lead', P: 'Phone call', V: 'Phone call', BIZ: 'Catalogue enquiry', WA: 'WhatsApp enquiry' };

const s = (v: unknown, max: number) => (typeof v === 'string' || typeof v === 'number') && String(v).trim()
  ? String(v).trim().slice(0, max) : undefined;

/** One IndiaMART enquiry (pull API RESPONSE row or push API RESPONSE object) as lead fields. */
export function parseIndiamartLead(r: Record<string, unknown>): (LeadFields & { city?: string; state?: string; product?: string; received_at?: string }) | null {
  const ref = s(r.UNIQUE_QUERY_ID, 100);
  if (!ref) return null;
  const phone = s(r.SENDER_MOBILE, 40)?.replace(/^\+91-/, '+91') || s(r.SENDER_MOBILE_ALT, 40)?.replace(/^\+91-/, '+91') || s(r.SENDER_PHONE, 40);
  const product = s(r.QUERY_PRODUCT_NAME, 200) || s(r.QUERY_MCAT_NAME, 200);
  const city = s(r.SENDER_CITY, 100);
  const state = s(r.SENDER_STATE, 100);
  const type = QUERY_TYPES[String(r.QUERY_TYPE ?? '')] || 'Enquiry';
  const body = s(String(r.QUERY_MESSAGE ?? '').replace(/<br\s*\/?>/gi, '\n'), 4000);
  const message = [
    product ? `${type}: ${product}` : type,
    [city, state].filter(Boolean).join(', ') || undefined,
    body || s(r.SUBJECT, 500),
  ].filter(Boolean).join('\n');
  return {
    external_ref: ref,
    source_detail: product ? `IndiaMART: ${product}`.slice(0, 200) : 'IndiaMART',
    name: s(r.SENDER_NAME, 255),
    email: s(r.SENDER_EMAIL, 255)?.toLowerCase() || s(r.SENDER_EMAIL_ALT, 255)?.toLowerCase(),
    phone,
    company: s(r.SENDER_COMPANY, 255),
    message,
    city, state, product,
    received_at: s(r.QUERY_TIME, 40),
  };
}

/**
 * IndiaMART's answer: { CODE, STATUS, MESSAGE, RESPONSE: [...] }. CODE 204 = no new leads,
 * 429 = called too soon, 401/403 = bad key. Returns the rows, or an error message.
 */
export function readIndiamartResponse(body: any): { rows: Record<string, unknown>[] } | { error: string; badKey: boolean; tooSoon: boolean } {
  const code = Number(body?.CODE);
  if (code === 200) return { rows: Array.isArray(body.RESPONSE) ? body.RESPONSE : [] };
  if (code === 204) return { rows: [] };
  const message = String(body?.MESSAGE || 'IndiaMART did not answer as expected').slice(0, 300);
  return { error: message, badKey: code === 401 || code === 403 || /key/i.test(message), tooSoon: code === 429 };
}

// ---------- Replies and calls ----------

/**
 * When an AI call to a new lead may start: after the delay, but only 9 am – 8 pm India time;
 * otherwise 9:00 the next morning.
 */
export function callTime(now: Date, delayMinutes: number): Date {
  const at = new Date(now.getTime() + delayMinutes * 60_000);
  const ist = new Date(at.getTime() + IST_MS);
  const hour = ist.getUTCHours();
  if (hour >= 9 && hour < 20) return at;
  const nine = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 9, 0, 0) - IST_MS);
  return hour < 9 ? nine : new Date(nine.getTime() + 24 * 3600_000);
}

/** Next person in turn. */
export function nextInTurn(userIds: string[], counter: number): string | null {
  return userIds.length ? userIds[((counter - 1) % userIds.length + userIds.length) % userIds.length] : null;
}

/** Answers the AI found, merged into what the lead already has (a filled answer is only replaced by a new non-empty one). */
export function mergeAnswers(current: Record<string, string> | null | undefined, answers: Array<{ question: string; answer: string }>, questions: string[]) {
  const out: Record<string, string> = { ...(current || {}) };
  const allowed = new Set(questions);
  for (const a of answers) {
    const answer = a.answer?.trim();
    if (!allowed.has(a.question) || !answer || /^(unknown|not mentioned|n\/a|none|-)$/i.test(answer)) continue;
    out[a.question] = answer.slice(0, 300);
  }
  return out;
}

// ---------- Follow-up sequence ----------

/** Steps in day order. */
export function orderedSteps(steps: SequenceStep[]): SequenceStep[] {
  return [...steps].sort((a, b) => a.day - b.day);
}

/** When step `index` (0-based, in day order) is due for a lead that arrived at `createdAt`: that day, 9 am – 8 pm India time. */
export function sequenceTime(createdAt: Date, steps: SequenceStep[], index: number): Date | null {
  const step = orderedSteps(steps)[index];
  if (!step) return null;
  return callTime(new Date(createdAt.getTime() + step.day * 24 * 3600_000), 0);
}

/** Why the sequence should stop now, or null to carry on. */
export function sequenceStopReason(lead: { status: string; assigned_to?: string | null }, repliedSince: boolean): string | null {
  if (repliedSince) return 'replied';
  if (lead.status === 'won' || lead.status === 'lost') return 'closed';
  if (lead.status === 'interested' || lead.status === 'negotiation') return 'moved on by the team';
  return null;
}
