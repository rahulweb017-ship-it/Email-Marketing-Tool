import type { Knex } from 'knex';

// Keyword replies and chatbots. A bot is triggered by keywords and runs a small flow (stored whole as
// JSON, the shape the builder canvas edits). A conversation remembers where its bot is waiting.
export async function up(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasTable('whatsapp_bots'))) {
    await knex.schema.createTable('whatsapp_bots', (t) => {
      t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
      t.uuid('org_id').notNullable().references('id').inTable('organizations').onDelete('CASCADE');
      // null = every WhatsApp number of the org
      t.uuid('account_id').nullable().references('id').inTable('whatsapp_accounts').onDelete('CASCADE');
      t.string('name', 120).notNullable();
      t.string('kind', 10).notNullable().defaultTo('flow'); // reply (one message) | flow
      t.jsonb('keywords').notNullable().defaultTo('[]');
      t.string('match_type', 10).notNullable().defaultTo('exact'); // exact | contains
      t.jsonb('flow').notNullable();
      t.boolean('is_active').notNullable().defaultTo(true);
      t.integer('stat_triggered').notNullable().defaultTo(0);
      t.timestamps(true, true);
      t.index(['org_id']);
    });
  }
  if (!(await knex.schema.hasColumn('whatsapp_conversations', 'bot_id'))) {
    await knex.schema.alterTable('whatsapp_conversations', (t) => {
      t.uuid('bot_id').nullable().references('id').inTable('whatsapp_bots').onDelete('SET NULL');
      t.string('bot_node_id', 64).nullable();
      t.smallint('bot_misses').notNullable().defaultTo(0);
      t.timestamp('bot_updated_at', { useTz: true }).nullable();
    });
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('whatsapp_conversations', (t) => {
    t.dropColumn('bot_id');
    t.dropColumn('bot_node_id');
    t.dropColumn('bot_misses');
    t.dropColumn('bot_updated_at');
  });
  await knex.schema.dropTableIfExists('whatsapp_bots');
}
