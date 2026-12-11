import type { Knex } from 'knex';

/**
 * Deliverability basics:
 * - contacts.last_open_at / last_click_at were never filled in (only the per-email traces were);
 *   fill them from past emails. A click also counts as an open.
 * - campaigns.skip_inactive_days: leave out people who were emailed before but haven't opened in N days.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('campaigns', (t) => {
    t.integer('skip_inactive_days');
  });

  await knex.raw(`
    UPDATE contacts c
    SET last_open_at = GREATEST(c.last_open_at, x.opened),
        last_click_at = GREATEST(c.last_click_at, x.clicked)
    FROM (
      SELECT contact_id,
             MAX(GREATEST(COALESCE(last_open_at, first_open_at), COALESCE(last_click_at, first_click_at))) AS opened,
             MAX(COALESCE(last_click_at, first_click_at)) AS clicked
      FROM mailing_traces
      WHERE first_open_at IS NOT NULL OR first_click_at IS NOT NULL
      GROUP BY contact_id
    ) x
    WHERE x.contact_id = c.id
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('campaigns', (t) => {
    t.dropColumn('skip_inactive_days');
  });
}
