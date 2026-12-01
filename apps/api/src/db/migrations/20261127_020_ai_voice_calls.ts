import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  // ============================================================
  // VOICE PROVIDER ACCOUNTS — the tenant's telephony account (Plivo / Twilio)
  // ============================================================
  await knex.schema.createTable('voice_provider_accounts', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('org_id').notNullable().references('id').inTable('organizations').onDelete('CASCADE');
    t.string('provider', 20).notNullable(); // plivo, twilio
    t.string('name', 255).notNullable();
    t.text('credentials_encrypted').notNullable(); // plivo: {auth_id, auth_token}; twilio: {account_sid, auth_token}
    t.string('status', 20).notNullable().defaultTo('active'); // active, error, disabled
    t.text('last_error').nullable();
    t.uuid('created_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    t.timestamps(true, true);
    t.index('org_id');
  });

  // ============================================================
  // VOICE AGENTS — persona, script, languages and voices of an AI caller
  // ============================================================
  await knex.schema.createTable('voice_agents', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('org_id').notNullable().references('id').inTable('organizations').onDelete('CASCADE');
    t.string('name', 255).notNullable();
    t.string('agent_name', 100).notNullable().defaultTo('Priya'); // the name the agent introduces itself with
    t.text('goal').notNullable().defaultTo(''); // what the call should achieve
    t.text('greeting').notNullable().defaultTo(''); // first line, supports {{first_name}}
    t.text('instructions').notNullable().defaultTo(''); // script, objection handling, rules
    t.text('knowledge').notNullable().defaultTo(''); // FAQs, prices, policies the agent may quote
    t.string('default_language', 10).notNullable().defaultTo('hi-IN');
    t.jsonb('languages').notNullable().defaultTo(JSON.stringify(['hi-IN', 'en-IN']));
    t.jsonb('voices').notNullable().defaultTo('{}'); // {"hi-IN": "simran_enhi_customer", "en-IN": "simran_en_customer"}; name_lang_style = Flash (bulbul:v4-flash), plain name = classic (bulbul:v3)
    t.float('pace').notNullable().defaultTo(1.0);
    t.integer('max_duration_s').notNullable().defaultTo(300);
    t.string('transfer_number', 20).nullable(); // E.164 of a human to hand over to
    t.jsonb('extraction_fields').notNullable().defaultTo('[]'); // [{key, label, description}]
    // WhatsApp messages the agent may send during a call when the caller agrees (brochure, location, payment link)
    t.uuid('whatsapp_account_id').nullable().references('id').inTable('whatsapp_accounts').onDelete('SET NULL');
    t.jsonb('whatsapp_messages').notNullable().defaultTo('[]'); // [{key, label, when, body, template_id, media_url}]
    t.boolean('is_active').notNullable().defaultTo(true);
    t.uuid('created_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    t.timestamps(true, true);
    t.index('org_id');
  });

  // ============================================================
  // VOICE NUMBERS — numbers on the provider account, with inbound routing
  // ============================================================
  await knex.schema.createTable('voice_numbers', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('org_id').notNullable().references('id').inTable('organizations').onDelete('CASCADE');
    t.uuid('account_id').notNullable().references('id').inTable('voice_provider_accounts').onDelete('CASCADE');
    t.string('phone_e164', 20).notNullable();
    t.string('label', 255).nullable();
    t.string('caller_id_type', 20).notNullable().defaultTo('regular'); // regular, 140 (promotional), 160 (service)
    t.uuid('inbound_agent_id').nullable().references('id').inTable('voice_agents').onDelete('SET NULL');
    t.string('inbound_token', 64).notNullable(); // secret in the inbound answer URL
    t.boolean('is_active').notNullable().defaultTo(true);
    t.timestamps(true, true);
    t.unique(['org_id', 'phone_e164']);
  });

  // ============================================================
  // VOICE CAMPAIGNS — outbound AI calling to lists
  // ============================================================
  await knex.schema.createTable('voice_campaigns', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('org_id').notNullable().references('id').inTable('organizations').onDelete('CASCADE');
    t.string('name', 255).notNullable();
    // Nullable so finished campaigns (and their call history) survive deleting the agent or number
    t.uuid('agent_id').nullable().references('id').inTable('voice_agents').onDelete('SET NULL');
    t.uuid('number_id').nullable().references('id').inTable('voice_numbers').onDelete('SET NULL');
    t.string('call_type', 20).notNullable().defaultTo('transactional'); // transactional, promotional
    t.boolean('require_consent').notNullable().defaultTo(true);
    t.string('state', 20).notNullable().defaultTo('draft'); // draft, scheduled, queued, running, paused, done, cancelled, failed
    t.timestamp('schedule_at').nullable();
    t.string('window_start', 5).notNullable().defaultTo('09:00'); // IST calling window
    t.string('window_end', 5).notNullable().defaultTo('21:00');
    t.integer('max_concurrent').notNullable().defaultTo(2);
    t.integer('max_attempts').notNullable().defaultTo(2);
    t.integer('retry_delay_min').notNullable().defaultTo(60);
    t.text('failure_reason').nullable();
    t.integer('stat_total').notNullable().defaultTo(0);
    t.integer('stat_skipped').notNullable().defaultTo(0);
    t.timestamp('started_at').nullable();
    t.timestamp('completed_at').nullable();
    t.uuid('created_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    t.timestamps(true, true);
    t.index(['org_id', 'state']);
  });

  await knex.schema.createTable('voice_campaign_lists', (t) => {
    t.uuid('campaign_id').notNullable().references('id').inTable('voice_campaigns').onDelete('CASCADE');
    t.uuid('list_id').notNullable().references('id').inTable('mailing_lists').onDelete('CASCADE');
    t.primary(['campaign_id', 'list_id']);
  });

  // ============================================================
  // CALLS — one row per call (outbound attempts reuse the row on retry)
  // ============================================================
  await knex.schema.createTable('calls', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('org_id').notNullable().references('id').inTable('organizations').onDelete('CASCADE');
    t.string('direction', 10).notNullable().defaultTo('outbound'); // outbound, inbound
    t.string('source', 20).notNullable().defaultTo('manual'); // manual, campaign, inbound, automation, api, browser_test
    t.uuid('agent_id').nullable().references('id').inTable('voice_agents').onDelete('SET NULL');
    t.uuid('campaign_id').nullable().references('id').inTable('voice_campaigns').onDelete('SET NULL');
    t.uuid('number_id').nullable().references('id').inTable('voice_numbers').onDelete('SET NULL');
    t.uuid('contact_id').nullable().references('id').inTable('contacts').onDelete('SET NULL');
    t.uuid('lead_id').nullable().references('id').inTable('leads').onDelete('SET NULL');
    t.string('from_e164', 20).notNullable();
    t.string('to_e164', 20).notNullable();
    t.string('provider', 20).notNullable(); // plivo, twilio, browser (test from the agent page)
    t.string('provider_call_id', 128).nullable();
    t.string('status', 20).notNullable().defaultTo('queued'); // queued, dialing, ringing, in_progress, completed, no_answer, busy, failed, canceled
    t.integer('attempt').notNullable().defaultTo(0);
    t.integer('max_attempts').notNullable().defaultTo(1);
    t.timestamp('scheduled_at').nullable();
    t.timestamp('dialed_at').nullable();
    t.timestamp('answered_at').nullable();
    t.timestamp('ended_at').nullable();
    t.integer('duration_s').nullable();
    t.integer('billed_minutes').notNullable().defaultTo(0);
    t.string('language', 10).nullable();
    t.string('outcome', 30).nullable(); // interested, not_interested, callback_requested, do_not_call, wrong_number, voicemail, transferred, completed, no_conversation
    t.string('sentiment', 10).nullable(); // positive, neutral, negative
    t.text('summary').nullable();
    t.jsonb('extracted').notNullable().defaultTo('{}');
    t.jsonb('flags').notNullable().defaultTo('{}'); // set live by the agent: opt_out, callback_at, transferred, lead_status, notes
    t.text('recording_url').nullable();
    t.string('end_reason', 50).nullable();
    t.text('error').nullable();
    t.integer('avg_latency_ms').nullable();
    t.timestamp('post_processed_at').nullable();
    t.uuid('created_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    t.timestamps(true, true);

    t.index(['org_id', 'created_at']);
    t.index(['campaign_id', 'status']);
    t.index('provider_call_id');
    t.index(['contact_id', 'created_at']);
  });
  await knex.raw(`CREATE INDEX idx_calls_queued ON calls (scheduled_at) WHERE status = 'queued'`);
  await knex.raw(`CREATE INDEX idx_calls_live ON calls (org_id) WHERE status IN ('dialing','ringing','in_progress')`);

  // ============================================================
  // CALL TURNS — transcript lines with latency for tuning
  // ============================================================
  await knex.schema.createTable('call_turns', (t) => {
    t.bigIncrements('id').primary();
    t.uuid('call_id').notNullable().references('id').inTable('calls').onDelete('CASCADE');
    t.string('role', 10).notNullable(); // agent, user, tool
    t.text('text').notNullable();
    t.string('language', 10).nullable();
    t.integer('at_ms').notNullable().defaultTo(0); // offset from call start
    t.integer('latency_ms').nullable(); // user stopped speaking -> first agent audio
    t.boolean('interrupted').notNullable().defaultTo(false);
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.index('call_id');
  });

  // ============================================================
  // CONTACTS — call language + opt-out
  // ============================================================
  await knex.schema.alterTable('contacts', (t) => {
    t.string('preferred_language', 10).nullable();
    t.boolean('call_opt_out').notNullable().defaultTo(false);
    t.timestamp('call_opt_out_at').nullable();
  });

  // ============================================================
  // PLANS — voice limits + feature flags
  // ============================================================
  await knex.schema.alterTable('plans', (t) => {
    t.integer('max_call_minutes_per_month').notNullable().defaultTo(0);
    t.integer('max_concurrent_calls').notNullable().defaultTo(0);
    t.integer('max_voice_numbers').notNullable().defaultTo(0);
  });
  const defaults: Record<string, { minutes: number; concurrent: number; numbers: number }> = {
    pro: { minutes: 500, concurrent: 2, numbers: 2 },
    enterprise: { minutes: 5000, concurrent: 10, numbers: 10 },
  };
  const plans = await knex('plans').select('id', 'name', 'features');
  for (const plan of plans) {
    const d = defaults[plan.name];
    if (!d) continue;
    const features = typeof plan.features === 'string' ? JSON.parse(plan.features) : (plan.features || {});
    await knex('plans').where('id', plan.id).update({
      max_call_minutes_per_month: d.minutes,
      max_concurrent_calls: d.concurrent,
      max_voice_numbers: d.numbers,
      features: JSON.stringify({ ...features, voice: true, voice_ai: true }),
    });
  }
}

export async function down(knex: Knex): Promise<void> {
  const plans = await knex('plans').select('id', 'features');
  for (const plan of plans) {
    const features = typeof plan.features === 'string' ? JSON.parse(plan.features) : (plan.features || {});
    delete features.voice;
    delete features.voice_ai;
    await knex('plans').where('id', plan.id).update({ features: JSON.stringify(features) });
  }
  await knex.schema.alterTable('plans', (t) => {
    t.dropColumn('max_call_minutes_per_month');
    t.dropColumn('max_concurrent_calls');
    t.dropColumn('max_voice_numbers');
  });
  await knex.schema.alterTable('contacts', (t) => {
    t.dropColumn('preferred_language');
    t.dropColumn('call_opt_out');
    t.dropColumn('call_opt_out_at');
  });
  await knex.schema.dropTableIfExists('call_turns');
  await knex.schema.dropTableIfExists('calls');
  await knex.schema.dropTableIfExists('voice_campaign_lists');
  await knex.schema.dropTableIfExists('voice_campaigns');
  await knex.schema.dropTableIfExists('voice_numbers');
  await knex.schema.dropTableIfExists('voice_agents');
  await knex.schema.dropTableIfExists('voice_provider_accounts');
}
