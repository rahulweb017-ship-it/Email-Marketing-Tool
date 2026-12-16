import type { Knex } from 'knex';

/** Razorpay checkout for plans and top-ups (founder, 2026-12-16): the order and payment behind a request. */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('plan_requests', (t) => {
    t.string('razorpay_order_id', 60).nullable().unique();
    t.string('razorpay_payment_id', 60).nullable();
    t.string('paid_via', 20).nullable(); // razorpay, manual
  });
  // Platform-wide settings the super admin edits (e.g. Razorpay keys, secrets encrypted)
  await knex.schema.createTable('platform_settings', (t) => {
    t.string('key', 60).primary();
    t.jsonb('value').notNullable().defaultTo('{}');
    t.uuid('updated_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('platform_settings');
  await knex.schema.alterTable('plan_requests', (t) => {
    t.dropColumn('razorpay_order_id');
    t.dropColumn('razorpay_payment_id');
    t.dropColumn('paid_via');
  });
}
