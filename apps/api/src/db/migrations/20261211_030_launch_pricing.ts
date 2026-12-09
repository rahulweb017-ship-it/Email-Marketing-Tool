import type { Knex } from 'knex';

// Launch pricing (INR): Starter / Pro / Enterprise bundles, single-module plans for "Build your own",
// a 14-day free trial of whatever the customer picks, monthly / yearly periods, pause when a period ends
// unpaid, and plan requests (customers ask for a plan, pay by UPI / bank, a super-admin approves).
// Prices and limits stay editable in super-admin.

const ALL = { email: true, automations: true, social: true, whatsapp: true, whatsapp_ai: true, voice: true, voice_ai: true, api_keys: true, webhooks: true, ab_testing: true };
const NONE = { email: false, automations: false, social: false, whatsapp: false, whatsapp_ai: false, voice: false, voice_ai: false, api_keys: false, webhooks: false, ab_testing: false };

const LIMIT_KEYS = [
  'max_contacts', 'max_emails_per_month', 'max_campaigns', 'max_automations', 'max_sending_configs', 'max_users', 'max_lists',
  'max_whatsapp_messages_per_month', 'max_whatsapp_accounts', 'max_ai_credits_per_month',
  'max_call_minutes_per_month', 'max_concurrent_calls', 'max_voice_numbers',
] as const;

const zero = {
  max_contacts: 0, max_emails_per_month: 0, max_campaigns: null, max_automations: null, max_sending_configs: 0, max_users: 1, max_lists: 0,
  max_whatsapp_messages_per_month: 0, max_whatsapp_accounts: 0, max_ai_credits_per_month: 0,
  max_call_minutes_per_month: 0, max_concurrent_calls: 0, max_voice_numbers: 0,
};

type Seed = Record<string, unknown> & { name: string; features: Record<string, boolean>; highlights: string[] };

