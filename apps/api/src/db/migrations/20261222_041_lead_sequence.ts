import type { Knex } from 'knex';

/**
 * Follow-up sequence for new portal / webhook leads (founder, 2026-12-15): WhatsApp messages on chosen
 * days (pharma preset 1, 3, 7, 15) that stop when the lead replies, is closed, or a person moves it on.
 * Steps live in organizations.settings.lead_intake.sequence.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('leads', (t) => {
    t.smallint('sequence_step').notNullable().defaultTo(0); // steps already sent
    t.timestamp('sequence_next_at').nullable();
    t.string('sequence_ended', 100).nullable(); // why it stopped: replied, finished, closed, ...
    t.index(['sequence_next_at']);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('leads', (t) => {
    t.dropIndex(['sequence_next_at']);
    t.dropColumn('sequence_step');
    t.dropColumn('sequence_next_at');
    t.dropColumn('sequence_ended');
  });
}
