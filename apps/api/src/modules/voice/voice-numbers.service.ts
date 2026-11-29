// Telephony accounts (the tenant's Plivo/Twilio login) and the phone numbers on them.
import crypto from 'crypto';
import { db } from '../../config/database.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { toE164 } from '../../shared/utils/phone.js';
import { getOrgLimits } from '../usage/usage.service.js';
import { createProvider } from './providers/index.js';
import { TelephonyError } from './providers/types.js';
import { encryptVoiceCredentials, voiceUrls } from './voice.shared.js';
import type { NumberInput } from './voice.schema.js';

const ACCOUNT_PUBLIC = ['id', 'org_id', 'provider', 'name', 'status', 'last_error', 'created_at', 'updated_at'];

export async function listAccounts(orgId: string) {
  return db('voice_provider_accounts').where('org_id', orgId).select(ACCOUNT_PUBLIC).orderBy('created_at');
}

export async function createAccount(orgId: string, userId: string, input: { provider: string; name: string; credentials: any }) {
  try {
    await createProvider(input.provider, input.credentials).verify();
  } catch (err) {
    const message = err instanceof TelephonyError ? err.message : (err as Error).message;
    throw new AppError(400, `Could not sign in to ${input.provider}: ${message}`);
  }
  const [row] = await db('voice_provider_accounts').insert({
    org_id: orgId,
    provider: input.provider,
    name: input.name,
    credentials_encrypted: encryptVoiceCredentials(input.credentials),
    created_by: userId,
  }).returning(ACCOUNT_PUBLIC);
  return row;
}

export async function deleteAccount(orgId: string, accountId: string) {
  const inUse = await db('voice_campaigns as c').join('voice_numbers as n', 'n.id', 'c.number_id')
    .where({ 'n.account_id': accountId, 'c.org_id': orgId }).whereIn('c.state', ['queued', 'running', 'scheduled', 'paused']).first();
  if (inUse) throw new AppError(400, 'A call campaign is using a number on this account. Finish or cancel it first.');
  const deleted = await db('voice_provider_accounts').where({ id: accountId, org_id: orgId }).delete();
  if (!deleted) throw new AppError(404, 'Account not found');
}

function withUrls(row: any) {
  return { ...row, inbound_url: voiceUrls.inbound(row.provider, row.id, row.inbound_token), inbound_token: undefined };
}

export async function listNumbers(orgId: string) {
  const rows = await db('voice_numbers as n')
    .join('voice_provider_accounts as a', 'a.id', 'n.account_id')
    .leftJoin('voice_agents as ag', 'ag.id', 'n.inbound_agent_id')
    .where('n.org_id', orgId)
    .select('n.*', 'a.provider', 'a.name as account_name', 'ag.name as inbound_agent_name')
    .orderBy('n.created_at');
  return rows.map(withUrls);
}

export async function getNumberRow(orgId: string, numberId: string) {
  const row = await db('voice_numbers as n').join('voice_provider_accounts as a', 'a.id', 'n.account_id')
    .where({ 'n.id': numberId, 'n.org_id': orgId }).select('n.*', 'a.provider', 'a.status as account_status').first();
  if (!row) throw new AppError(404, 'Phone number not found');
  return row;
}

async function checkAgent(orgId: string, agentId: string | null | undefined) {
  if (!agentId) return;
  const agent = await db('voice_agents').where({ id: agentId, org_id: orgId }).first();
  if (!agent) throw new AppError(404, 'Agent not found');
}

export async function createNumber(orgId: string, input: NumberInput) {
  const account = await db('voice_provider_accounts').where({ id: input.account_id, org_id: orgId }).first();
  if (!account) throw new AppError(404, 'Telephony account not found');
  const phone = toE164(input.phone, 'IN');
  if (!phone) throw new AppError(400, 'That phone number is not valid');
  await checkAgent(orgId, input.inbound_agent_id);
  const limits = await getOrgLimits(orgId);
  const [{ count }] = await db('voice_numbers').where('org_id', orgId).count('id as count');
  if (Number(count) >= limits.max_voice_numbers) {
    throw new AppError(402, `Your plan allows ${limits.max_voice_numbers} calling number(s). Upgrade to add more.`);
  }
  const existing = await db('voice_numbers').where({ org_id: orgId, phone_e164: phone }).first();
  if (existing) throw new AppError(409, 'This number is already added');
  const [row] = await db('voice_numbers').insert({
    org_id: orgId,
    account_id: input.account_id,
    phone_e164: phone,
    label: input.label ?? null,
    caller_id_type: input.caller_id_type,
    inbound_agent_id: input.inbound_agent_id ?? null,
    inbound_token: crypto.randomBytes(24).toString('hex'),
  }).returning('id');
  return (await listNumbers(orgId)).find((n) => n.id === row.id);
}

export async function updateNumber(orgId: string, numberId: string, input: Partial<NumberInput>) {
  await getNumberRow(orgId, numberId);
  await checkAgent(orgId, input.inbound_agent_id);
  const updates: Record<string, unknown> = { updated_at: new Date() };
  for (const key of ['label', 'caller_id_type', 'inbound_agent_id', 'is_active'] as const) {
    if (input[key] !== undefined) updates[key] = input[key];
  }
  await db('voice_numbers').where('id', numberId).update(updates);
  return (await listNumbers(orgId)).find((n) => n.id === numberId);
}

export async function deleteNumber(orgId: string, numberId: string) {
  await getNumberRow(orgId, numberId);
  const inUse = await db('voice_campaigns').where({ number_id: numberId, org_id: orgId })
    .whereIn('state', ['queued', 'running', 'scheduled', 'paused', 'draft']).first();
  if (inUse) throw new AppError(400, `Campaign "${inUse.name}" uses this number. Delete or change it first.`);
  await db('voice_numbers').where('id', numberId).delete();
}
