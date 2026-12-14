// Worker: after a call ends — bill the minutes, summarise the conversation with Claude, extract the fields the
// agent was asked to collect, and file the result as a lead (source "call").
import { z } from 'zod/v4';
import { db } from '../../config/database.js';
import { generate } from '../ai/ai.client.js';
import { queueQualification, updateLead, upsertLead, type UpdateLeadInput } from '../leads/leads.service.js';
import { CLOSED_STATUSES } from '../leads/leads.utils.js';
import { incrementCallMinutes, getOrgLimits } from '../usage/usage.service.js';
import { agentConfigFromRow } from './runtime/context.js';
import { BROWSER_TEST_SOURCE, maybeCompleteVoiceCampaign, setCallStatus } from './voice.shared.js';
import { CALL_OUTCOMES, billedMinutes, isTerminal, type CallOutcome } from './voice.utils.js';

const SummarySchema = z.object({
  summary: z.string().describe('Two or three sentences in English: what the caller wanted, what was agreed, and any follow-up needed'),
  outcome: z.enum(CALL_OUTCOMES),
  sentiment: z.enum(['positive', 'neutral', 'negative']),
  temperature: z.enum(['hot', 'warm', 'cold']).describe('hot = ready to act now, warm = interested, cold = not interested'),
  fields: z.array(z.object({ key: z.string(), value: z.string() }))
    .describe('Values for the requested fields that the caller actually stated. Leave out anything not said.'),
});

const json = <T>(v: unknown, fallback: T): T => (v == null ? fallback : typeof v === 'string' ? JSON.parse(v) : v as T);

