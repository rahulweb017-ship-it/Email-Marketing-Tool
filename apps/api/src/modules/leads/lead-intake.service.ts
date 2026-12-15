// Lead intake: portals an org connects (IndiaMART first), and what happens the moment a new lead
// arrives: share it out, tell the owner, send the first WhatsApp reply, book an AI call, qualify it.
import crypto from 'crypto';
import { db } from '../../config/database.js';
import { leadQualifyQueue } from '../../config/queue.js';
import { redis } from '../../config/redis.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { decrypt, encrypt } from '../sending/secret.js';
import { createNotification } from '../notifications/notification.service.js';
import { getOrgLimits } from '../usage/usage.service.js';
import { queueOutbound } from '../whatsapp/whatsapp-messages.service.js';
import { queueCall } from '../voice/voice-calls.service.js';
import { ensureLeadContact, queueQualification, upsertLead } from './leads.service.js';
import {
  INDIAMART_URL, callTime, indiamartTime, leadIntakeSchema, nextInTurn, parseIndiamartLead, pullWindow,
  readIndiamartResponse, readIntake, orderedSteps, sequenceStopReason, sequenceTime, type LeadIntake,
} from './lead-intake.utils.js';

const PULL_EVERY_MS = 5 * 60_000;

// ---------- Settings ----------

export async function getIntake(orgId: string): Promise<LeadIntake> {
  const org = await db('organizations').where('id', orgId).first('settings');
  return readIntake(org?.settings?.lead_intake);
}

export async function saveIntake(orgId: string, input: unknown): Promise<LeadIntake> {
  const intake = leadIntakeSchema.parse(input);
  if (intake.whatsapp.enabled) {
    if (!intake.whatsapp.account_id || !intake.whatsapp.template_id) throw new AppError(400, 'Choose the WhatsApp number and the approved template for the first reply');
    const account = await db('whatsapp_accounts').where({ id: intake.whatsapp.account_id, org_id: orgId }).first('provider');
    if (!account) throw new AppError(404, 'WhatsApp number not found');
    const template = await db('whatsapp_templates').where({ id: intake.whatsapp.template_id, org_id: orgId }).first('source');
    if (!template) throw new AppError(404, 'Template not found');
    if (account.provider === 'meta_cloud' && template.source !== 'meta') throw new AppError(400, 'A Meta Cloud API number needs a Meta-approved template for the first message');
  }
  if (intake.call.enabled) {
    if (!intake.call.agent_id || !intake.call.number_id) throw new AppError(400, 'Choose the AI agent and the calling number');
    const [agent, number] = await Promise.all([
      db('voice_agents').where({ id: intake.call.agent_id, org_id: orgId }).first('id'),
      db('voice_numbers').where({ id: intake.call.number_id, org_id: orgId }).first('id'),
    ]);
    if (!agent || !number) throw new AppError(404, 'AI agent or calling number not found');
  }
  if (intake.sequence.enabled) {
    if (!intake.sequence.steps.length) throw new AppError(400, 'Add at least one follow-up message, or turn follow-ups off');
    if (!intake.whatsapp.account_id) throw new AppError(400, 'Choose the WhatsApp number in "Send a WhatsApp reply" first: follow-ups go from the same number');
    const account = await db('whatsapp_accounts').where({ id: intake.whatsapp.account_id, org_id: orgId }).first('provider');
    for (const step of intake.sequence.steps) {
      if (account?.provider === 'meta_cloud' ? !step.template_id : !step.message.trim()) {
        throw new AppError(400, account?.provider === 'meta_cloud'
          ? `Day ${step.day}: choose an approved template (Meta only allows templates here)`
          : `Day ${step.day}: write the message`);
      }
    }
  }
  if (intake.assign_user_ids.length) {
    const found = await db('users').where('org_id', orgId).whereIn('id', intake.assign_user_ids).pluck('id');
    intake.assign_user_ids = intake.assign_user_ids.filter((id) => found.includes(id));
  }
  await db('organizations').where('id', orgId)
    .update({ settings: db.raw(`coalesce(settings, '{}'::jsonb) || jsonb_build_object('lead_intake', ?::jsonb)`, [JSON.stringify(intake)]) });
  return intake;
}

// ---------- Sources ----------

const SOURCE_COLUMNS = ['id', 'kind', 'name', 'push_token', 'status', 'last_error', 'last_synced_at', 'last_lead_at', 'leads_imported', 'created_at'];

export async function listSources(orgId: string) {
  return db('lead_sources').where('org_id', orgId).orderBy('created_at').select(SOURCE_COLUMNS);
}