const PLANS: Seed[] = [
  {
    name: 'starter', display_name: 'Starter', kind: 'bundle', is_public: true, sort_order: 10, price_monthly: 1999, price_yearly: 19990,
    tagline: 'Email, WhatsApp and social media for a growing business',
    highlights: ['10,000 contacts', '50,000 emails a month', '1 WhatsApp number, 10,000 messages a month', 'Social media posting', 'Leads and Copilot', '3 team members', '1,000 AI credits a month'],
    ...zero, max_contacts: 10000, max_emails_per_month: 50000, max_sending_configs: 2, max_users: 3, max_lists: 50,
    max_whatsapp_messages_per_month: 10000, max_whatsapp_accounts: 1, max_ai_credits_per_month: 1000,
    features: { ...ALL, voice: false, voice_ai: false, webhooks: false },
  },
  {
    name: 'pro', display_name: 'Pro', kind: 'bundle', is_public: true, sort_order: 20, price_monthly: 4999, price_yearly: 49990,
    tagline: 'Everything, including AI calling',
    highlights: ['50,000 contacts', '2,50,000 emails a month', '3 WhatsApp numbers, 50,000 messages a month', '300 AI call minutes a month', '10 team members', '5,000 AI credits a month', 'API and webhooks'],
    ...zero, max_contacts: 50000, max_emails_per_month: 250000, max_sending_configs: 5, max_users: 10, max_lists: 200,
    max_whatsapp_messages_per_month: 50000, max_whatsapp_accounts: 3, max_ai_credits_per_month: 5000,
    max_call_minutes_per_month: 300, max_concurrent_calls: 2, max_voice_numbers: 1,
    features: { ...ALL },
  },
  {
    name: 'enterprise', display_name: 'Enterprise', kind: 'bundle', is_public: true, sort_order: 30, price_monthly: 9999, price_yearly: 99990,
    tagline: 'For big lists and bigger teams',
    highlights: ['2,00,000 contacts', '10,00,000 emails a month', '10 WhatsApp numbers, 2,00,000 messages a month', '1,000 AI call minutes a month', '30 team members', '20,000 AI credits a month', 'Priority support'],
    ...zero, max_contacts: 200000, max_emails_per_month: 1000000, max_sending_configs: 10, max_users: 30, max_lists: 1000,
    max_whatsapp_messages_per_month: 200000, max_whatsapp_accounts: 10, max_ai_credits_per_month: 20000,
    max_call_minutes_per_month: 1000, max_concurrent_calls: 5, max_voice_numbers: 3,
    features: { ...ALL },
  },
  {
    name: 'module-email', display_name: 'Email marketing', kind: 'module', module_key: 'email', is_public: true, sort_order: 40, price_monthly: 799, price_yearly: 7990,
    tagline: 'Campaigns, templates and automations',
    highlights: ['10,000 contacts', '50,000 emails a month', 'Automations', '300 AI credits a month'],
    ...zero, max_contacts: 10000, max_emails_per_month: 50000, max_sending_configs: 2, max_users: 2, max_lists: 50, max_ai_credits_per_month: 300,
    features: { ...NONE, email: true, automations: true, ab_testing: true, api_keys: true },
  },
  {
    name: 'module-whatsapp', display_name: 'WhatsApp', kind: 'module', module_key: 'whatsapp', is_public: true, sort_order: 41, price_monthly: 999, price_yearly: 9990,
    tagline: 'Campaigns, team inbox, chatbots and AI replies',
    highlights: ['1 WhatsApp number', '10,000 messages a month', 'Team inbox and chatbots', '500 AI credits a month'],
    ...zero, max_contacts: 10000, max_users: 2, max_lists: 50, max_whatsapp_messages_per_month: 10000, max_whatsapp_accounts: 1, max_ai_credits_per_month: 500,
    features: { ...NONE, whatsapp: true, whatsapp_ai: true, automations: true },
  },
  {
    name: 'module-social', display_name: 'Social media', kind: 'module', module_key: 'social', is_public: true, sort_order: 42, price_monthly: 499, price_yearly: 4990,
    tagline: 'Plan and publish posts everywhere',
    highlights: ['Facebook, Instagram, LinkedIn, X and YouTube', 'AI post writing', '300 AI credits a month'],
    ...zero, max_contacts: 500, max_users: 2, max_lists: 5, max_ai_credits_per_month: 300,
    features: { ...NONE, social: true },
  },
  {
    name: 'module-voice', display_name: 'AI calling', kind: 'module', module_key: 'voice', is_public: true, sort_order: 43, price_monthly: 2499, price_yearly: 24990,
    tagline: 'AI agents that call and answer in Indian languages',
    highlights: ['300 call minutes a month', '1 phone number, 2 calls at once', 'Call summaries and leads', '300 AI credits a month'],
    ...zero, max_contacts: 5000, max_users: 2, max_lists: 20, max_ai_credits_per_month: 300,
    max_call_minutes_per_month: 300, max_concurrent_calls: 2, max_voice_numbers: 1,
    features: { ...NONE, voice: true, voice_ai: true },
  },
];

const parse = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : (v || {}));

