// App modules an organization can switch on or off, and the first-time setup goals.
// Must match MODULE_KEYS / GOAL_MODULES in apps/api/src/modules/organization/modules.config.ts
import { useCallback } from 'react';
import {
  Inbox, Mail, MessageCircle, PhoneCall, Share2, ShoppingBag, Sparkles, Workflow,
} from 'lucide-react';
import { useAuthStore } from '../stores/auth.store';

export type ModuleKey = 'email' | 'automations' | 'whatsapp' | 'voice' | 'social' | 'leads' | 'copilot';

export interface ModuleInfo {
  key: ModuleKey;
  label: string;
  description: string;
  icon: typeof Mail;
}

export const MODULES: ModuleInfo[] = [
  { key: 'email', label: 'Email marketing', description: 'Email campaigns, templates and transactional email', icon: Mail },
  { key: 'automations', label: 'Automations', description: 'Journeys that send email, WhatsApp and calls by themselves', icon: Workflow },
  { key: 'whatsapp', label: 'WhatsApp', description: 'Inbox, campaigns, chatbots, store orders and payments', icon: MessageCircle },
  { key: 'voice', label: 'AI calls', description: 'AI agents that call customers and answer your number', icon: PhoneCall },
  { key: 'social', label: 'Social media', description: 'Write, schedule and track social posts', icon: Share2 },
  { key: 'leads', label: 'Leads', description: 'Enquiries from forms and ads, scored by AI', icon: Inbox },
  { key: 'copilot', label: 'Copilot', description: 'Ask AI to plan and draft your marketing', icon: Sparkles },
];

export type GoalKey = 'email' | 'whatsapp_chat' | 'store' | 'voice' | 'social' | 'leads' | 'ai_help';

export const GOALS: { key: GoalKey; title: string; description: string; icon: typeof Mail; modules: ModuleKey[] }[] = [
  { key: 'email', title: 'Send email newsletters and offers', description: 'Campaigns to your customer list, welcome emails', icon: Mail, modules: ['email', 'automations'] },
  { key: 'whatsapp_chat', title: 'Chat and sell on WhatsApp', description: 'Reply to customers, send offers, run a chatbot', icon: MessageCircle, modules: ['whatsapp'] },
  { key: 'store', title: 'Confirm COD orders and recover carts', description: 'For Shopify and WooCommerce stores', icon: ShoppingBag, modules: ['whatsapp'] },
  { key: 'voice', title: 'Call customers with an AI agent', description: 'Follow-ups, reminders and answering calls', icon: PhoneCall, modules: ['voice'] },
  { key: 'social', title: 'Post on social media', description: 'Instagram, Facebook, LinkedIn, YouTube and more', icon: Share2, modules: ['social'] },
  { key: 'leads', title: 'Capture and follow up leads', description: 'Collect enquiries and follow up automatically', icon: Inbox, modules: ['leads', 'automations'] },
  { key: 'ai_help', title: 'Get AI help writing marketing', description: 'Plans, posts and emails drafted for you', icon: Sparkles, modules: ['copilot'] },
];

export function modulesForGoals(goals: GoalKey[]): Set<ModuleKey> {
  return new Set(GOALS.filter((g) => goals.includes(g.key)).flatMap((g) => g.modules));
}

/** isOn('whatsapp'): the module is in the plan and switched on. Unknown (not loaded yet) counts as on. */
export function useModules() {
  const modules = useAuthStore((s) => s.user?.modules);
  const isOn = useCallback((key: ModuleKey | undefined) => !key || modules?.[key]?.enabled !== false, [modules]);
  return { modules, isOn };
}

// Which module a page belongs to, by path prefix (pages not listed are always available)
const PATH_MODULES: [string, ModuleKey][] = [
  ['/campaigns', 'email'], ['/templates', 'email'], ['/transactional', 'email'],
  ['/automations', 'automations'],
  ['/whatsapp', 'whatsapp'],
  ['/calls', 'voice'],
  ['/social', 'social'],
  ['/leads', 'leads'],
  ['/copilot', 'copilot'],
];

export function moduleForPath(pathname: string): ModuleKey | undefined {
  return PATH_MODULES.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))?.[1];
}
