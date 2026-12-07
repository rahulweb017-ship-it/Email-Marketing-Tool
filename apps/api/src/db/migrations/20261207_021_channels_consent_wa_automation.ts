import type { Knex } from 'knex';

// Channel-tagged contact lists, WhatsApp automation steps, and the
// automation_activities.parent_handle column the code already relies on.
export async function up(knex: Knex): Promise<void> {
  // ── Lists: which channels a list is meant for (email / whatsapp / voice) ──
  if (!(await knex.schema.hasColumn('mailing_lists', 'channels'))) {
    await knex.schema.alterTable('mailing_lists', (t) => {
      t.jsonb('channels').notNullable().defaultTo(JSON.stringify(['email']));
    });
    // Keep existing WhatsApp / voice campaigns working: lists they already use get that channel too
    await knex.raw(`
      UPDATE mailing_lists ml SET channels = channels || '["whatsapp"]'::jsonb
      WHERE EXISTS (SELECT 1 FROM whatsapp_campaign_lists cl WHERE cl.list_id = ml.id)
        AND NOT channels @> '["whatsapp"]'::jsonb
    `);
    await knex.raw(`
      UPDATE mailing_lists ml SET channels = channels || '["voice"]'::jsonb
      WHERE EXISTS (SELECT 1 FROM voice_campaign_lists cl WHERE cl.list_id = ml.id)
        AND NOT channels @> '["voice"]'::jsonb
    `);
    await knex.raw('CREATE INDEX IF NOT EXISTS mailing_lists_channels_gin ON mailing_lists USING gin (channels)');
  }

  // ── WhatsApp messages sent by an automation step link back to their trace ──
  if (!(await knex.schema.hasColumn('whatsapp_messages', 'automation_trace_id'))) {
    await knex.schema.alterTable('whatsapp_messages', (t) => {
      t.uuid('automation_trace_id').nullable().references('id').inTable('automation_traces').onDelete('SET NULL');
      t.index('automation_trace_id');
    });
  }

  // ── Condition yes/no branch handle (used by the builder; never had a migration) ──
  if (!(await knex.schema.hasColumn('automation_activities', 'parent_handle'))) {
    await knex.schema.alterTable('automation_activities', (t) => {
      t.string('parent_handle', 10).nullable();
    });
  }
}

export async function down(knex: Knex): Promise<void> {
  if (await knex.schema.hasColumn('whatsapp_messages', 'automation_trace_id')) {
    await knex.schema.alterTable('whatsapp_messages', (t) => {
      t.dropColumn('automation_trace_id');
    });
  }
  if (await knex.schema.hasColumn('mailing_lists', 'channels')) {
    await knex.raw('DROP INDEX IF EXISTS mailing_lists_channels_gin');
    await knex.schema.alterTable('mailing_lists', (t) => {
      t.dropColumn('channels');
    });
  }
  // parent_handle is left in place: code depends on it and it may predate this migration
}
