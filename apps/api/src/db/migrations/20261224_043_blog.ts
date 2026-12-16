import type { Knex } from 'knex';

/** Website blog in the database, written automatically from a keyword queue (founder, 2026-12-16). */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('blog_posts', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.string('slug', 140).notNullable().unique();
    t.string('title', 200).notNullable();
    t.string('meta_title', 80).nullable();
    t.string('meta_description', 200).nullable();
    t.text('excerpt').notNullable();
    t.string('category', 40).notNullable();
    t.string('region', 8).notNullable().defaultTo('in'); // in, intl
    t.string('keyword', 160).nullable();
    t.jsonb('blocks').notNullable().defaultTo('[]');
    t.jsonb('faq').notNullable().defaultTo('[]');
    t.jsonb('cta').nullable();
    t.integer('minutes').notNullable().defaultTo(5);
    t.integer('words').notNullable().defaultTo(0);
    t.string('status', 12).notNullable().defaultTo('published'); // published, hidden
    t.string('source', 10).notNullable().defaultTo('ai'); // seed, ai, manual
    t.timestamp('published_at').notNullable().defaultTo(knex.fn.now());
    t.timestamps(true, true);
    t.index(['status', 'published_at']);
  });
  await knex.schema.createTable('blog_topics', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.string('keyword', 160).notNullable().unique();
    t.string('category', 40).notNullable();
    t.string('region', 8).notNullable().defaultTo('in');
    t.string('link_to', 120).nullable();
    t.integer('priority').notNullable().defaultTo(0);
    t.string('status', 10).notNullable().defaultTo('queued'); // queued, used, failed
    t.uuid('post_id').nullable().references('id').inTable('blog_posts').onDelete('SET NULL');
    t.text('last_error').nullable();
    t.integer('attempts').notNullable().defaultTo(0);
    t.timestamps(true, true);
    t.index(['status', 'region']);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('blog_topics');
  await knex.schema.dropTableIfExists('blog_posts');
}
