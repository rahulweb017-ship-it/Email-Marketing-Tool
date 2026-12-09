import type { Knex } from 'knex';

// Leads become a sales pipeline: New → Contacted → Interested → Negotiation → Won / Lost,
// with a ₹ value, hand-set temperature, tags, follow-up reminders and the campaign that produced the lead.
export async function up(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasColumn('leads', 'stage_changed_at'))) {
    await knex.schema.alterTable('leads', (t) => {
      t.decimal('value', 14, 2).nullable();
      t.string('currency', 3).notNullable().defaultTo('INR');
      t.string('lost_reason', 255).nullable();
      t.timestamp('won_at').nullable();
      t.timestamp('stage_changed_at').nullable();
      t.string('temperature_set_by', 10).nullable(); // ai, user (a person's choice is never overwritten by the AI)
      t.specificType('tags', 'text[]').notNullable().defaultTo('{}');
      t.timestamp('follow_up_at').nullable();
      t.string('follow_up_note', 500).nullable();
      t.timestamp('follow_up_notified_at').nullable();
      t.string('campaign_type', 20).nullable(); // email, whatsapp
      t.uuid('campaign_id').nullable(); // campaigns.id or whatsapp_campaigns.id, by campaign_type
      t.index(['org_id', 'follow_up_at']);
      t.index(['org_id', 'assigned_to']);
      t.index(['campaign_type', 'campaign_id']);
    });
    await knex.raw('CREATE INDEX IF NOT EXISTS idx_leads_tags ON leads USING GIN (tags)');
  }

  // Old statuses → pipeline stages
  await knex('leads').where('status', 'qualified').update({ status: 'interested' });
  await knex('leads').where('status', 'unqualified').update({ status: 'lost', lost_reason: 'Not a fit' });
  await knex('leads').where('status', 'converted').update({ status: 'won', won_at: knex.ref('updated_at') });
  await knex('leads').whereNotNull('temperature').whereNull('temperature_set_by').update({ temperature_set_by: 'ai' });
}

export async function down(knex: Knex): Promise<void> {
  await knex('leads').where('status', 'interested').update({ status: 'qualified' });
  await knex('leads').where('status', 'negotiation').update({ status: 'qualified' });
  await knex('leads').where('status', 'lost').update({ status: 'unqualified' });
  await knex('leads').where('status', 'won').update({ status: 'converted' });
  await knex.raw('DROP INDEX IF EXISTS idx_leads_tags');
  await knex.schema.alterTable('leads', (t) => {
    t.dropIndex(['org_id', 'follow_up_at']);
    t.dropIndex(['org_id', 'assigned_to']);
    t.dropIndex(['campaign_type', 'campaign_id']);
    t.dropColumns('value', 'currency', 'lost_reason', 'won_at', 'stage_changed_at', 'temperature_set_by', 'tags',
      'follow_up_at', 'follow_up_note', 'follow_up_notified_at', 'campaign_type', 'campaign_id');
  });
}
