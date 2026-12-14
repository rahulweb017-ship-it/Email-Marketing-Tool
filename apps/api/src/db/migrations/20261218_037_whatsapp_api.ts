import type { Knex } from 'knex';

/** WhatsApp sending API (POST /api/v1/whatsapp-api/messages): plan feature `whatsapp_api`, on Pro and Enterprise. */
const PLANS = ['pro', 'enterprise'];
const parse = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : (v || {}));
const parseList = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === 'string' ? JSON.parse(v) : []);

export async function up(knex: Knex): Promise<void> {
  for (const name of PLANS) {
    const plan = await knex('plans').where('name', name).first('id', 'features', 'highlights');
    if (!plan) continue;
    const highlights = parseList(plan.highlights).map((h) => (h === 'API and webhooks' ? 'API, webhooks and WhatsApp sending API' : h));
    await knex('plans').where('id', plan.id).update({
      features: JSON.stringify({ ...parse(plan.features), whatsapp_api: true }),
      highlights: JSON.stringify(highlights),
      updated_at: knex.fn.now(),
    });
  }
}

export async function down(knex: Knex): Promise<void> {
  for (const name of PLANS) {
    const plan = await knex('plans').where('name', name).first('id', 'features', 'highlights');
    if (!plan) continue;
    const features = parse(plan.features);
    delete features.whatsapp_api;
    const highlights = parseList(plan.highlights).map((h) => (h === 'API, webhooks and WhatsApp sending API' ? 'API and webhooks' : h));
    await knex('plans').where('id', plan.id).update({ features: JSON.stringify(features), highlights: JSON.stringify(highlights), updated_at: knex.fn.now() });
  }
}
