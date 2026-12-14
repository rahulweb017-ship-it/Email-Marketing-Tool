import type { Knex } from 'knex';

/**
 * A Free plan (founder, 2026-12-15): ₹0, never ends, email only and small, so it costs us almost
 * nothing and is no use to spammers (new accounts are also under review, see sender health).
 * Orgs on it have plan_cycle = 'free' (billing state 'free'). Sign-up can pick it, and a trial or
 * paused account can switch to it from Plan & billing (POST /billing/free). The old hidden 'free'
 * plan row (kind 'legacy', unused) is reused.
 */

const FREE = {
  display_name: 'Free',
  kind: 'bundle',
  module_key: null,
  is_public: true,
  is_active: true,
  is_default: false,
  sort_order: 5,
  price_monthly: 0,
  price_yearly: 0,
  currency: 'INR',
  tagline: 'Start email marketing at no cost',
  highlights: JSON.stringify(['500 contacts', '2,000 emails a month', 'Email campaigns and automations', 'Leads pipeline', '1 team member', '50 AI credits a month', 'Free forever, no card needed']),
  max_contacts: 500,
  max_emails_per_month: 2000,
  max_campaigns: null,
  max_automations: 3,
  max_sending_configs: 1,
  max_users: 1,
  max_lists: 3,
  max_whatsapp_messages_per_month: 0,
  max_whatsapp_accounts: 0,
  max_ai_credits_per_month: 50,
  max_call_minutes_per_month: 0,
  max_concurrent_calls: 0,
  max_voice_numbers: 0,
  features: JSON.stringify({
    email: true, automations: true, social: false, whatsapp: false, whatsapp_ai: false, voice: false, voice_ai: false,
    api_keys: false, webhooks: false, ab_testing: false, whatsapp_api: false,
  }),
};

export async function up(knex: Knex): Promise<void> {
  const existing = await knex('plans').where('name', 'free').first('id');
  if (existing) await knex('plans').where('id', existing.id).update({ ...FREE, updated_at: knex.fn.now() });
  else await knex('plans').insert({ name: 'free', ...FREE });
}

export async function down(knex: Knex): Promise<void> {
  const plan = await knex('plans').where('name', 'free').first('id');
  if (!plan) return;
  // Orgs on Free go back to a plan with no end date (as before this existed, 'free' was hand-assigned)
  await knex('organizations').where('plan_cycle', 'free').update({ plan_cycle: null });
  await knex('plans').where('id', plan.id).update({ kind: 'legacy', is_public: false, sort_order: 0, updated_at: knex.fn.now() });
}
