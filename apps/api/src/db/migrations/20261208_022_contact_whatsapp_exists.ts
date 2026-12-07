import type { Knex } from 'knex';

// Whether a contact's mobile number has a WhatsApp account, learned from a QR-number lookup,
// a failed send ("not on WhatsApp"), a successful send or an inbound message.
// NULL = not checked yet. Campaigns skip contacts marked false.
export async function up(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasColumn('contacts', 'whatsapp_exists'))) {
    await knex.schema.alterTable('contacts', (t) => {
      t.boolean('whatsapp_exists').nullable();
      t.timestamp('whatsapp_checked_at', { useTz: true }).nullable();
    });
  }
  // Backfill from what earlier sends already told us
  await knex.raw(`
    UPDATE contacts ct SET whatsapp_exists = false, whatsapp_checked_at = m.at
    FROM (SELECT org_id, phone_e164, max(failed_at) AS at FROM whatsapp_messages
          WHERE status = 'failed' AND error = 'This number is not on WhatsApp' GROUP BY 1, 2) m
    WHERE ct.org_id = m.org_id AND ct.phone_e164 = m.phone_e164 AND ct.whatsapp_exists IS NULL
  `);
  await knex.raw(`
    UPDATE contacts ct SET whatsapp_exists = true, whatsapp_checked_at = m.at
    FROM (SELECT org_id, phone_e164, max(created_at) AS at FROM whatsapp_messages
          WHERE direction = 'in' OR status IN ('delivered', 'read') GROUP BY 1, 2) m
    WHERE ct.org_id = m.org_id AND ct.phone_e164 = m.phone_e164
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('contacts', (t) => {
    t.dropColumn('whatsapp_exists');
    t.dropColumn('whatsapp_checked_at');
  });
}
