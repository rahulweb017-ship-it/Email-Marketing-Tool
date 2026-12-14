import type { Knex } from 'knex';

/**
 * Plan refresh (founder, 2026-12-15):
 * - Contacts follow emails: Pro 50,000 → 25,000 and Enterprise 2,00,000 → 75,000 (about 3–5 emails a
 *   month per contact). Orgs on Pro / Enterprise today keep their old contact limit via limits_override.
 * - Starter gets 30 AI calling minutes a month to try it (browser test calls; phone numbers from Pro).
 * - Starter: API keys yes, webhooks no (unchanged). Bullet points say Meta's WhatsApp fees are extra.
 * - Top-up packs (AI credits, call minutes) are bought like plans: plan_requests.kind = 'topup'.
 *   An approved pack adds to the calendar month it was approved in (plan_requests.topup_period).
 */

const HIGHLIGHTS: Record<string, { now: string[]; before: string[] }> = {
  starter: {
    now: ['10,000 contacts', '50,000 emails a month', '1 WhatsApp number, 10,000 messages a month (Meta fees extra)', '30 AI calling minutes to try', 'Social media posting', 'Leads and Copilot', '3 team members', '1,000 AI credits a month', 'API access'],
    before: ['10,000 contacts', '50,000 emails a month', '1 WhatsApp number, 10,000 messages a month', 'Social media posting', 'Leads and Copilot', '3 team members', '1,000 AI credits a month'],
  },
  pro: {
    now: ['25,000 contacts', '1,00,000 emails a month', '3 WhatsApp numbers, 50,000 messages a month (Meta fees extra)', '300 AI calling minutes a month', '10 team members', '5,000 AI credits a month', 'API and webhooks'],
    before: ['50,000 contacts', '1,00,000 emails a month', '3 WhatsApp numbers, 50,000 messages a month', '300 AI call minutes a month', '10 team members', '5,000 AI credits a month', 'API and webhooks'],
  },
  enterprise: {
    now: ['75,000 contacts', '2,00,000 emails a month', '10 WhatsApp numbers, 2,00,000 messages a month (Meta fees extra)', '1,000 AI calling minutes a month', '30 team members', '20,000 AI credits a month', 'API and webhooks', 'Priority support'],
    before: ['2,00,000 contacts', '2,00,000 emails a month', '10 WhatsApp numbers, 2,00,000 messages a month', '1,000 AI call minutes a month', '30 team members', '20,000 AI credits a month', 'Priority support'],
  },
};

const CONTACTS = { pro: { now: 25000, before: 50000 }, enterprise: { now: 75000, before: 200000 } };

const parse = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : (v || {}));

export async function up(knex: Knex): Promise<void> {
  // Customers already on Pro / Enterprise keep the contacts they signed up for.
  for (const [name, c] of Object.entries(CONTACTS)) {
    const plan = await knex('plans').where('name', name).first('id');
    if (!plan) continue;
    const orgs = await knex('organizations').where('plan_id', plan.id).select('id', 'limits_override');
    for (const org of orgs) {
      const override = parse(org.limits_override);
      if (override.max_contacts !== undefined) continue;
      override.max_contacts = c.before;
      await knex('organizations').where('id', org.id).update({ limits_override: JSON.stringify(override) });
    }
    await knex('plans').where('id', plan.id).update({ max_contacts: c.now });
  }

  const starter = await knex('plans').where('name', 'starter').first('id', 'features');
  if (starter) {
    await knex('plans').where('id', starter.id).update({
      max_call_minutes_per_month: 30, max_concurrent_calls: 1,
      features: JSON.stringify({ ...parse(starter.features), voice: true, voice_ai: true, api_keys: true, webhooks: false }),
    });
  }
  for (const [name, h] of Object.entries(HIGHLIGHTS)) {
    await knex('plans').where('name', name).update({ highlights: JSON.stringify(h.now), updated_at: knex.fn.now() });
  }

  await knex.schema.alterTable('plan_requests', (t) => {
    t.string('kind', 10).notNullable().defaultTo('plan'); // plan | topup
    t.string('topup_key', 40).nullable();
    t.integer('topup_ai_credits').notNullable().defaultTo(0);
    t.integer('topup_call_minutes').notNullable().defaultTo(0);
    t.string('topup_period', 7).nullable(); // YYYY-MM it counts towards, set on approval
    t.index(['org_id', 'kind', 'topup_period']);
  });
  // One unpaid plan request and one unpaid top-up per org (they're paid separately).
  await knex.raw('DROP INDEX IF EXISTS plan_requests_one_pending');
  await knex.raw(`CREATE UNIQUE INDEX plan_requests_one_pending ON plan_requests (org_id, kind) WHERE status = 'pending'`);
  await knex.raw('ALTER TABLE plan_requests ALTER COLUMN cycle DROP NOT NULL');
}

export async function down(knex: Knex): Promise<void> {
  await knex('plan_requests').where('kind', 'topup').delete();
  await knex.raw('DROP INDEX IF EXISTS plan_requests_one_pending');
  await knex.raw(`CREATE UNIQUE INDEX plan_requests_one_pending ON plan_requests (org_id) WHERE status = 'pending'`);
  await knex.raw(`UPDATE plan_requests SET cycle = 'monthly' WHERE cycle IS NULL`);
  await knex.raw('ALTER TABLE plan_requests ALTER COLUMN cycle SET NOT NULL');
  await knex.schema.alterTable('plan_requests', (t) => {
    t.dropIndex(['org_id', 'kind', 'topup_period']);
    t.dropColumns('kind', 'topup_key', 'topup_ai_credits', 'topup_call_minutes', 'topup_period');
  });

  for (const [name, h] of Object.entries(HIGHLIGHTS)) {
    await knex('plans').where('name', name).update({ highlights: JSON.stringify(h.before), updated_at: knex.fn.now() });
  }
  const starter = await knex('plans').where('name', 'starter').first('id', 'features');
  if (starter) {
    await knex('plans').where('id', starter.id).update({
      max_call_minutes_per_month: 0, max_concurrent_calls: 0,
      features: JSON.stringify({ ...parse(starter.features), voice: false, voice_ai: false }),
    });
  }
  for (const [name, c] of Object.entries(CONTACTS)) {
    const plan = await knex('plans').where('name', name).first('id');
    if (!plan) continue;
    await knex('plans').where('id', plan.id).update({ max_contacts: c.before });
    const orgs = await knex('organizations').where('plan_id', plan.id).select('id', 'limits_override');
    for (const org of orgs) {
      const override = parse(org.limits_override);
      if (override.max_contacts !== c.before) continue;
      delete override.max_contacts;
      await knex('organizations').where('id', org.id).update({ limits_override: JSON.stringify(override) });
    }
  }
}
