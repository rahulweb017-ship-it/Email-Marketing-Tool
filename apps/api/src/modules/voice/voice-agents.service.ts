// AI voice agents: who the caller talks to, what they know and how they sound.
import { db } from '../../config/database.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { toE164 } from '../../shared/utils/phone.js';
import { previewVoice, SpeechError } from './speech/sarvam.js';
import type { AgentInput } from './voice.schema.js';

const JSON_COLUMNS = ['languages', 'voices', 'extraction_fields', 'whatsapp_messages'] as const;

/** The WhatsApp number and templates an agent sends from must belong to this org. */
async function checkWhatsApp(orgId: string, input: Partial<AgentInput>, current?: any) {
  const accountId = input.whatsapp_account_id !== undefined ? input.whatsapp_account_id : current?.whatsapp_account_id ?? null;
  const messages = input.whatsapp_messages;
  if (input.whatsapp_account_id) {
    const account = await db('whatsapp_accounts').where({ id: input.whatsapp_account_id, org_id: orgId }).first();
    if (!account) throw new AppError(400, 'That WhatsApp number was not found');
  }
  if (!messages?.length) return;
  if (!accountId) throw new AppError(400, 'Pick the WhatsApp number these messages are sent from');
  const account = await db('whatsapp_accounts').where({ id: accountId, org_id: orgId }).first();
  const templateIds = messages.map((m) => m.template_id).filter(Boolean) as string[];
  const templates = templateIds.length
    ? await db('whatsapp_templates').where('org_id', orgId).whereIn('id', templateIds).select('id', 'source', 'status', 'variables')
    : [];
  const byId = new Map(templates.map((t) => [t.id, t]));
  for (const m of messages) {
    const template = m.template_id ? byId.get(m.template_id) : null;
    if (m.template_id && !template) throw new AppError(400, `"${m.label}": template not found`);
    if (template?.source === 'meta') {
      const vars = typeof template.variables === 'string' ? JSON.parse(template.variables) : template.variables || [];
      // A call has no field mapping to fill {{1}} with, and Meta rejects a template sent with blanks.
      if (vars.length) throw new AppError(400, `"${m.label}": pick a Meta template without {{1}}-style placeholders`);
    }
    // Meta only allows free text inside 24 h of the customer's last message, which a phone call never is.
    if (account?.provider === 'meta_cloud' && byId.get(m.template_id || '')?.source !== 'meta') {
      throw new AppError(400, `"${m.label}": a Meta WhatsApp number can only send an approved template here`);
    }
  }
}

function serialize(input: Partial<AgentInput>) {
  const row: Record<string, unknown> = { ...input };
  for (const key of JSON_COLUMNS) if (row[key] !== undefined) row[key] = JSON.stringify(row[key]);
  if (input.transfer_number !== undefined) {
    if (input.transfer_number) {
      const phone = toE164(input.transfer_number, 'IN');
      if (!phone) throw new AppError(400, 'The transfer number is not valid');
      row.transfer_number = phone;
    } else {
      row.transfer_number = null;
    }
  }
  return row;
}

export async function listAgents(orgId: string) {
  const agents = await db('voice_agents').where('org_id', orgId).orderBy('created_at', 'desc')
    .select('id', 'name', 'agent_name', 'goal', 'default_language', 'languages', 'voices', 'is_active', 'created_at', 'updated_at');
  const counts = await db('calls').where('org_id', orgId).whereNotNull('agent_id')
    .groupBy('agent_id').select('agent_id').count('id as calls');
  const byAgent = new Map(counts.map((c: any) => [c.agent_id, Number(c.calls)]));
  return agents.map((a) => ({ ...a, calls: byAgent.get(a.id) || 0 }));
}

export async function getAgent(orgId: string, agentId: string) {
  const agent = await db('voice_agents').where({ id: agentId, org_id: orgId }).first();
  if (!agent) throw new AppError(404, 'Agent not found');
  return agent;
}

export async function createAgent(orgId: string, userId: string, input: AgentInput) {
  await checkWhatsApp(orgId, input);
  const [row] = await db('voice_agents').insert({ ...serialize(input), org_id: orgId, created_by: userId }).returning('*');
  return row;
}

export async function updateAgent(orgId: string, agentId: string, input: Partial<AgentInput>) {
  const current = await getAgent(orgId, agentId);
  const languages: string[] = input.languages ?? (typeof current.languages === 'string' ? JSON.parse(current.languages) : current.languages);
  const defaultLanguage = input.default_language ?? current.default_language;
  if (!languages.includes(defaultLanguage)) throw new AppError(400, 'The default language must be one of the agent languages');
  await checkWhatsApp(orgId, input, current);
  await db('voice_agents').where('id', agentId).update({ ...serialize(input), updated_at: new Date() });
  return getAgent(orgId, agentId);
}

export async function deleteAgent(orgId: string, agentId: string) {
  await getAgent(orgId, agentId);
  const inUse = await db('voice_campaigns').where({ agent_id: agentId, org_id: orgId })
    .whereIn('state', ['draft', 'scheduled', 'queued', 'running', 'paused']).first();
  if (inUse) throw new AppError(400, `Campaign "${inUse.name}" uses this agent. Finish or delete it first, or turn the agent off instead.`);
  await db('voice_agents').where('id', agentId).delete();
}

const SAMPLE_LINES: Record<string, string> = {
  'hi-IN': 'नमस्ते! आज हमारे पास आपके लिए एक खास offer है। क्या आपके पास दो मिनट हैं?',
  'en-IN': 'Hello! Thanks for taking my call. I have a quick update about your booking.',
  'ta-IN': 'வணக்கம்! உங்களுக்கு எப்படி உதவ முடியும்?',
  'te-IN': 'నమస్కారం! నేను మీకు ఎలా సహాయం చేయగలను?',
  'kn-IN': 'ನಮಸ್ಕಾರ! ನಾನು ನಿಮಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡಬಹುದು?',
};

export async function voicePreview(input: { language: string; speaker: string; text?: string; pace?: number }) {
  try {
    return await previewVoice(input.text || SAMPLE_LINES[input.language] || SAMPLE_LINES['en-IN'], input);
  } catch (err) {
    if (err instanceof SpeechError) throw new AppError(err.statusCode === 503 ? 503 : 502, err.message);
    throw err;
  }
}
