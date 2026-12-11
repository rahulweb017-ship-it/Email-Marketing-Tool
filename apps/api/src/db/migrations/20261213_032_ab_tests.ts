import type { Knex } from 'knex';

// A/B tests: the settings the app already sends (test %, hours to wait, status) get real columns,
// and the campaign that sends the winning version to everyone else is marked as such, so the
// campaign processor can give the test versions and the winner separate parts of the audience.
export async function up(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasColumn('ab_test_groups', 'status'))) {
    await knex.schema.alterTable('ab_test_groups', (t) => {
      t.integer('test_percentage').notNullable().defaultTo(20);
      t.integer('evaluation_hours').notNullable().defaultTo(4);
      t.string('status', 20).notNullable().defaultTo('draft'); // draft, testing, winner_picked, completed
      t.boolean('auto_send_winner').notNullable().defaultTo(true);
      t.timestamp('started_at').nullable();
      t.index(['status', 'evaluation_date']);
    });
  }
  if (!(await knex.schema.hasColumn('campaigns', 'ab_test_final'))) {
    await knex.schema.alterTable('campaigns', (t) => {
      t.boolean('ab_test_final').notNullable().defaultTo(false);
    });
  }
}

export async function down(knex: Knex): Promise<void> {
  if (await knex.schema.hasColumn('campaigns', 'ab_test_final')) {
    await knex.schema.alterTable('campaigns', (t) => t.dropColumn('ab_test_final'));
  }
  if (await knex.schema.hasColumn('ab_test_groups', 'status')) {
    await knex.schema.alterTable('ab_test_groups', (t) => {
      t.dropIndex(['status', 'evaluation_date']);
      t.dropColumn('test_percentage');
      t.dropColumn('evaluation_hours');
      t.dropColumn('status');
      t.dropColumn('auto_send_winner');
      t.dropColumn('started_at');
    });
  }
}
