import type { Knex } from 'knex';

/**
 * Sender health and abuse checks:
 * - organizations.email_hold: set when an account's email sending is paused (by the health check or a
 *   super admin): { reason, at, by: 'auto' | <user id> }. Null = may send.
 * - organizations.email_hold_cleared_at: when a pause was last lifted; the health check only counts
 *   emails sent after it, so an account isn't paused again for the same old bounces.
 * - organizations.email_trusted_at: when the account left "new account" review (big sends and list
 *   checks). Every account that exists today is trusted, so nobody already sending is affected.
 * - sender_alerts: what super admins are told about (high bounces, complaints, blocks, new accounts).
 * - campaigns.stat_complaints: spam complaints (they used to be added to stat_bounced).
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('organizations', (t) => {
    t.jsonb('email_hold');
    t.timestamp('email_hold_cleared_at', { useTz: true });
    t.timestamp('email_trusted_at', { useTz: true });
  });
  await knex('organizations').update({ email_trusted_at: knex.fn.now() });

  await knex.schema.alterTable('campaigns', (t) => {
    t.integer('stat_complaints').notNullable().defaultTo(0);
  });

  await knex.schema.createTable('sender_alerts', (t) => {
    t.uuid('id').primary();
    t.uuid('org_id').notNullable().references('id').inTable('organizations').onDelete('CASCADE');
    // bounce_rate | complaint_rate | block_rate | new_account_review | list_quality
    t.string('kind', 40).notNullable();
    t.string('level', 20).notNullable(); // warning | critical
    t.text('message').notNullable();
    t.jsonb('metrics');
    t.string('status', 20).notNullable().defaultTo('open'); // open | resolved | dismissed
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('closed_at', { useTz: true });
    t.uuid('closed_by');
    t.index(['status', 'created_at']);
    t.index(['org_id', 'kind', 'status']);
  });

  // Complaint counts per org are read every 15 minutes.
  await knex.raw(`CREATE INDEX IF NOT EXISTS mailing_traces_failure_type_idx ON mailing_traces (failure_type) WHERE failure_type IS NOT NULL`);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('DROP INDEX IF EXISTS mailing_traces_failure_type_idx');
  await knex.schema.dropTableIfExists('sender_alerts');
  await knex.schema.alterTable('campaigns', (t) => {
    t.dropColumn('stat_complaints');
  });
  await knex.schema.alterTable('organizations', (t) => {
    t.dropColumn('email_hold');
    t.dropColumn('email_hold_cleared_at');
    t.dropColumn('email_trusted_at');
  });
}