export async function connectIndiamart(orgId: string, key: string) {
  const crmKey = key.trim();
  if (!/^[A-Za-z0-9+/=_-]{10,200}$/.test(crmKey)) throw new AppError(400, 'That does not look like an IndiaMART CRM key');
  const existing = await db('lead_sources').where({ org_id: orgId, kind: 'indiamart' }).first('id');
  const row = { key_encrypted: encrypt(crmKey), status: 'active', last_error: null, updated_at: new Date() };
  if (existing) await db('lead_sources').where('id', existing.id).update(row);
  else await db('lead_sources').insert({ org_id: orgId, kind: 'indiamart', name: 'IndiaMART', push_token: crypto.randomBytes(24).toString('hex'), ...row });
  const source = await db('lead_sources').where({ org_id: orgId, kind: 'indiamart' }).first();
  // First pull straight away (it also tells the customer at once if the key is wrong)
  await syncSource(source).catch(() => undefined);
  return db('lead_sources').where('id', source.id).first(SOURCE_COLUMNS);
}

export async function setSourcePaused(orgId: string, id: string, paused: boolean) {
  const n = await db('lead_sources').where({ org_id: orgId, id }).update({ status: paused ? 'paused' : 'active', last_error: null, updated_at: new Date() });
  if (!n) throw new AppError(404, 'Lead source not found');
}

export async function deleteSource(orgId: string, id: string) {
  const n = await db('lead_sources').where({ org_id: orgId, id }).delete();
  if (!n) throw new AppError(404, 'Lead source not found');
}

/** Pull every connected IndiaMART account that is due (the `lead-sources-sync` job, every 5 minutes). */
export async function syncAllSources() {
  const due = await db('lead_sources as s').join('organizations as o', 'o.id', 's.org_id')
    .where('o.status', 'active').where('s.status', '!=', 'paused').whereNotNull('s.key_encrypted')
    .where((q) => q.whereNull('s.last_synced_at').orWhere('s.last_synced_at', '<', new Date(Date.now() - PULL_EVERY_MS + 20_000)))
    .select('s.*');
  for (const source of due) {
    try { await syncSource(source); } catch (err: any) { console.error('[lead-sources] sync failed', source.id, err.message); }
  }
}

async function syncSource(source: any) {
  const limits = await getOrgLimits(source.org_id);
  if (limits.billing.state === 'paused') return;
  const { from, to } = pullWindow(source.synced_until ? new Date(source.synced_until) : null);
  const url = `${INDIAMART_URL}?glusr_crm_key=${encodeURIComponent(decrypt(source.key_encrypted))}`
    + `&start_time=${encodeURIComponent(indiamartTime(from))}&end_time=${encodeURIComponent(indiamartTime(to))}`;
  let body: any;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    body = await res.json();
  } catch (err: any) {
    await db('lead_sources').where('id', source.id).update({ last_synced_at: new Date(), last_error: `Could not reach IndiaMART: ${err.message}`.slice(0, 300) });
    return;
  }
  const result = readIndiamartResponse(body);
  if ('error' in result) {
    // Called too soon: just try at the next tick. A bad key needs the customer.
    await db('lead_sources').where('id', source.id).update({
      last_synced_at: new Date(), last_error: result.error,
      ...(result.badKey ? { status: 'error' } : {}),
    });
    if (result.badKey && source.status !== 'error') {
      await createNotification(source.org_id, {
        title: 'IndiaMART stopped sending leads', type: 'warning', link: '/leads?settings=sources',
        body: `IndiaMART said: ${result.error}. Check the CRM key in Leads → Lead sources.`,
      });
    }
    return;
  }
  const imported = await importIndiamartRows(source, result.rows);
  await db('lead_sources').where('id', source.id).update({
    synced_until: to, last_synced_at: new Date(), last_error: null, status: 'active',
  });
  return imported;
}

async function importIndiamartRows(source: any, rows: Record<string, unknown>[]) {
  let created = 0;
  for (const raw of rows) {
    const lead = parseIndiamartLead(raw);
    if (!lead) continue;
    const { city: _c, state: _s, product: _p, received_at: _r, ...fields } = lead;
    try {
      const res = await upsertLead(source.org_id, { ...fields, source: 'indiamart' });
      if (res.created) {
        created++;
        await queueIntake(res.id);
      }
    } catch (err: any) {
      console.error('[lead-sources] could not import IndiaMART lead', lead.external_ref, err.message);
    }
  }
  if (created) {
    await db('lead_sources').where('id', source.id).update({ leads_imported: db.raw('leads_imported + ?', [created]), last_lead_at: new Date() });
  }
  return created;
}

