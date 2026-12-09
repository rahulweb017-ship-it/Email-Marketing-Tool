import type { Knex } from 'knex';

// Payment links sent over WhatsApp: Razorpay Payment Links (paid status by webhook) or a plain UPI pay page (marked paid by hand).
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('whatsapp_payment_settings', (t) => {
    t.uuid('org_id').primary().references('id').inTable('organizations').onDelete('CASCADE');
    t.string('razorpay_key_id', 100).nullable();
    t.text('razorpay_key_secret_encrypted').nullable();
    t.text('razorpay_webhook_secret_encrypted').nullable();
    t.string('upi_id', 100).nullable();
    t.string('upi_payee_name', 100).nullable();
    t.string('webhook_token', 40).notNullable().unique();
    t.text('request_message').nullable();
    t.text('paid_reply').nullable();
    t.timestamp('last_webhook_at').nullable();
    t.text('last_error').nullable();
    t.timestamps(true, true);
  });

  await knex.schema.createTable('whatsapp_payment_links', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('org_id').notNullable().references('id').inTable('organizations').onDelete('CASCADE');
    t.string('provider', 20).notNullable(); // razorpay, upi
    t.string('code', 12).notNullable().unique(); // our reference; also the /pay/:code page for UPI
    t.string('provider_link_id', 100).nullable().unique();
    t.text('url').notNullable();
    t.decimal('amount', 14, 2).notNullable();
    t.decimal('amount_paid', 14, 2).notNullable().defaultTo(0);
    t.string('currency', 3).notNullable().defaultTo('INR');
    t.string('description', 255).notNullable();
    t.uuid('account_id').nullable().references('id').inTable('whatsapp_accounts').onDelete('SET NULL');
    t.uuid('conversation_id').nullable().references('id').inTable('whatsapp_conversations').onDelete('SET NULL');
    t.uuid('contact_id').nullable().references('id').inTable('contacts').onDelete('SET NULL');
    t.uuid('message_id').nullable().references('id').inTable('whatsapp_messages').onDelete('SET NULL');
    t.string('phone_e164', 20).nullable();
    t.string('customer_name', 255).nullable();
    t.string('status', 20).notNullable().defaultTo('created'); // created, partially_paid, paid, expired, cancelled
    t.string('provider_payment_id', 100).nullable();
    t.string('paid_via', 20).nullable(); // webhook, manual, refresh
    t.timestamp('paid_at').nullable();
    t.timestamp('expires_at').nullable();
    t.uuid('created_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    t.uuid('marked_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    t.timestamps(true, true);
    t.index(['org_id', 'created_at']);
    t.index(['conversation_id']);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('whatsapp_payment_links');
  await knex.schema.dropTableIfExists('whatsapp_payment_settings');
}
