import type { Knex } from 'knex';

// Team inbox: assign chats to teammates, private notes (and assignment events) in the thread, saved replies.
export async function up(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasColumn('whatsapp_conversations', 'assigned_user_id'))) {
    await knex.schema.alterTable('whatsapp_conversations', (t) => {
      t.uuid('assigned_user_id').nullable().references('id').inTable('users').onDelete('SET NULL');
      t.timestamp('assigned_at').nullable();
      t.index(['org_id', 'assigned_user_id']);
    });
  }

  await knex.schema.createTable('whatsapp_conversation_notes', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('org_id').notNullable().references('id').inTable('organizations').onDelete('CASCADE');
    t.uuid('conversation_id').notNullable().references('id').inTable('whatsapp_conversations').onDelete('CASCADE');
    t.uuid('user_id').nullable().references('id').inTable('users').onDelete('SET NULL');
    t.string('kind', 20).notNullable().defaultTo('note'); // note (written by a person), event (assignment, payment…)
    t.text('body').notNullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.index(['conversation_id', 'created_at']);
  });

  await knex.schema.createTable('whatsapp_saved_replies', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('org_id').notNullable().references('id').inTable('organizations').onDelete('CASCADE');
    t.string('shortcut', 40).notNullable();
    t.text('body').notNullable();
    t.uuid('created_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    t.integer('use_count').notNullable().defaultTo(0);
    t.timestamps(true, true);
    t.unique(['org_id', 'shortcut']);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('whatsapp_saved_replies');
  await knex.schema.dropTableIfExists('whatsapp_conversation_notes');
  await knex.schema.alterTable('whatsapp_conversations', (t) => {
    t.dropIndex(['org_id', 'assigned_user_id']);
    t.dropColumns('assigned_user_id', 'assigned_at');
  });
}
