import type { Knex } from 'knex';

/**
 * Lead intake (founder, 2026-12-15, for pharma PCD / third-party companies buying IndiaMART leads):
 * - lead_sources: portals an org connects (IndiaMART first), pulled every 5 minutes or pushed to us.
 * - leads.fields: answers to the org's qualifying questions (district, investment, licence...), filled
 *   by the AI from the enquiry, WhatsApp chat or AI call.
 * - leads.first_reply_at: when the instant first reply went out (for the speed report).
 * Instant-reply settings live in organizations.settings.lead_intake.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('leads', (t) => {
    t.jsonb('fields').notNullable().defaultTo('{}');
    t.timestamp('first_reply_at').nullable();
  });

  await knex.schema.createTable('lead_sources', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('org_id').notNullable().references('id').inTable('organizations').onDelete('CASCADE');
    t.string('kind', 30).notNullable(); // indiamart
    t.string('name', 120).notNullable();
    t.text('key_encrypted').nullable(); // the portal's API key (encrypted)
    t.string('push_token', 64).notNullable().unique(); // for the portal's push webhook
    t.string('status', 20).notNullable().defaultTo('active'); // active, error, paused
    t.text('last_error').nullable();
    t.timestamp('synced_until').nullable(); // pulled up to here (exclusive)
    t.timestamp('last_synced_at').nullable();
    t.timestamp('last_lead_at').nullable();
    t.integer('leads_imported').notNullable().defaultTo(0);
    t.timestamps(true, true);
    t.unique(['org_id', 'kind']);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('lead_sources');
  await knex.schema.alterTable('leads', (t) => {
    t.dropColumn('fields');
    t.dropColumn('first_reply_at');
  });
}
