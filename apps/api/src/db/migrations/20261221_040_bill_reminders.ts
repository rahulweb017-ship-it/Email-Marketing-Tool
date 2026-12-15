import type { Knex } from 'knex';

/**
 * Payment reminders (founder, 2026-12-15, first for pharma companies chasing stockists and chemists):
 * the org uploads unpaid bills, and WhatsApp reminders go out before and after the due date with a
 * payment link (Razorpay or UPI), plus an optional AI call when a bill is long overdue.
 * Settings live in organizations.settings.bill_reminders.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('bills', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('org_id').notNullable().references('id').inTable('organizations').onDelete('CASCADE');
    t.uuid('contact_id').nullable().references('id').inTable('contacts').onDelete('SET NULL');
    t.string('customer_name', 255).notNullable();
    t.string('phone_e164', 20).notNullable();
    t.string('invoice_no', 100).nullable();
    t.decimal('amount', 14, 2).notNullable();
    t.date('due_date').notNullable();
    t.string('status', 20).notNullable().defaultTo('open'); // open, paid, cancelled
    t.boolean('paused').notNullable().defaultTo(false);
    t.uuid('payment_link_id').nullable().references('id').inTable('whatsapp_payment_links').onDelete('SET NULL');
    t.text('payment_url').nullable();
    t.integer('reminders_sent').notNullable().defaultTo(0);
    t.timestamp('last_reminded_at').nullable();
    t.timestamp('next_reminder_at').nullable();
    t.timestamp('called_at').nullable();
    t.text('last_error').nullable();
    t.string('notes', 500).nullable();
    t.timestamp('paid_at').nullable();
    t.string('paid_via', 20).nullable(); // link, manual
    t.uuid('created_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    t.timestamps(true, true);
    t.index(['org_id', 'status', 'due_date']);
    t.index(['status', 'next_reminder_at']);
    t.index(['payment_link_id']);
  });
  // Re-uploading the same sheet updates bills instead of duplicating them
  await knex.raw('CREATE UNIQUE INDEX bills_org_invoice_unique ON bills (org_id, invoice_no) WHERE invoice_no IS NOT NULL');
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('bills');
}
