import type { Knex } from 'knex';

// Reply buttons on outbound WhatsApp messages, and what the customer did with them:
// replied_at = first customer message after this one, button_reply = the option they picked.
// Automation conditions branch on these.
export async function up(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasColumn('whatsapp_messages', 'buttons'))) {
    await knex.schema.alterTable('whatsapp_messages', (t) => {
      t.jsonb('buttons').nullable();
      t.timestamp('replied_at', { useTz: true }).nullable();
      t.string('button_reply', 100).nullable();
    });
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('whatsapp_messages', (t) => {
    t.dropColumn('buttons');
    t.dropColumn('replied_at');
    t.dropColumn('button_reply');
  });
}
