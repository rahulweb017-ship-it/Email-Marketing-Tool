// Leads: every enquiry from WhatsApp, email, website forms, calls, social and ads, as a sales pipeline
// (New → Contacted → Interested → Negotiation → Won / Lost).
import crypto from 'crypto';
import { db } from '../../config/database.js';
import { leadQualifyQueue } from '../../config/queue.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import type { PaginationParams } from '../../shared/utils/pagination.js';
import { toE164 } from '../../shared/utils/phone.js';
import { enrollContact } from '../automation/automation-enroll.js';
import { createContact } from '../contacts/contact.service.js';
import { addSubscribers } from '../lists/list.service.js';
import { createNotification } from '../notifications/notification.service.js';
import { leadRulesSchema, type LeadRules } from './leads.schema.js';
import {
  CLOSED_STATUSES, OPEN_STATUSES, STAGE_LABELS, isValidEmail, matchesLeadTrigger, parseAudienceWho, splitName,
  type LeadFields, type LeadStatus, type LeadTriggerEvent,
} from './leads.utils.js';

export interface UpsertLeadInput extends LeadFields {
  source: string;
  contact_id?: string | null;
  conversation_id?: string | null;
  temperature?: 'hot' | 'warm' | 'cold' | null;
  temperature_set_by?: 'ai' | 'user';
  assigned_to?: string | null;
  campaign_type?: 'email' | 'whatsapp' | null;
  campaign_id?: string | null;
  /** Queue an AI qualification once the lead settles. */
  qualify?: boolean;
  userId?: string | null;
}

type CampaignType = 'email' | 'whatsapp';

async function addEvent(orgId: string, leadId: string, type: string, body: string | null, userId: string | null = null) {
  await db('lead_events').insert({ lead_id: leadId, org_id: orgId, type, body, user_id: userId });
}

const userName = (u: { name?: string | null; email?: string | null } | null | undefined) => u?.name?.trim() || u?.email || 'someone';
const leadName = (l: { name?: string | null; phone?: string | null; email?: string | null }) => l.name || l.phone || l.email || 'A lead';

export async function queueQualification(leadId: string) {
  // One qualification per lead per 10 minutes, delayed so a burst of messages is judged together.
  const bucket = Math.floor(Date.now() / 600_000);
  await leadQualifyQueue.add('qualify', { lead_id: leadId }, {
    jobId: `lead-${leadId}-${bucket}`, delay: 60_000, removeOnComplete: true, removeOnFail: 100,
  }).catch((err) => console.error('[leads] could not queue qualification', err.message));
}

async function campaignName(orgId: string, type: CampaignType, id: string): Promise<string | null> {
  const row = await db(type === 'email' ? 'campaigns' : 'whatsapp_campaigns').where({ id, org_id: orgId }).first('name');
  return row?.name ?? null;
}

/** The person's open lead, matched on contact, chat, email or phone. */
async function findOpenLead(orgId: string, who: { contact_id?: string | null; conversation_id?: string | null; email?: string | null; phone_e164?: string | null }) {
  if (!who.contact_id && !who.conversation_id && !who.email && !who.phone_e164) return null;
  return db('leads').where('org_id', orgId).whereNotIn('status', CLOSED_STATUSES)
    .where((q) => {
      if (who.contact_id) q.orWhere('contact_id', who.contact_id);
      if (who.conversation_id) q.orWhere('conversation_id', who.conversation_id);
      if (who.email) q.orWhere('email', who.email);
      if (who.phone_e164) q.orWhere('phone_e164', who.phone_e164);
    })
    .orderBy('last_activity_at', 'desc').first();
}

/**
 * Creates a lead or adds to the matching open one. Matches on the source's own id first,
 * then on contact, chat, email or phone among the person's open leads, so repeat enquiries don't pile up.
 */
