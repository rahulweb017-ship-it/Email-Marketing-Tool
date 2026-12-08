import type { Knex } from 'knex';

// Shopify / WooCommerce stores connected by webhook: COD order confirmation on WhatsApp and
// abandoned-cart (Shopify checkouts, WooCommerce unpaid orders) reminders.
export async function up(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasTable('whatsapp_stores'))) {
    await knex.schema.createTable('whatsapp_stores', (t) => {
      t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
      t.uuid('org_id').notNullable().references('id').inTable('organizations').onDelete('CASCADE');
      t.uuid('account_id').nullable().references('id').inTable('whatsapp_accounts').onDelete('SET NULL');
      t.string('platform', 20).notNullable(); // shopify, woocommerce
      t.string('name', 120).notNullable();
      t.string('shop_url', 255).notNullable();
      /** Public key in the webhook URL (/webhooks/store/TOKEN) */
      t.string('token', 40).notNullable().unique();
      t.text('webhook_secret_encrypted').nullable();
      /** Shopify Admin API token or WooCommerce "ck:cs", to tag / note / cancel orders */
      t.text('api_credentials_encrypted').nullable();
      t.jsonb('settings').notNullable().defaultTo('{}');
      t.boolean('is_active').notNullable().defaultTo(true);
      t.timestamp('last_event_at', { useTz: true }).nullable();
      t.text('last_error').nullable();
      t.integer('stat_cod_sent').notNullable().defaultTo(0);
      t.integer('stat_cod_confirmed').notNullable().defaultTo(0);
      t.integer('stat_cod_cancelled').notNullable().defaultTo(0);
      t.integer('stat_cart_reminded').notNullable().defaultTo(0);
      t.integer('stat_cart_recovered').notNullable().defaultTo(0);
      t.decimal('stat_recovered_value', 14, 2).notNullable().defaultTo(0);
      t.timestamps(true, true);
      t.index(['org_id']);
    });
  }

  if (!(await knex.schema.hasTable('whatsapp_store_orders'))) {
    await knex.schema.createTable('whatsapp_store_orders', (t) => {
      t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
      t.uuid('org_id').notNullable().references('id').inTable('organizations').onDelete('CASCADE');
      t.uuid('store_id').notNullable().references('id').inTable('whatsapp_stores').onDelete('CASCADE');
      t.string('external_id', 64).notNullable();
      t.string('order_number', 64).nullable();
      t.boolean('is_test').notNullable().defaultTo(false);
      t.uuid('contact_id').nullable().references('id').inTable('contacts').onDelete('SET NULL');
      t.uuid('conversation_id').nullable().references('id').inTable('whatsapp_conversations').onDelete('SET NULL');
      t.uuid('message_id').nullable();
      t.string('phone_e164', 20).nullable();
      t.string('customer_name', 200).nullable();
      t.decimal('total', 14, 2).nullable();
      t.string('currency', 8).nullable();
      t.text('items').nullable();
      t.string('payment_method', 120).nullable();
      // pending (asked), confirmed, cancelled, no_response, not_sent
      t.string('cod_status', 20).notNullable();
      t.text('note').nullable();
      t.timestamp('reminded_at', { useTz: true }).nullable();
      t.timestamp('responded_at', { useTz: true }).nullable();
      t.timestamp('next_action_at', { useTz: true }).nullable();
      t.string('sync_status', 20).nullable(); // ok, failed
      t.text('sync_error').nullable();
      t.timestamps(true, true);
      t.unique(['store_id', 'external_id']);
      t.index(['org_id', 'created_at']);
      t.index(['conversation_id', 'cod_status']);
      t.index(['cod_status', 'next_action_at']);
    });
  }

  if (!(await knex.schema.hasTable('whatsapp_store_carts'))) {
    await knex.schema.createTable('whatsapp_store_carts', (t) => {
      t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
      t.uuid('org_id').notNullable().references('id').inTable('organizations').onDelete('CASCADE');
      t.uuid('store_id').notNullable().references('id').inTable('whatsapp_stores').onDelete('CASCADE');
      t.string('external_id', 128).notNullable();
      t.uuid('contact_id').nullable().references('id').inTable('contacts').onDelete('SET NULL');
      t.string('phone_e164', 20).nullable();
      t.string('email', 255).nullable();
      t.string('customer_name', 200).nullable();
      t.decimal('total', 14, 2).nullable();
      t.string('currency', 8).nullable();
      t.text('items').nullable();
      t.text('recover_url').nullable();
      // open, reminded, recovered (bought after a reminder), purchased (bought before one), skipped
      t.string('status', 20).notNullable().defaultTo('open');
      t.text('skip_reason').nullable();
      t.smallint('reminders_sent').notNullable().defaultTo(0);
      t.timestamp('next_reminder_at', { useTz: true }).nullable();
      t.uuid('last_message_id').nullable();
      t.timestamp('last_activity_at', { useTz: true }).nullable();
      t.timestamp('purchased_at', { useTz: true }).nullable();
      t.timestamps(true, true);
      t.unique(['store_id', 'external_id']);
      t.index(['org_id', 'created_at']);
      t.index(['status', 'next_reminder_at']);
      t.index(['store_id', 'phone_e164']);
    });
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('whatsapp_store_carts');
  await knex.schema.dropTableIfExists('whatsapp_store_orders');
  await knex.schema.dropTableIfExists('whatsapp_stores');
}
