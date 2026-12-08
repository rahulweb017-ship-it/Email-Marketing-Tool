import type { Knex } from 'knex';

// Click-to-WhatsApp links (short link, QR code and website chat widget). A chat that arrives through
// a link carries its code in the pre-filled message, which is how it gets attributed.
export async function up(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasTable('whatsapp_links'))) {
    await knex.schema.createTable('whatsapp_links', (t) => {
      t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
      t.uuid('org_id').notNullable().references('id').inTable('organizations').onDelete('CASCADE');
      t.uuid('account_id').notNullable().references('id').inTable('whatsapp_accounts').onDelete('CASCADE');
      t.string('name', 120).notNullable();
      t.string('code', 12).notNullable().unique();
      t.text('message').notNullable();
      t.uuid('list_id').nullable().references('id').inTable('mailing_lists').onDelete('SET NULL');
      t.uuid('tag_id').nullable().references('id').inTable('tags').onDelete('SET NULL');
      t.boolean('record_consent').notNullable().defaultTo(true);
      t.text('welcome_message').nullable();
      t.jsonb('widget').notNullable().defaultTo('{}');
      t.boolean('is_active').notNullable().defaultTo(true);
      t.integer('stat_clicks').notNullable().defaultTo(0);
      t.integer('stat_chats').notNullable().defaultTo(0);
      t.integer('stat_new_contacts').notNullable().defaultTo(0);
      t.timestamps(true, true);
      t.index(['org_id']);
    });
  }
  if (!(await knex.schema.hasColumn('whatsapp_conversations', 'source_link_id'))) {
    await knex.schema.alterTable('whatsapp_conversations', (t) => {
      t.uuid('source_link_id').nullable().references('id').inTable('whatsapp_links').onDelete('SET NULL');
    });
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('whatsapp_conversations', (t) => t.dropColumn('source_link_id'));
  await knex.schema.dropTableIfExists('whatsapp_links');
}