export async function upsertLead(orgId: string, input: UpsertLeadInput): Promise<{ id: string; created: boolean }> {
  const email = isValidEmail(input.email) ? input.email!.trim().toLowerCase() : null;
  const phoneE164 = toE164(input.phone ?? null) ?? null;
  const message = input.message?.trim() || null;
  const setBy = input.temperature_set_by ?? 'ai';

  let existing = input.external_ref
    ? await db('leads').where({ org_id: orgId, source: input.source, external_ref: input.external_ref }).first()
    : null;
  if (!existing) {
    existing = await findOpenLead(orgId, { contact_id: input.contact_id, conversation_id: input.conversation_id, email, phone_e164: phoneE164 });
  }

  if (existing) {
    const now = new Date();
    const updates: Record<string, unknown> = { last_activity_at: now, updated_at: now };
    if (!existing.name && input.name) updates.name = input.name;
    if (!existing.email && email) updates.email = email;
    if (!existing.phone && input.phone) { updates.phone = input.phone; updates.phone_e164 = phoneE164; }
    if (!existing.company && input.company) updates.company = input.company;
    if (!existing.contact_id && input.contact_id) updates.contact_id = input.contact_id;
    if (!existing.conversation_id && input.conversation_id) updates.conversation_id = input.conversation_id;
    if (!existing.campaign_id && input.campaign_id) { updates.campaign_type = input.campaign_type; updates.campaign_id = input.campaign_id; }
    if (!existing.assigned_to && input.assigned_to) updates.assigned_to = input.assigned_to;
    const events: LeadTriggerEvent[] = [];
    // A temperature somebody chose by hand is only changed by a person.
    if (input.temperature && input.temperature !== existing.temperature && (setBy === 'user' || existing.temperature_set_by !== 'user')) {
      updates.temperature = input.temperature;
      updates.temperature_set_by = setBy;
      if (input.temperature === 'hot') events.push({ type: 'hot' });
    }
    // A closed lead that gets a new enquiry (e.g. its WhatsApp thread comes back to life) is re-opened.
    if (CLOSED_STATUSES.includes(existing.status) && message && message !== existing.message) {
      updates.status = 'new';
      updates.stage_changed_at = now;
      updates.won_at = null;
      updates.lost_reason = null;
      events.push({ type: 'stage', stage: 'new' });
    }
    if (message && message !== existing.message) updates.message = message;
    await db('leads').where('id', existing.id).update(updates);
    if (message && message !== existing.message) await addEvent(orgId, existing.id, 'message', message);
    if (input.qualify && message !== existing.message) await queueQualification(existing.id);
    if (events.length) await fireLeadEvents(orgId, existing.id, events);
    return { id: existing.id as string, created: false };
  }

  const [row] = await db('leads').insert({
    org_id: orgId,
    source: input.source,
    source_detail: input.source_detail || null,
    external_ref: input.external_ref || null,
    name: input.name || null,
    email,
    phone: input.phone || null,
    phone_e164: phoneE164,
    company: input.company || null,
    message,
    contact_id: input.contact_id || null,
    conversation_id: input.conversation_id || null,
    temperature: input.temperature || null,
    temperature_set_by: input.temperature ? setBy : null,
    assigned_to: input.assigned_to || null,
    campaign_type: input.campaign_id ? input.campaign_type : null,
    campaign_id: input.campaign_id || null,
    stage_changed_at: new Date(),
  }).onConflict(['org_id', 'source', 'external_ref']).ignore().returning('id');
  // Lost a race with a parallel insert of the same source record: merge into it instead.
  if (!row) return upsertLead(orgId, input);
  await addEvent(orgId, row.id, 'created', message, input.userId ?? null);
  if (input.qualify) await queueQualification(row.id);
  const events: LeadTriggerEvent[] = [{ type: 'created' }];
  if (input.temperature === 'hot') events.push({ type: 'hot' });
  await fireLeadEvents(orgId, row.id, events);
  return { id: row.id as string, created: true };
}

// ---------- Listing ----------

export interface LeadFilters {
  status?: string; source?: string; temperature?: string; search?: string;
  owner?: string; tag?: string; due?: string; sort?: string; open?: boolean;
}

