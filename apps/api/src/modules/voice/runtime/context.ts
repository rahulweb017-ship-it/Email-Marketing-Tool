// Loads everything a live call needs (call, agent, caller, brand) in one place for the gateway.
import { db } from '../../../config/database.js';
import { brandBlock } from '../../ai/brand.service.js';
import { BrowserProvider } from '../providers/browser.provider.js';
import { BROWSER_NO_PHONE, BROWSER_TEST_SOURCE, providerForCall } from '../voice.shared.js';
import { isTerminal } from '../voice.utils.js';
import type { TelephonyProvider } from '../providers/types.js';
import type { AgentConfig } from './agent-brain.js';
import type { CallContext } from './call-session.js';

const json = <T>(v: unknown, fallback: T): T => {
  if (v == null) return fallback;
  if (typeof v === 'string') { try { return JSON.parse(v) as T; } catch { return fallback; } }
  return v as T;
};

export function agentConfigFromRow(row: any): AgentConfig {
  return {
    name: row.name,
    agent_name: row.agent_name,
    goal: row.goal || '',
    greeting: row.greeting || '',
    instructions: row.instructions || '',
    knowledge: row.knowledge || '',
    default_language: row.default_language,
    languages: json<string[]>(row.languages, [row.default_language]),
    voices: json<Record<string, string>>(row.voices, {}),
    pace: Number(row.pace) || 1,
    max_duration_s: row.max_duration_s || 300,
    transfer_number: row.transfer_number || null,
    extraction_fields: json(row.extraction_fields, []),
    whatsapp_account_id: row.whatsapp_account_id || null,
    whatsapp_messages: json(row.whatsapp_messages, []),
  };
}

export async function loadCallContext(callId: string): Promise<{ ctx: CallContext; provider: TelephonyProvider } | null> {
  const call = await db('calls').where('id', callId).first();
  if (!call || isTerminal(call.status)) return null;
  const agentRow = call.agent_id ? await db('voice_agents').where({ id: call.agent_id, org_id: call.org_id }).first() : null;
  if (!agentRow) return null;

  const phone = call.direction === 'outbound' ? call.to_e164 : call.from_e164;
  const contact = call.contact_id
    ? await db('contacts').where({ id: call.contact_id, org_id: call.org_id }).first()
    : phone && phone !== BROWSER_NO_PHONE
      ? await db('contacts').where({ org_id: call.org_id, phone_e164: phone }).first()
      : null;
  const org = await db('organizations').where('id', call.org_id).select('name').first();
  const isTest = call.source === BROWSER_TEST_SOURCE;
  const provider = call.provider === 'browser' ? new BrowserProvider() : await providerForCall(call);

  return {
    provider,
    ctx: {
      isTest,
      call: {
        id: call.id, org_id: call.org_id, direction: call.direction, provider: call.provider,
        provider_call_id: call.provider_call_id, to_e164: call.to_e164, from_e164: call.from_e164,
        number_id: call.number_id, agent_id: call.agent_id, contact_id: call.contact_id ?? contact?.id ?? null,
      },
      agent: agentConfigFromRow(agentRow),
      person: contact ? {
        first_name: contact.first_name, last_name: contact.last_name, company_name: contact.company_name,
        email: contact.email, custom_fields: json(contact.custom_fields, {}),
      } : null,
      contactLanguage: contact?.preferred_language || null,
      brand: await brandBlock(call.org_id).catch(() => ''),
      businessName: org?.name || 'the business',
    },
  };
}
