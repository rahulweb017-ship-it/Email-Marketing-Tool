import type { Knex } from 'knex';

// "Rabbit Growth Mail": customers send through our own mail server once they prove they own
// their domain. Each domain gets its own DKIM key (the app signs with it) and the result of
// the last DNS check, so sending can be refused for a domain that isn't (or is no longer) set up.
export async function up(knex: Knex): Promise<void> {
  if (await knex.schema.hasTable('sending_domains')) return;
  await knex.schema.createTable('sending_domains', (t) => {
    t.uuid('id').primary();
    t.uuid('org_id').notNullable().references('id').inTable('organizations').onDelete('CASCADE');
    t.string('domain', 253).notNullable();
    t.string('dkim_selector', 63).notNullable();
    t.text('dkim_public_key').notNullable();            // base64, as it goes in p=
    t.text('dkim_private_key_encrypted').notNullable(); // PEM, encrypted like sending configs
    t.string('status', 20).notNullable().defaultTo('pending'); // pending, verified, failed
    t.jsonb('checks').notNullable().defaultTo('{}');
    t.timestamp('last_checked_at').nullable();
    t.timestamp('verified_at').nullable();
    t.timestamps(true, true);
    t.unique(['org_id', 'domain']);
    t.index(['domain', 'status']);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('sending_domains');
}