export async function up(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasColumn('plans', 'kind'))) {
    await knex.schema.alterTable('plans', (t) => {
      t.string('currency', 3).notNullable().defaultTo('INR');
      t.string('kind', 10).notNullable().defaultTo('bundle'); // bundle, module, legacy
      t.string('module_key', 20).nullable(); // module plans: email, whatsapp, social, voice
      t.boolean('is_public').notNullable().defaultTo(false); // on the pricing page and sign-up
      t.string('tagline', 255).nullable();
      t.jsonb('highlights').notNullable().defaultTo('[]');
    });
  }
  if (!(await knex.schema.hasColumn('organizations', 'plan_cycle'))) {
    await knex.schema.alterTable('organizations', (t) => {
      t.string('plan_cycle', 10).nullable(); // trial, monthly, yearly; null = hand-assigned plan that never ends
      t.timestamp('plan_started_at').nullable();
      t.timestamp('plan_expires_at').nullable();
      t.timestamp('trial_ends_at').nullable();
      t.specificType('addon_plan_ids', 'uuid[]').notNullable().defaultTo('{}'); // module plans ("Build your own")
      t.timestamp('plan_reminded_at').nullable();
      t.index(['plan_expires_at']);
    });
  }
  if (!(await knex.schema.hasTable('plan_requests'))) {
    await knex.schema.createTable('plan_requests', (t) => {
      t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
      t.uuid('org_id').notNullable().references('id').inTable('organizations').onDelete('CASCADE');
      t.uuid('user_id').nullable().references('id').inTable('users').onDelete('SET NULL');
      t.uuid('bundle_plan_id').nullable().references('id').inTable('plans').onDelete('SET NULL');
      t.specificType('module_plan_ids', 'uuid[]').notNullable().defaultTo('{}');
      t.string('cycle', 10).notNullable(); // monthly, yearly
      t.decimal('amount', 10, 2).notNullable();
      t.string('currency', 3).notNullable().defaultTo('INR');
      t.string('status', 12).notNullable().defaultTo('pending'); // pending, approved, rejected, cancelled
      t.text('customer_note').nullable();
      t.string('payment_ref', 120).nullable();
      t.timestamp('paid_marked_at').nullable();
      t.text('admin_note').nullable();
      t.uuid('handled_by').nullable().references('id').inTable('users').onDelete('SET NULL');
      t.timestamp('handled_at').nullable();
      t.timestamps(true, true);
      t.index(['status', 'created_at']);
      t.index(['org_id', 'created_at']);
    });
    await knex.raw(`CREATE UNIQUE INDEX IF NOT EXISTS plan_requests_one_pending ON plan_requests (org_id) WHERE status = 'pending'`);
  }

  // Orgs already on starter / pro / enterprise keep anything their old plan gave them that the new one doesn't
  for (const seed of PLANS.filter((p) => ['starter', 'pro', 'enterprise'].includes(p.name))) {
    const old = await knex('plans').where('name', seed.name).first();
    if (!old) continue;
    const oldFeatures = parse(old.features);
    const orgs = await knex('organizations').where('plan_id', old.id).select('id', 'limits_override');
    for (const org of orgs) {
      const override = parse(org.limits_override);
      for (const k of LIMIT_KEYS) {
        if (override[k] !== undefined) continue;
        const was = old[k] as number | null;
        const now = seed[k] as number | null;
        const higher = was === null ? now !== null : now !== null && was > now;
        if (higher) override[k] = was;
      }
      const features: Record<string, boolean> = { ...(override.features || {}) };
      for (const [f, on] of Object.entries(oldFeatures)) if (on === true && !seed.features[f]) features[f] = true;
      if (Object.keys(features).length) override.features = features;
      await knex('organizations').where('id', org.id).update({ limits_override: JSON.stringify(override) });
    }
  }

  for (const p of PLANS) {
    const row = {
      ...p, features: JSON.stringify(p.features), highlights: JSON.stringify(p.highlights),
      currency: 'INR', is_active: true, is_default: false, updated_at: new Date(),
    };
    const existing = await knex('plans').where('name', p.name).first();
    if (existing) await knex('plans').where('id', existing.id).update(row);
    else await knex('plans').insert(row);
  }
  // The old Free plan isn't sold any more; new sign-ups start a 14-day trial of the plan they pick (Pro by default)
  await knex('plans').where('name', 'free').update({ kind: 'legacy', is_public: false, is_default: false });
  await knex('plans').where('name', 'pro').update({ is_default: true });
}

export async function down(knex: Knex): Promise<void> {
  await knex('plans').whereIn('name', ['module-email', 'module-whatsapp', 'module-social', 'module-voice'])
    .whereNotExists(knex('organizations').whereRaw('organizations.plan_id = plans.id'))
    .delete();
  await knex('plans').update({ is_default: false });
  await knex('plans').where('name', 'free').update({ is_default: true });
  await knex.schema.dropTableIfExists('plan_requests');
  await knex.schema.alterTable('organizations', (t) => {
    t.dropIndex(['plan_expires_at']);
    t.dropColumns('plan_cycle', 'plan_started_at', 'plan_expires_at', 'trial_ends_at', 'addon_plan_ids', 'plan_reminded_at');
  });
  await knex.schema.alterTable('plans', (t) => {
    t.dropColumns('currency', 'kind', 'module_key', 'is_public', 'tagline', 'highlights');
  });
}
