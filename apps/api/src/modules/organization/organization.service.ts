// Organization-wide choices: which app modules are switched on, and the first-time setup.
import { db } from '../../config/database.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { getOrgLimits, invalidateLimitsCache } from '../usage/usage.service.js';
import { MODULES, isModuleKey, moduleSwitches, type ModuleKey } from './modules.config.js';
import type { OnboardingInput, UpdateModulesInput } from './organization.schema.js';

async function orgSettings(orgId: string): Promise<Record<string, any>> {
  const org = await db('organizations').where({ id: orgId }).select('settings').first();
  if (!org) throw new AppError(404, 'Organization not found');
  return typeof org.settings === 'string' ? JSON.parse(org.settings) : (org.settings || {});
}

async function saveSettings(orgId: string, settings: Record<string, unknown>) {
  await db('organizations').where({ id: orgId }).update({ settings: JSON.stringify(settings), updated_at: new Date() });
  await invalidateLimitsCache(orgId);
}

export async function listModules(orgId: string) {
  const limits = await getOrgLimits(orgId);
  return MODULES.map((m) => ({ key: m.key, label: m.label, ...limits.modules[m.key] }));
}

export async function updateModules(orgId: string, input: UpdateModulesInput) {
  const limits = await getOrgLimits(orgId);
  for (const [key, on] of Object.entries(input)) {
    if (on && isModuleKey(key) && !limits.modules[key].in_plan) {
      throw new AppError(402, `${MODULES.find((m) => m.key === key)?.label} is not in your plan. Upgrade to use it.`);
    }
  }
  const settings = await orgSettings(orgId);
  const current: Record<string, boolean> = {};
  for (const m of MODULES) current[m.key] = settings.modules?.[m.key] !== false;
  settings.modules = moduleSwitches({ ...current, ...input });
  await saveSettings(orgId, settings);
  return listModules(orgId);
}

export async function completeOnboarding(orgId: string, input: OnboardingInput) {
  const settings = await orgSettings(orgId);
  if (input.modules) {
    // Modules outside the plan can't be picked; they stay as the plan decides
    settings.modules = moduleSwitches(input.modules);
  }
  settings.onboarding_goals = input.goals;
  settings.onboarded_at = new Date().toISOString();
  delete settings.onboarding_pending;
  await saveSettings(orgId, settings);
  return listModules(orgId);
}

export async function onboardingPending(orgId: string): Promise<boolean> {
  return (await orgSettings(orgId)).onboarding_pending === true;
}

const count = async (q: any) => Number((await q.count('* as n').first())?.n || 0);

/** What keeps running if this module is switched off, for the warning before switching it off. */
export async function activeItems(orgId: string, key: ModuleKey): Promise<Array<{ label: string; count: number }>> {
  const items: Array<{ label: string; count: number }> = [];
  const add = (label: string, n: number) => { if (n > 0) items.push({ label, count: n }); };
  const runningAutomationsWith = (where: (q: any) => void) => count(
    db('automation_campaigns as a').where({ 'a.org_id': orgId, 'a.state': 'running' })
      .whereExists(function (this: any) {
        this.select(db.raw('1')).from('automation_activities as x').whereRaw('x.campaign_id = a.id');
        where(this);
      }),
  );

  switch (key) {
    case 'email':
      add('email campaigns scheduled or sending', await count(db('campaigns').where({ org_id: orgId }).whereIn('state', ['scheduled', 'in_queue', 'sending'])));
      add('running automations that send email', await runningAutomationsWith((q) => q.where('x.activity_type', 'email')));
      break;
    case 'automations':
      add('running automations', await count(db('automation_campaigns').where({ org_id: orgId, state: 'running' })));
      break;
    case 'whatsapp':
      add('WhatsApp campaigns scheduled or sending', await count(db('whatsapp_campaigns').where({ org_id: orgId }).whereIn('state', ['scheduled', 'queued', 'sending'])));
      add('connected WhatsApp numbers (replies, AI and chatbots keep answering)', await count(db('whatsapp_accounts').where({ org_id: orgId, status: 'connected' })));
      add('connected stores (COD confirmations and cart reminders)', await count(db('whatsapp_stores').where({ org_id: orgId, is_active: true })));
      add('running automations with WhatsApp steps', await runningAutomationsWith((q) => q.where('x.activity_type', 'whatsapp')));
      break;
    case 'voice':
      add('AI call campaigns scheduled or running', await count(db('voice_campaigns').where({ org_id: orgId }).whereIn('state', ['scheduled', 'queued', 'running'])));
      add('phone numbers that answer incoming calls', await count(db('voice_numbers').where({ org_id: orgId, is_active: true }).whereNotNull('inbound_agent_id')));
      add('running automations with AI call steps', await runningAutomationsWith((q) => q.where('x.action_type', 'ai_call')));
      break;
    case 'social':
      add('scheduled social posts', await count(db('social_posts').where({ org_id: orgId, status: 'scheduled' })));
      break;
    case 'leads':
      break;
    case 'copilot':
      break;
  }
  return items;
}
