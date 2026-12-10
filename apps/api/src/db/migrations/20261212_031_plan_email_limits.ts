import type { Knex } from 'knex';

// Email limits per month: Pro 1,00,000 and Enterprise 2,00,000 (were 2,50,000 and 10,00,000).
// The bullet points shown on the pricing page are updated to match.
// Orgs with their own limits_override keep it (it always wins over the plan).

const CHANGES = [
  { name: 'pro', emails: 100000, from: '2,50,000 emails a month', to: '1,00,000 emails a month', old: 250000 },
  { name: 'enterprise', emails: 200000, from: '10,00,000 emails a month', to: '2,00,000 emails a month', old: 1000000 },
];

function parse(v: unknown): string[] {
  if (Array.isArray(v)) return v as string[];
  if (typeof v === 'string') { try { return JSON.parse(v); } catch { return []; } }
  return [];
}

async function apply(knex: Knex, dir: 'up' | 'down') {
  for (const c of CHANGES) {
    const plan = await knex('plans').where('name', c.name).first('id', 'highlights');
    if (!plan) continue;
    const [find, replace] = dir === 'up' ? [c.from, c.to] : [c.to, c.from];
    const highlights = parse(plan.highlights).map((h) => (h === find ? replace : h));
    await knex('plans').where('id', plan.id).update({
      max_emails_per_month: dir === 'up' ? c.emails : c.old,
      highlights: JSON.stringify(highlights),
      updated_at: knex.fn.now(),
    });
  }
}

export async function up(knex: Knex): Promise<void> {
  await apply(knex, 'up');
}

export async function down(knex: Knex): Promise<void> {
  await apply(knex, 'down');
}