/** IndiaMART's push API posts each lead to us as it arrives: { RESPONSE: {...} }. */
export async function receivePush(token: string, body: any): Promise<number> {
  if (!/^[a-f0-9]{48}$/.test(token)) throw new AppError(404, 'Unknown lead source');
  const source = await db('lead_sources as s').join('organizations as o', 'o.id', 's.org_id')
    .where({ 's.push_token': token, 'o.status': 'active' }).first('s.*');
  if (!source || source.status === 'paused') throw new AppError(404, 'Unknown lead source');
  const raw = body?.RESPONSE ?? body;
  const rows = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? [raw] : [];
  return importIndiamartRows(source, rows.slice(0, 50));
}

// ---------- The moment a lead arrives ----------

export async function queueIntake(leadId: string) {
  await leadQualifyQueue.add('lead-intake', { lead_id: leadId }, {
    jobId: `intake-${leadId}`, removeOnComplete: true, removeOnFail: 100,
  }).catch((err) => console.error('[leads] could not queue intake', err.message));
}

async function addEvent(orgId: string, leadId: string, body: string) {
  await db('lead_events').insert({ lead_id: leadId, org_id: orgId, type: 'note', body: body.slice(0, 1000) });
}

/** Runs once per new portal / webhook lead, in the worker. Each step is independent: one failing doesn't stop the rest. */
export async function runIntake(leadId: string) {
  const lead = await db('leads').where('id', leadId).first();
  if (!lead) return;
  const orgId = lead.org_id;
  const intake = await getIntake(orgId);
  const label = lead.name || lead.phone || lead.email || 'A new lead';
  const from = lead.source === 'indiamart' ? 'IndiaMART' : lead.source_detail || lead.source;

  // 1. Share it out
  let owner = lead.assigned_to as string | null;
  if (!owner && intake.assign_user_ids.length) {
    const n = await redis.incr(`leads:turn:${orgId}`).catch(() => Math.floor(Math.random() * 1000));
    owner = nextInTurn(intake.assign_user_ids, n);
    if (owner) await db('leads').where('id', leadId).update({ assigned_to: owner, updated_at: new Date() });
  }

  // 2. Tell the team
  if (intake.notify) {
    await createNotification(orgId, {
      title: `New lead from ${from}: ${label}`, type: 'info', link: `/leads?lead=${leadId}`,
      body: [lead.phone, (lead.message || '').split('\n')[0]].filter(Boolean).join(' · ').slice(0, 300),
    }).catch(() => undefined);
  }

  // 3. First WhatsApp reply
  if (intake.whatsapp.enabled && intake.whatsapp.account_id && intake.whatsapp.template_id && lead.phone_e164) {
    try {
      const account = await db('whatsapp_accounts').where({ id: intake.whatsapp.account_id, org_id: orgId }).first();
      if (!account) throw new Error('the WhatsApp number was removed');
      const { contactId } = await ensureLeadContact(orgId, lead);
      const contact = await db('contacts').where('id', contactId).first();
      await queueOutbound({
        orgId, account, phoneE164: lead.phone_e164, contact,
        templateId: intake.whatsapp.template_id,
        variableMapping: intake.whatsapp.variable_mapping,
        media: intake.whatsapp.media_url ? { type: intake.whatsapp.media_type, url: intake.whatsapp.media_url, filename: intake.whatsapp.media_type === 'document' ? 'Brochure.pdf' : undefined } : null,
        sentBy: 'system',
      });
      await db('leads').where('id', leadId).update({ first_reply_at: new Date(), last_activity_at: new Date() });
      await addEvent(orgId, leadId, 'First reply sent on WhatsApp');
    } catch (err: any) {
      await addEvent(orgId, leadId, `First WhatsApp reply not sent: ${err.message}`);
    }
  }

  // 4. AI call (9 am – 8 pm India time)
  if (intake.call.enabled && intake.call.agent_id && intake.call.number_id && lead.phone_e164) {
    try {
      const at = callTime(new Date(), intake.call.delay_minutes);
      const { contactId } = await ensureLeadContact(orgId, await db('leads').where('id', leadId).first());
      await queueCall({
        orgId, agentId: intake.call.agent_id, numberId: intake.call.number_id, contactId,
        to: lead.phone_e164, source: 'automation', scheduledAt: at, leadId,
      });
      await addEvent(orgId, leadId, `AI call booked for ${at.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}`);
    } catch (err: any) {
      await addEvent(orgId, leadId, `AI call not booked: ${err.message}`);
    }
  }

  // 5. Follow-up sequence (stops when they reply)
  if (intake.sequence.enabled && intake.sequence.steps.length && intake.whatsapp.account_id && lead.phone_e164) {
    const at = sequenceTime(new Date(lead.created_at), intake.sequence.steps, 0);
    if (at) await db('leads').where('id', leadId).update({ sequence_step: 0, sequence_next_at: at, sequence_ended: null });
  }

  // 6. AI reads the enquiry: hot / warm / cold, answers, junk
  await queueQualification(leadId);
}

