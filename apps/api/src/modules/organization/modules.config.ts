// App modules an organization can switch on or off, and the first-time setup goals that pick them.
// Pure (unit tested). The web app keeps a copy of MODULES / GOALS in apps/web/src/lib/modules.ts: keep them in step.

export const MODULE_KEYS = ['email', 'automations', 'whatsapp', 'voice', 'social', 'leads', 'copilot'] as const;
export type ModuleKey = typeof MODULE_KEYS[number];

export interface ModuleDef {
  key: ModuleKey;
  label: string;
  /** Plan feature flag the module also needs (plans.features / limits_override.features) */
  planFeature?: string;
  /** The flag counts as on unless a plan sets it to false (older plans never had it) */
  planFeatureDefaultOn?: boolean;
}

export const MODULES: ModuleDef[] = [
  { key: 'email', label: 'Email marketing', planFeature: 'email', planFeatureDefaultOn: true },
  { key: 'automations', label: 'Automations', planFeature: 'automations', planFeatureDefaultOn: true },
  { key: 'whatsapp', label: 'WhatsApp', planFeature: 'whatsapp' },
  { key: 'voice', label: 'AI calls', planFeature: 'voice' },
  { key: 'social', label: 'Social media', planFeature: 'social', planFeatureDefaultOn: true },
  { key: 'leads', label: 'Leads' },
  { key: 'copilot', label: 'Copilot' },
];

export const GOAL_KEYS = ['email', 'whatsapp_chat', 'store', 'voice', 'social', 'leads', 'ai_help'] as const;
export type GoalKey = typeof GOAL_KEYS[number];

export const GOAL_MODULES: Record<GoalKey, ModuleKey[]> = {
  email: ['email', 'automations'],
  whatsapp_chat: ['whatsapp'],
  store: ['whatsapp'],
  voice: ['voice'],
  social: ['social'],
  leads: ['leads', 'automations'],
  ai_help: ['copilot'],
};

export interface ModuleState { enabled: boolean; in_plan: boolean; switched_on: boolean }
export type ModuleMap = Record<ModuleKey, ModuleState>;

export function isModuleKey(value: string): value is ModuleKey {
  return (MODULE_KEYS as readonly string[]).includes(value);
}

/**
 * What each module is for this org: in the plan, switched on by the org, and both (enabled).
 * A module the org never touched counts as switched on, so existing orgs see no change.
 */
export function effectiveModules(planFeatures: Record<string, unknown> | null | undefined, orgSettings: { modules?: Record<string, unknown> } | null | undefined): ModuleMap {
  const switches = orgSettings?.modules || {};
  const out = {} as ModuleMap;
  for (const m of MODULES) {
    const flag = m.planFeature ? planFeatures?.[m.planFeature] : true;
    const inPlan = m.planFeatureDefaultOn ? flag !== false : !!flag;
    const switchedOn = switches[m.key] !== false;
    out[m.key] = { enabled: inPlan && switchedOn, in_plan: inPlan, switched_on: switchedOn };
  }
  return out;
}

/** Modules to pre-tick for the goals picked on the setup screen */
export function modulesForGoals(goals: readonly string[]): ModuleKey[] {
  const picked = new Set<ModuleKey>();
  for (const g of goals) for (const m of GOAL_MODULES[g as GoalKey] || []) picked.add(m);
  return MODULE_KEYS.filter((k) => picked.has(k));
}

/** Stored form: only switched-off modules are kept, as false */
export function moduleSwitches(enabled: Partial<Record<string, boolean>>): Partial<Record<ModuleKey, false>> {
  const out: Partial<Record<ModuleKey, false>> = {};
  for (const k of MODULE_KEYS) if (enabled[k] === false) out[k] = false;
  return out;
}

/**
 * Requests still allowed when a module is switched off: reading, and stopping things that are running
 * (anything already scheduled keeps going, so people must still be able to pause or cancel it).
 */
export function allowedWhenOff(method: string, path: string): boolean {
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  return /\/(pause|cancel|stop|disable|deactivate)\/?$/.test(path.split('?')[0]);
}