function filteredLeads(orgId: string, userId: string, f: LeadFilters) {
  const base = db('leads as l').where('l.org_id', orgId);
  if (f.status) base.where('l.status', f.status);
  if (f.open) base.whereIn('l.status', OPEN_STATUSES);
  if (f.source) base.where('l.source', f.source);
  if (f.temperature) base.where('l.temperature', f.temperature);
  if (f.owner === 'me') base.where('l.assigned_to', userId);
  else if (f.owner === 'unassigned') base.whereNull('l.assigned_to');
  else if (f.owner && /^[0-9a-f-]{36}$/i.test(f.owner)) base.where('l.assigned_to', f.owner);
  if (f.tag) base.whereRaw('? = ANY(l.tags)', [f.tag.toLowerCase()]);
  if (f.due === 'overdue' || f.due === 'today') {
    base.whereIn('l.status', OPEN_STATUSES).whereNotNull('l.follow_up_at');
    if (f.due === 'overdue') base.where('l.follow_up_at', '<', new Date());
    else base.where('l.follow_up_at', '<=', endOfToday());
  }
  if (f.search) {
    const s = `%${f.search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    base.where((q) => q.whereILike('l.name', s).orWhereILike('l.email', s).orWhereILike('l.phone', s).orWhereILike('l.company', s));
  }
  return base;
}

const LIST_COLUMNS = ['l.id', 'l.source', 'l.source_detail', 'l.name', 'l.email', 'l.phone', 'l.company', 'l.message', 'l.status',
  'l.score', 'l.temperature', 'l.temperature_set_by', 'l.ai_summary', 'l.contact_id', 'l.conversation_id', 'l.value', 'l.currency',
  'l.tags', 'l.follow_up_at', 'l.follow_up_note', 'l.assigned_to', 'l.lost_reason', 'l.stage_changed_at', 'l.campaign_type',
  'l.campaign_id', 'l.last_activity_at', 'l.created_at', 'l.fields', 'l.first_reply_at', 'u.name as assigned_name'];

function applySort(q: any, sort?: string) {
  switch (sort) {
    case 'value': return q.orderByRaw('l.value DESC NULLS LAST').orderBy('l.last_activity_at', 'desc');
    case 'follow_up': return q.orderByRaw('l.follow_up_at ASC NULLS LAST');
    case 'created': return q.orderBy('l.created_at', 'desc');
    case 'score': return q.orderByRaw('l.score DESC NULLS LAST');
    default: return q.orderBy('l.last_activity_at', 'desc');
  }
}

function endOfToday() {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d;
}

export async function listLeads(orgId: string, userId: string, pagination: PaginationParams, filters: LeadFilters) {
  const base = filteredLeads(orgId, userId, filters);
  const [{ count }] = await base.clone().count('l.id as count');
  const rows = await applySort(base.clone().leftJoin('users as u', 'u.id', 'l.assigned_to'), filters.sort)
    .limit(pagination.per_page).offset(pagination.offset)
    .select(LIST_COLUMNS);
  return { data: rows, total: Number(count) };
}

/** Kanban: every open lead plus those closed in the last 30 days (up to 500). */
export async function boardLeads(orgId: string, userId: string, filters: LeadFilters) {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const rows = await applySort(
    filteredLeads(orgId, userId, { ...filters, status: undefined }).leftJoin('users as u', 'u.id', 'l.assigned_to')
      .where((q) => q.whereIn('l.status', OPEN_STATUSES).orWhere('l.stage_changed_at', '>=', since)),
    filters.sort,
  ).limit(500).select(LIST_COLUMNS);
  return { data: rows };
}

export async function leadStats(orgId: string) {
  const now = new Date();
  const [byStatus, bySource, agg] = await Promise.all([
    db('leads').where('org_id', orgId).groupBy('status').select('status', db.raw('COUNT(*)::int as n')),
    db('leads').where('org_id', orgId).groupBy('source').select('source', db.raw('COUNT(*)::int as n')),
    db('leads').where('org_id', orgId).first(
      db.raw(`COUNT(*) FILTER (WHERE temperature = 'hot' AND status IN ('new','contacted','interested','negotiation'))::int as hot_open`),
      db.raw(`COUNT(*) FILTER (WHERE status IN ('new','contacted','interested','negotiation') AND follow_up_at < ?)::int as overdue`, [now]),
      db.raw(`COUNT(*) FILTER (WHERE status IN ('new','contacted','interested','negotiation') AND follow_up_at <= ?)::int as due_today`, [endOfToday()]),
      db.raw(`COALESCE(SUM(value) FILTER (WHERE status IN ('new','contacted','interested','negotiation')), 0)::float as pipeline_value`),
      db.raw(`COALESCE(SUM(value) FILTER (WHERE status = 'won' AND won_at >= ?), 0)::float as won_value`, [new Date(Date.now() - 30 * 86_400_000)]),
    ),
  ]);
  return {
    by_status: Object.fromEntries(byStatus.map((r: any) => [r.status, r.n])),
    by_source: Object.fromEntries(bySource.map((r: any) => [r.source, r.n])),
    hot_open: Number(agg?.hot_open || 0),
    overdue: Number(agg?.overdue || 0),
    due_today: Number(agg?.due_today || 0),
    pipeline_value: Number(agg?.pipeline_value || 0),
    won_value: Number(agg?.won_value || 0),
  };
}

export async function getLead(orgId: string, id: string) {
  const lead = await db('leads as l').leftJoin('users as u', 'u.id', 'l.assigned_to')
    .where({ 'l.org_id': orgId, 'l.id': id }).first('l.*', 'u.name as assigned_name');
  if (!lead) throw new AppError(404, 'Lead not found');
  const events = await db('lead_events as e').leftJoin('users as u', 'u.id', 'e.user_id')
    .where('e.lead_id', id).orderBy('e.created_at', 'desc').limit(100)
    .select('e.id', 'e.type', 'e.body', 'e.created_at', 'u.name as user_name');
  const campaign_name = lead.campaign_id ? await campaignName(orgId, lead.campaign_type, lead.campaign_id) : null;
  return { ...lead, campaign_name, events };
}

export async function listTeam(orgId: string) {
  return db('users').where({ org_id: orgId, is_active: true }).select('id', 'name', 'email', 'role').orderBy('name', 'asc');
}

export async function createManualLead(orgId: string, userId: string, input: LeadFields) {
  if (!input.name && !input.email && !input.phone) throw new AppError(400, 'Add a name, email or phone number');
  const { id } = await upsertLead(orgId, { ...input, source: 'manual', qualify: !!input.message, userId });
  return getLead(orgId, id);
}

// ---------- Changes ----------

export interface UpdateLeadInput {
  status?: LeadStatus; temperature?: 'hot' | 'warm' | 'cold' | null; value?: number | null; lost_reason?: string | null;
  tags?: string[]; follow_up_at?: Date | null; follow_up_note?: string | null;
  notes?: string | null; assigned_to?: string | null; name?: string; email?: string; phone?: string; company?: string;
  /** Who chose the temperature; the API always passes 'user'. */
  temperature_set_by?: 'ai' | 'user';
}

export async function updateLead(orgId: string, userId: string | null, id: string, input: UpdateLeadInput) {
  const lead = await db('leads').where({ org_id: orgId, id }).first();
  if (!lead) throw new AppError(404, 'Lead not found');
  const now = new Date();
  const updates: Record<string, unknown> = { updated_at: now };
  const events: LeadTriggerEvent[] = [];
  const log: Array<[string, string]> = [];

  for (const k of ['notes', 'name', 'company', 'value', 'tags', 'follow_up_note'] as const) {
    if (input[k] !== undefined) updates[k] = input[k];
  }
  if (input.phone !== undefined) { updates.phone = input.phone; updates.phone_e164 = toE164(input.phone) ?? null; }
  if (input.email !== undefined) updates.email = isValidEmail(input.email) ? input.email.toLowerCase() : null;

  if (input.status && input.status !== lead.status) {
    updates.status = input.status;
    updates.stage_changed_at = now;
    updates.won_at = input.status === 'won' ? now : null;
    updates.lost_reason = input.status === 'lost' ? (input.lost_reason?.trim() || lead.lost_reason || null) : null;
    log.push(['status', input.status === 'lost' && updates.lost_reason ? `lost: ${updates.lost_reason}` : input.status]);
    events.push({ type: 'stage', stage: input.status });
  } else if (input.lost_reason !== undefined && lead.status === 'lost') {
    updates.lost_reason = input.lost_reason;
  }

  if (input.temperature !== undefined && input.temperature !== lead.temperature) {
    updates.temperature = input.temperature;
    updates.temperature_set_by = input.temperature ? (input.temperature_set_by ?? 'user') : null;
    log.push(['temperature', input.temperature ?? 'cleared']);
    if (input.temperature === 'hot') events.push({ type: 'hot' });
  }

  let assignee: any = null;
  if (input.assigned_to !== undefined && input.assigned_to !== lead.assigned_to) {
    if (input.assigned_to) {
      assignee = await db('users').where({ id: input.assigned_to, org_id: orgId, is_active: true }).first();
      if (!assignee) throw new AppError(400, 'That team member was not found');
    }
    updates.assigned_to = input.assigned_to;
    log.push(['assigned', assignee ? `Assigned to ${userName(assignee)}` : 'Unassigned']);
  }

  if (input.follow_up_at !== undefined) {
    const before = lead.follow_up_at ? new Date(lead.follow_up_at).getTime() : null;
    const after = input.follow_up_at ? input.follow_up_at.getTime() : null;
    if (before !== after) {
      updates.follow_up_at = input.follow_up_at;
      updates.follow_up_notified_at = null;
      log.push(['follow_up', input.follow_up_at ? input.follow_up_at.toISOString() : 'cleared']);
    }
  }

  await db('leads').where('id', id).update(updates);
  for (const [type, body] of log) await addEvent(orgId, id, type, body, userId);
  if (assignee && assignee.id !== userId) {
    const actor = userId ? await db('users').where('id', userId).first('name', 'email') : null;
    await createNotification(orgId, {
      title: `Lead ${leadName({ ...lead, ...updates })} assigned to ${userName(assignee)}`,
      body: actor ? `By ${userName(actor)}` : undefined,
      type: 'info',
      link: `/leads?lead=${id}`,
    }).catch(() => undefined);
  }
  if (events.length) await fireLeadEvents(orgId, id, events);
  return getLead(orgId, id);
}

export async function addNote(orgId: string, userId: string, id: string, body: string) {
  const lead = await db('leads').where({ org_id: orgId, id }).first();
  if (!lead) throw new AppError(404, 'Lead not found');
  await addEvent(orgId, id, 'note', body, userId);
  await db('leads').where('id', id).update({ last_activity_at: new Date(), updated_at: new Date() });
  return getLead(orgId, id);
}

export async function deleteLead(orgId: string, id: string) {
  const n = await db('leads').where({ org_id: orgId, id }).delete();
  if (!n) throw new AppError(404, 'Lead not found');
}

/** The lead's contact: the linked one, an existing match on email/phone, or a new one. */
export async function ensureLeadContact(orgId: string, lead: any, listIds?: string[]): Promise<{ contactId: string; created: boolean }> {
  if (lead.contact_id) return { contactId: lead.contact_id, created: false };
  if (!lead.email && !lead.phone_e164) throw new AppError(400, 'Add an email or a valid phone number first');
  const existing = await db('contacts').where('org_id', orgId).where((q) => {
    if (lead.email) q.orWhere('email_normalized', lead.email.toLowerCase());
    if (lead.phone_e164) q.orWhere('phone_e164', lead.phone_e164);
  }).first();
  let contactId: string;
  let created = false;
  if (existing) contactId = existing.id;
  else {
    const contact = await createContact(orgId, {
      email: lead.email || undefined,
      phone: lead.phone_e164 || lead.phone || undefined,
      ...splitName(lead.name),
      company_name: lead.company || undefined,
      list_ids: listIds,
    } as any);
    contactId = contact.id;
    created = true;
    await db('contacts').where('id', contactId).update({ source: `lead:${lead.source}` });
  }
  await db('leads').where('id', lead.id).update({ contact_id: contactId, updated_at: new Date() });
  return { contactId, created };
}

/** Links the lead to a contact (made if needed) so it can receive campaigns. The stage stays as it is. */
export async function convertLead(orgId: string, userId: string, id: string, input: { list_ids?: string[] }) {
  const lead = await db('leads').where({ org_id: orgId, id }).first();
  if (!lead) throw new AppError(404, 'Lead not found');
  const { contactId, created } = await ensureLeadContact(orgId, lead, input.list_ids);
  if (input.list_ids?.length && !created) {
    for (const listId of input.list_ids) await addSubscribers(orgId, listId, [contactId]).catch(() => undefined);
  }
  await db('leads').where('id', id).update({ updated_at: new Date(), last_activity_at: new Date() });
  await addEvent(orgId, id, 'converted', null, userId);
  return getLead(orgId, id);
}

// ---------- Marking people as leads (chat, contact, campaign row) ----------

async function personFor(orgId: string, ids: { contact_id?: string | null; conversation_id?: string | null }) {
  let conversation: any = null;
  let contact: any = null;
  if (ids.conversation_id) {
    conversation = await db('whatsapp_conversations').where({ id: ids.conversation_id, org_id: orgId }).first();
    if (!conversation) throw new AppError(404, 'Chat not found');
  }
  const contactId = ids.contact_id || conversation?.contact_id;
  if (contactId) {
    contact = await db('contacts').where({ id: contactId, org_id: orgId }).first();
    if (!contact && ids.contact_id) throw new AppError(404, 'Contact not found');
  }
  const name = [contact?.first_name, contact?.last_name].filter(Boolean).join(' ') || conversation?.profile_name || undefined;
  return {
    contact_id: contact?.id ?? null,
    conversation_id: conversation?.id ?? null,
    name,
    email: contact?.email || undefined,
    phone: contact?.phone_e164 || conversation?.phone_e164 || contact?.phone || undefined,
    company: contact?.company_name || undefined,
  };
}

export async function markLead(orgId: string, userId: string, input: {
  contact_id?: string; conversation_id?: string; temperature?: 'hot' | 'warm' | 'cold'; status?: LeadStatus;
  value?: number | null; note?: string; follow_up_at?: Date | null; campaign_type?: CampaignType; campaign_id?: string;
}) {
  const person = await personFor(orgId, input);
  if (input.campaign_id && !(await campaignName(orgId, input.campaign_type!, input.campaign_id))) throw new AppError(404, 'Campaign not found');
  const source = person.conversation_id ? 'whatsapp' : input.campaign_type === 'email' ? 'email' : input.campaign_type === 'whatsapp' ? 'whatsapp' : 'manual';
  const { id } = await upsertLead(orgId, {
    ...person, source, userId,
    campaign_type: input.campaign_type ?? null, campaign_id: input.campaign_id ?? null,
  });
  const changes: UpdateLeadInput = {};
  if (input.temperature) changes.temperature = input.temperature;
  if (input.status) changes.status = input.status;
  if (input.status === 'lost') changes.lost_reason = input.note || 'Not a fit';
  if (input.value !== undefined) changes.value = input.value;
  if (input.follow_up_at !== undefined) changes.follow_up_at = input.follow_up_at;
  if (input.note) await addEvent(orgId, id, 'note', input.note, userId);
  if (Object.keys(changes).length) await updateLead(orgId, userId, id, changes);
  if (input.temperature === 'hot' && person.conversation_id) {
    await db('whatsapp_conversations').where('id', person.conversation_id).update({ ai_hot_lead: true });
  }
  return getLead(orgId, id);
}

/** The newest lead (open first) for each contact or chat, for badges in lists. */
export async function lookupLeads(orgId: string, ids: { contact_ids: string[]; conversation_ids: string[] }) {
  const contactIds = ids.contact_ids.slice(0, 200);
  const conversationIds = ids.conversation_ids.slice(0, 200);
  if (!contactIds.length && !conversationIds.length) return [];
  const rows = await db('leads').where('org_id', orgId)
    .where((q) => {
      if (contactIds.length) q.orWhereIn('contact_id', contactIds);
      if (conversationIds.length) q.orWhereIn('conversation_id', conversationIds);
    })
    .orderByRaw(`CASE WHEN status IN ('won','lost') THEN 1 ELSE 0 END`).orderBy('last_activity_at', 'desc')
    .select('id', 'status', 'temperature', 'value', 'contact_id', 'conversation_id', 'follow_up_at');
  // Keep one lead per person
  const seen = new Set<string>();
  return rows.filter((r: any) => {
    const keys = [r.contact_id && `c:${r.contact_id}`, r.conversation_id && `w:${r.conversation_id}`].filter(Boolean) as string[];
    if (keys.some((k) => seen.has(k))) return false;
    keys.forEach((k) => seen.add(k));
    return true;
  });
}

const BULK_LIMIT = 5000;

/** Marks a campaign's audience (replied / clicked / button …) as leads, skipping people who already have an open lead. */
export async function markCampaign(orgId: string, userId: string, input: {
  campaign_type: CampaignType; campaign_id: string; who: string; temperature: 'hot' | 'warm' | 'cold';
}) {
  const who = parseAudienceWho(input.campaign_type, input.who);
  if (!who) throw new AppError(400, 'That choice does not apply to this campaign');
  const name = await campaignName(orgId, input.campaign_type, input.campaign_id);
  if (!name) throw new AppError(404, 'Campaign not found');

  let people: Array<{ contact_id: string | null; conversation_id: string | null; phone_e164?: string | null }>;
  if (input.campaign_type === 'email') {
    const col = who.kind === 'clicked' ? 'first_click_at' : 'first_open_at';
    people = await db('mailing_traces').where('campaign_id', input.campaign_id).whereNotNull(col).whereNotNull('contact_id')
      .distinct('contact_id').limit(BULK_LIMIT)
      .then((rows: any[]) => rows.map((r) => ({ contact_id: r.contact_id, conversation_id: null })));
  } else {
    const q = db('whatsapp_messages').where({ org_id: orgId, campaign_id: input.campaign_id, direction: 'out' });
    if (who.kind === 'replied') q.whereNotNull('replied_at');
    else if (who.kind === 'read') q.where((w) => w.whereNotNull('read_at').orWhereNotNull('replied_at'));
    else if (who.kind === 'button') q.whereRaw('LOWER(button_reply) = LOWER(?)', [who.button]);
    people = await q.distinctOn('conversation_id').orderBy('conversation_id').limit(BULK_LIMIT)
      .select('contact_id', 'conversation_id', 'phone_e164');
  }

  let created = 0;
  let skipped = 0;
  const label = who.kind === 'button' ? `tapped "${who.button}"` : who.kind;
  for (const p of people) {
    const open = await findOpenLead(orgId, { contact_id: p.contact_id, conversation_id: p.conversation_id, phone_e164: p.phone_e164 });
    if (open) { skipped++; continue; }
    const person = await personFor(orgId, p).catch(() => null);
    if (!person || (!person.email && !person.phone && !person.contact_id)) { skipped++; continue; }
    const { id, created: isNew } = await upsertLead(orgId, {
      ...person, source: input.campaign_type, userId,
      temperature: input.temperature, temperature_set_by: 'user',
      campaign_type: input.campaign_type, campaign_id: input.campaign_id,
      source_detail: name,
    });
    if (isNew) {
      created++;
      await addEvent(orgId, id, 'campaign', `Marked from campaign "${name}" (${label})`, userId);
    } else skipped++;
  }
  return { created, skipped, total: people.length, capped: people.length >= BULK_LIMIT };
}

// ---------- Auto-capture rules ----------

export async function getRules(orgId: string): Promise<LeadRules> {
  const org = await db('organizations').where('id', orgId).first('settings');
  const settings = typeof org?.settings === 'string' ? JSON.parse(org.settings) : (org?.settings || {});
  const parsed = leadRulesSchema.safeParse(settings.lead_rules ?? {});
  return parsed.success ? parsed.data : leadRulesSchema.parse({});
}

export async function saveRules(orgId: string, rules: LeadRules) {
  if (rules.assign_to) {
    const user = await db('users').where({ id: rules.assign_to, org_id: orgId, is_active: true }).first();
    if (!user) throw new AppError(400, 'That team member was not found');
  }
  const org = await db('organizations').where('id', orgId).first('settings');
  const settings = typeof org?.settings === 'string' ? JSON.parse(org.settings) : (org?.settings || {});
  settings.lead_rules = rules;
  await db('organizations').where('id', orgId).update({ settings: JSON.stringify(settings), updated_at: new Date() });
  return rules;
}

export type AutoCaptureKind = 'wa_reply' | 'wa_button' | 'email_click';

/**
 * Called from the worker when someone replies to / clicks in a campaign. Creates a lead if the org
 * switched that rule on; an existing open lead just gets a line in its history.
 */
export async function autoCapture(orgId: string, kind: AutoCaptureKind, ctx: {
  campaign_type: CampaignType; campaign_id: string; contact_id?: string | null; conversation_id?: string | null;
  message?: string | null; detail?: string | null;
}) {
  const rules = await getRules(orgId);
  if (!rules[kind]) return null;
  const name = await campaignName(orgId, ctx.campaign_type, ctx.campaign_id);
  if (!name) return null;
  const person = await personFor(orgId, ctx).catch(() => null);
  if (!person || (!person.email && !person.phone)) return null;
  const what = kind === 'wa_button' ? `Tapped "${ctx.detail}" in` : kind === 'email_click' ? 'Clicked a link in' : 'Replied to';
  const { id, created } = await upsertLead(orgId, {
    ...person,
    message: ctx.message || undefined,
    source: ctx.campaign_type,
    source_detail: name,
    temperature: rules.temperature,
    temperature_set_by: 'ai',
    assigned_to: rules.assign_to,
    campaign_type: ctx.campaign_type,
    campaign_id: ctx.campaign_id,
    qualify: !!ctx.message,
  });
  await addEvent(orgId, id, 'campaign', `${what} campaign "${name}"`);
  return { id, created };
}

// ---------- Follow-up reminders ----------

/** Notifies the team about follow-ups that came due. Run every few minutes by the worker. */
export async function followUpTick() {
  const now = new Date();
  const due = await db('leads as l').leftJoin('users as u', 'u.id', 'l.assigned_to')
    .whereIn('l.status', OPEN_STATUSES)
    .whereNotNull('l.follow_up_at').where('l.follow_up_at', '<=', now)
    .where((q) => q.whereNull('l.follow_up_notified_at').orWhereRaw('l.follow_up_notified_at < l.follow_up_at'))
    .limit(500)
    .select('l.id', 'l.org_id', 'l.name', 'l.phone', 'l.email', 'l.follow_up_note', 'l.status', 'u.name as assigned_name', 'u.email as assigned_email');
  for (const lead of due) {
    const claimed = await db('leads').where('id', lead.id)
      .where((q) => q.whereNull('follow_up_notified_at').orWhereRaw('follow_up_notified_at < follow_up_at'))
      .update({ follow_up_notified_at: now });
    if (!claimed) continue;
    const owner = lead.assigned_name || lead.assigned_email;
    await createNotification(lead.org_id, {
      title: `Follow up with ${leadName(lead)}${owner ? ` (${owner})` : ''}`,
      body: lead.follow_up_note || `${STAGE_LABELS[lead.status as LeadStatus] ?? lead.status} lead`,
      type: 'warning',
      link: `/leads?lead=${lead.id}`,
    }).catch(() => undefined);
  }
  return due.length;
}

// ---------- Lead automations ----------

/**
 * Enrols the lead's contact into running automations whose entry is "when a lead … is created /
 * becomes Hot / reaches a stage". A lead without a contact gets one made from its email/phone.
 */
export async function fireLeadEvents(orgId: string, leadId: string, events: LeadTriggerEvent[]) {
  try {
    const automations = await db('automation_campaigns')
      .where({ org_id: orgId, state: 'running' })
      .whereRaw(`target_filter @> '[{"operator":"lead_event"}]'::jsonb`)
      .select('id', 'name', 'target_filter');
    if (!automations.length) return;
    const matching = automations.filter((a: any) => {
      const filters = Array.isArray(a.target_filter) ? a.target_filter : [];
      return filters.some((f: any) => f.operator === 'lead_event' && events.some((e) => matchesLeadTrigger(f.value, e)));
    });
    if (!matching.length) return;
    const lead = await db('leads').where({ id: leadId, org_id: orgId }).first();
    if (!lead) return;
    const { contactId } = await ensureLeadContact(orgId, lead);
    for (const a of matching) {
      if (await enrollContact(a.id, contactId)) await addEvent(orgId, leadId, 'automation', `Added to automation "${a.name}"`);
    }
  } catch (err: any) {
    console.error('[leads] lead automation failed', leadId, err.message);
  }
}

// ---------- Webhook (ads, social tools, Zapier/Make, custom forms) ----------

export async function getWebhookToken(orgId: string, rotate = false) {
  const org = await db('organizations').where('id', orgId).first('lead_webhook_token');
  if (org?.lead_webhook_token && !rotate) return org.lead_webhook_token as string;
  const token = crypto.randomBytes(24).toString('hex');
  await db('organizations').where('id', orgId).update({ lead_webhook_token: token });
  return token;
}

export async function orgForWebhookToken(token: string): Promise<string | null> {
  if (!/^[a-f0-9]{48}$/.test(token)) return null;
  const org = await db('organizations').where({ lead_webhook_token: token, status: 'active' }).first('id');
  return org?.id ?? null;
}