// ---------- Follow-up sequence ----------

const productOf = (lead: any) => String(lead.source_detail || '').replace(/^IndiaMART:\s*/i, '').replace(/^indiamart$/i, '');

async function endSequence(lead: any, reason: string) {
  await db('leads').where('id', lead.id).update({ sequence_next_at: null, sequence_ended: reason });
  await addEvent(lead.org_id, lead.id, `Follow-up messages stopped: ${reason}`);
}

/** The `lead-sequence` job (every 10 minutes): send each due follow-up unless the lead replied or was moved on. */
export async function runLeadSequences(now = new Date()) {
  const due = await db('leads as l').join('organizations as o', 'o.id', 'l.org_id')
    .where('o.status', 'active').where('l.sequence_next_at', '<=', now)
    .orderBy('l.sequence_next_at').limit(300).select('l.*', 'o.settings as org_settings');
  for (const lead of due) {
    try {
      const intake = readIntake(lead.org_settings?.lead_intake);
      const steps = orderedSteps(intake.sequence.steps);
      if (!intake.sequence.enabled || !intake.whatsapp.account_id) { await endSequence(lead, 'follow-ups were turned off'); continue; }
      const replied = await db('whatsapp_messages').where({ org_id: lead.org_id, phone_e164: lead.phone_e164, direction: 'in' })
        .where('created_at', '>', lead.created_at).first('id');
      const stop = sequenceStopReason(lead, !!replied);
      if (stop) { await endSequence(lead, stop === 'replied' ? 'the lead replied' : stop === 'closed' ? 'the lead was closed' : 'the team moved the lead on'); continue; }
      const step = steps[lead.sequence_step];
      if (!step) { await endSequence(lead, 'all messages sent'); continue; }

      const account = await db('whatsapp_accounts').where({ id: intake.whatsapp.account_id, org_id: lead.org_id }).first();
      if (!account) { await endSequence(lead, 'the WhatsApp number was removed'); continue; }
      if (account.status !== 'connected') {
        await db('leads').where('id', lead.id).update({ sequence_next_at: callTime(new Date(now.getTime() + 3600_000), 0) });
        continue;
      }
      const { contactId } = await ensureLeadContact(lead.org_id, lead);
      const contact = await db('contacts').where('id', contactId).first();
      if (contact?.whatsapp_opt_out) { await endSequence(lead, 'they opted out of WhatsApp'); continue; }
      const meta = account.provider === 'meta_cloud';
      await queueOutbound({
        orgId: lead.org_id, account, phoneE164: lead.phone_e164,
        contact: { ...contact, lead_product: productOf(lead) },
        ...(meta ? { templateId: step.template_id, variableMapping: step.variable_mapping } : { body: step.message }),
        sentBy: 'automation',
      });
      const nextIndex = lead.sequence_step + 1;
      const next = sequenceTime(new Date(lead.created_at), steps, nextIndex);
      await db('leads').where('id', lead.id).update({
        sequence_step: nextIndex, sequence_next_at: next, sequence_ended: next ? null : 'all messages sent', last_activity_at: now,
      });
      await addEvent(lead.org_id, lead.id, `Day ${step.day} follow-up sent on WhatsApp`);
    } catch (err: any) {
      await endSequence(lead, `could not send (${String(err.message).slice(0, 150)})`).catch(() => undefined);
    }
  }
  return due.length;
}

// ---------- Report ----------

/** This month's leads by source, how fast the first reply went out, and how many turned hot or won. */
export async function intakeReport(orgId: string, days = 30) {
  const since = new Date(Date.now() - days * 24 * 3600_000);
  const rows = await db('leads').where('org_id', orgId).where('created_at', '>=', since)
    .groupBy('source')
    .select('source',
      db.raw('count(*)::int as leads'),
      db.raw(`count(*) filter (where temperature = 'hot')::int as hot`),
      db.raw(`count(*) filter (where status = 'won')::int as won`),
      db.raw(`count(*) filter (where status = 'lost' and lost_reason ilike 'junk%')::int as junk`),
      db.raw(`count(first_reply_at)::int as replied`),
      db.raw(`percentile_cont(0.5) within group (order by extract(epoch from first_reply_at - created_at)) as median_reply_seconds`))
    .orderBy('leads', 'desc');
  return rows.map((r: any) => ({ ...r, median_reply_seconds: r.median_reply_seconds == null ? null : Math.round(Number(r.median_reply_seconds)) }));
}