export async function processPostCall(callId: string) {
  const call = await db('calls').where('id', callId).first();
  if (!call || call.post_processed_at) return;

  // The gateway can finish before the provider's final webhook. Close the call ourselves after a grace period.
  if (!isTerminal(call.status)) {
    if (call.ended_at && Date.now() - new Date(call.ended_at).getTime() > 5_000) {
      await setCallStatus(call.id, call.answered_at ? 'completed' : 'failed', {});
    } else {
      throw new Error('Call has not ended yet'); // BullMQ retries with backoff
    }
  }
  const claimed = await db('calls').where({ id: callId }).whereNull('post_processed_at')
    .update({ post_processed_at: new Date() }, ['*']);
  if (!claimed.length) return; // another worker got it
  const row = claimed[0];

  // ─── Minutes ───
  let duration = row.duration_s as number | null;
  if (duration == null && row.answered_at && row.ended_at) {
    duration = Math.max(0, Math.round((new Date(row.ended_at).getTime() - new Date(row.answered_at).getTime()) / 1000));
  }
  const minutes = row.answered_at ? billedMinutes(duration) : 0;
  await incrementCallMinutes(row.org_id, minutes);

  // ─── Conversation ───
  const turns = await db('call_turns').where('call_id', callId).orderBy('id').select('role', 'text');
  const userTurns = turns.filter((t) => t.role === 'user');
  const flags = json<Record<string, any>>(row.flags, {});
  const agentRow = row.agent_id ? await db('voice_agents').where('id', row.agent_id).first() : null;
  const agent = agentRow ? agentConfigFromRow(agentRow) : null;

  const updates: Record<string, unknown> = { duration_s: duration, billed_minutes: minutes, updated_at: new Date() };
  let outcome: CallOutcome | null = row.outcome;
  let summary: string | null = null;
  let temperature: string | null = flags.temperature || null;
  let extracted: Record<string, string> = {};

  if (!userTurns.length) {
    if (row.answered_at) outcome ??= 'no_conversation';
  } else {
    const limits = await getOrgLimits(row.org_id);
    if (limits.features?.voice_ai !== false) {
      try {
        const transcript = turns.map((t) => `${t.role === 'agent' ? 'Agent' : t.role === 'user' ? 'Caller' : 'Action'}: ${t.text}`).join('\n');
        const fields = agent?.extraction_fields || [];
        const result = await generate({
          charge: { orgId: row.org_id, feature: 'voice_post_call' },
          system: [{
            type: 'text',
            text: `You review transcripts of AI phone calls made for a business and write the call record. The transcript came from speech recognition and may be in Hindi, English, Hinglish, Tamil, Telugu or Kannada; write the record in English. Judge only from what was said. Outcomes: interested, not_interested, callback_requested, do_not_call (asked not to be called), wrong_number, voicemail, transferred (handed to a person), completed (purpose fulfilled, e.g. reminder acknowledged), no_conversation.`,
          }],
          prompt: `Call goal: ${agent?.goal || 'not specified'}
${fields.length ? `Fields to extract (use these keys): ${fields.map((f) => `${f.key} = ${f.label}${f.description ? ` (${f.description})` : ''}`).join('; ')}` : 'No fields to extract.'}
Actions the agent took during the call: ${JSON.stringify(flags)}

<transcript>
${transcript.slice(0, 40_000)}
</transcript>`,
          schema: SummarySchema,
          effort: 'low',
          maxTokens: 2000,
        });
        summary = result.summary;
        outcome = row.outcome === 'transferred' ? 'transferred' : result.outcome;
        updates.sentiment = result.sentiment;
        temperature ??= result.temperature;
        const allowed = new Set(fields.map((f) => f.key));
        extracted = Object.fromEntries(result.fields.filter((f) => allowed.has(f.key) && f.value).map((f) => [f.key, f.value.slice(0, 500)]));
      } catch (err: any) {
        console.warn(`[voice-post-call] summary skipped for ${callId}: ${err.message}`);
      }
    }
    // Facts the agent recorded live win over the model's after-the-fact reading
    if (flags.opt_out) outcome = 'do_not_call';
    else if (flags.transferred) outcome = 'transferred';
    else if (flags.callback && outcome !== 'interested') outcome = 'callback_requested';
    outcome ??= 'completed';
  }
  if (outcome) updates.outcome = outcome;
  if (summary) updates.summary = summary;
  updates.extracted = JSON.stringify(extracted);

  // ─── Lead ─── (not for browser tests: the tester isn't a prospect)
  if (userTurns.length && row.source !== BROWSER_TEST_SOURCE) {
    const phone = row.direction === 'outbound' ? row.to_e164 : row.from_e164;
    const contact = row.contact_id ? await db('contacts').where('id', row.contact_id).first() : null;
    const notes = Array.isArray(flags.notes) ? flags.notes.join(' ') : '';
    const message = [summary || `AI call (${outcome})`, notes, flags.callback ? `Callback requested: ${flags.callback.when}` : '']
      .filter(Boolean).join('\n');
    const lead = await upsertLead(row.org_id, {
      source: 'call',
      source_detail: agentRow?.name ? `AI call: ${agentRow.name}` : 'AI call',
      name: contact ? [contact.first_name, contact.last_name].filter(Boolean).join(' ') || undefined : undefined,
      email: contact?.email || undefined,
      phone,
      company: contact?.company_name || undefined,
      message,
      contact_id: row.contact_id,
    });
    updates.lead_id = lead.id;
    const leadUpdates: Record<string, unknown> = { last_activity_at: new Date(), updated_at: new Date() };
    if (summary) leadUpdates.ai_summary = summary;
    // What the agent found out (e.g. district, investment) is kept on the lead under the field's label
    const labels = new Map((agent?.extraction_fields || []).map((f) => [f.key, f.label || f.key]));
    const answers = Object.fromEntries(Object.entries(extracted).map(([k, v]) => [labels.get(k) || k, v]));
    if (Object.keys(answers).length) leadUpdates.fields = db.raw(`coalesce(fields, '{}'::jsonb) || ?::jsonb`, [JSON.stringify(answers)]);
    await db('leads').where('id', lead.id).update(leadUpdates);
    // Stage and temperature go through updateLead so history, automations and a hand-set temperature are respected.
    const current = await db('leads').where('id', lead.id).first('status', 'temperature_set_by');
    const changes: UpdateLeadInput = {};
    const wanted = flags.lead_status === 'qualified' ? 'interested' : flags.lead_status === 'unqualified' ? 'lost' : flags.lead_status;
    const lostOutcome = outcome === 'do_not_call' || outcome === 'wrong_number' || outcome === 'not_interested';
    const rank: Record<string, number> = { new: 0, contacted: 1, interested: 2, negotiation: 3 };
    if (current && !CLOSED_STATUSES.includes(current.status)) {
      if (wanted === 'lost' || (!wanted && lostOutcome)) {
        changes.status = 'lost';
        changes.lost_reason = outcome === 'wrong_number' ? 'Wrong number' : outcome === 'do_not_call' ? 'Asked not to be called' : 'Not interested';
      } else {
        const target = wanted === 'interested' ? 'interested' : 'contacted';
        if ((rank[current.status] ?? 0) < rank[target]) changes.status = target;
      }
    }
    if (temperature && current?.temperature_set_by !== 'user') {
      changes.temperature = temperature as 'hot' | 'warm' | 'cold';
      changes.temperature_set_by = 'ai';
    }
    if (Object.keys(changes).length) await updateLead(row.org_id, null, lead.id, changes);
    await db('lead_events').insert({ lead_id: lead.id, org_id: row.org_id, type: 'call', body: message }).catch(() => undefined);
    if (!summary) await queueQualification(lead.id);
  }

  await db('calls').where('id', callId).update(updates);
  await maybeCompleteVoiceCampaign(row.campaign_id);
}
