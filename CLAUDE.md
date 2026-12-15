# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Rabbit Growth: a self-hosted, multi-tenant email marketing platform. Monorepo managed by Turborepo + npm workspaces.

- `apps/api` — Express + TypeScript REST API (`@mailforge/api`)
- `apps/web` — React 19 + Vite + Tailwind frontend (`@self-hosted-email/web`)
- `packages/shared` — shared TypeScript types/constants (`@self-hosted-email/shared`)

## Commands

Run from repo root unless noted:

```bash
# Dev (turbo runs all workspaces in parallel)
npm run dev

# Per-app dev
npm run dev --workspace=apps/api          # API on :3001 (tsx watch)
npm run worker:dev --workspace=apps/api   # BullMQ workers (separate process)
npm run wa:dev --workspace=apps/api       # WhatsApp gateway (QR sessions + paced sender, separate process)
npm run dev --workspace=apps/web          # Vite on :5173

# Build / lint / test
npm run build                              # turbo build (all)
npm run lint                               # turbo lint (api uses `tsc --noEmit`)
npm run test                               # turbo test → vitest in apps/api
npm run test --workspace=apps/api -- <file-pattern>   # single test file
npm run test --workspace=apps/api -- -t "<test name>" # single test by name

# Database (Knex, runs against DATABASE_URL)
npm run db:migrate                         # apply pending migrations
npm run migrate:make --workspace=apps/api -- <name>   # scaffold a new migration
npm run migrate:rollback --workspace=apps/api
npm run db:seed

# Local infra (docker compose maps Postgres→5433, Redis→6380 to avoid clashing
# with the host services this project actually runs against)
npm run docker:up
npm run docker:down
```

In production this host runs systemd units alongside Maddy MTA: `mailforge-api`, `mailforge-worker`, `mailforge-web` (Vite preview, not `npm run dev`), and `mailforge-whatsapp` (`npm run wa:start` after build, or `npm run wa`). The frontend talks to the API via Vite's proxy in dev and preview (`/api`, `/t`, `/r`, `/webhooks` → `:3001`).

## Architecture

### Two processes share one codebase
- `apps/api/src/index.ts` — HTTP server. Mounts each module's router under `/api/v1/<module>`. Tracking (`/t/:traceId/:token/pixel.gif`, `/r/:shortCode/m/:traceId`) and webhook receivers are mounted at root (no `/api/v1` prefix) because they're called by external systems / email clients. The unsubscribe/preference endpoints under the tracking router are *also* mounted under `/api/v1` so the SPA can proxy to them.
- `apps/api/src/worker.ts` — BullMQ worker process. Spawns ~12 workers from `src/workers/*.worker.ts` and registers repeatable cron-like jobs (campaign scheduler 60s, automation executor 30s, stats flush 30s, A/B evaluator 5m, engagement scoring 1h, social metrics 30m, etc.). Both processes share the same DB and Redis.

When adding a new background job, add the queue to `src/config/queue.ts` *and* a worker factory in `src/workers/`, and wire it into `worker.ts`. The API process only enqueues; it never instantiates `Worker`.

### Module layout (apps/api/src/modules/<name>/)
Each module is a vertical slice with the same files: `<name>.controller.ts` (Express router, exported as `<name>Router`), `<name>.service.ts` (business logic + DB queries via Knex), `<name>.schema.ts` (Zod validation). Services import `db` from `../../config/database.js` and never touch req/res. Controllers attach `authenticate, checkTenantStatus` middleware (see `modules/auth/auth.middleware.ts`) to scope every query to `req.user.org_id`.

**Note the `.js` import suffix** in TS source — the API is ESM (`"type": "module"`) and TS resolves `./foo.js` to `./foo.ts` at build time. Don't drop the suffix.

### Multi-tenancy is enforced at the middleware layer
Every protected route runs `authenticate` (JWT → `req.user = { id, org_id, role, is_super_admin }`) then `checkTenantStatus` (looks up `organizations.status`, cached in Redis 60s, blocks if not `active`). Super admins have `org_id = NULL` and bypass tenant checks; their routes live under `/api/v1/super-admin` and use `requireSuperAdmin`. **Every service query must filter by `org_id`** — there is no global row-level security; isolation is convention-only.

Plan limits are read from `plans` joined with `organizations.limits_override` (JSONB), cached in Redis 5 min. Usage counters live both in `usage_tracking` (durable) and Redis keys `org:emails:{org_id}:{YYYY-MM}` (fast path).

### Email sending pipeline
1. `campaign-scheduler.worker` polls for `scheduled` campaigns due to send.
2. `campaign-processor.worker` expands the campaign's list/segment into per-recipient `email-send` jobs.
3. `email-sender.worker` renders the template, writes a `messages` row with a `trace_id`, rewrites links through the click tracker, embeds the open-pixel, and hands the message to the configured provider (SMTP/SendGrid/SES — config encrypted in `sending_configs.settings_encrypted`).
4. Tracking pixel hits and link redirects are HMAC-verified (`HMAC_SECRET` → first 32 chars of `HMAC-SHA256(traceId)`) and enqueued to `tracking-process`; counters are batched into `tracking-flush` every 30s.

Campaigns only go to subscriptions with `status='active'` (double opt-in leaves them `pending` until confirmed). A/B tests (`modules/ab-testing/`): the processor gives each version the contacts where `abBucket(group, contact, test%, versions)` (pure, `ab-testing.utils.ts`) equals its index; the winner's campaign (`campaigns.ab_test_final`) gets bucket -1 minus anyone already sent a version. The `ab-testing-evaluate` job picks the winner after `evaluation_hours` and sends it when `auto_send_winner`. Provider webhooks (`/webhooks/sendgrid`, `/webhooks/ses`) find the account through the trace's campaign; SES/SNS messages must pass `verifySnsMessage` (`webhooks/sns.utils.ts`). SES sends through its v2 API signed by `providers/aws-sigv4.ts`. Public sign-up form endpoints (`/api/v1/public/forms`) allow any origin (CORS) for embedding.

Outbound mail in this deployment goes through Maddy MTA (`/usr/local/bin/maddy`, `/etc/maddy/maddy.conf`, queue `/var/lib/maddy/remote_queue/`, `max_tries 8`). Older customers send through Maddy's authenticated submission port as an ordinary `smtp` provider, signed with Maddy's own DKIM keys (`/var/lib/maddy/dkim_keys/{domain}_default.key`, domains listed by hand in maddy.conf).

**Rabbit Growth Mail** (provider `rabbit`, the self-serve path in Settings → Email setup): the org adds a domain in `sending_domains` (`modules/sending-domains/`). The app makes a 2048-bit DKIM key per domain (selector `rg` + 6 chars, private key encrypted with `sending/secret.ts`) and shows the SPF (`ip4:MAIL_SERVER_IP` or `include:MAIL_SPF_INCLUDE`, merged into their existing SPF), DKIM and DMARC records. Verify checks live DNS through public resolvers (pure checks in `sending-domains.utils.ts`, unit tested): SPF + DKIM pass = `verified`, which also creates the org's `rabbit` sending config. `RabbitProvider` hands mail to Maddy's localhost-only relay (`MAIL_RELAY_HOST:MAIL_RELAY_PORT`, default 127.0.0.1:2525, no auth) and signs DKIM itself, and only for a From domain the org has verified; `validateFromDomain` refuses others at schedule time. The hourly `sending-domains-recheck` job re-checks verified domains every ~20h and marks them `failed` (with a notification) if the records go away. Never expose port 2525 beyond localhost: anything that can reach it can send as anyone.

**Deliverability.**
- **Bounces.** SMTP accounts on our own server get no webhooks, so the `bounces` job (every 5 min, `workers/bounces.worker.ts`) reads bounce notices from each such mailbox over IMAP. It is read-only, and its progress is kept in Redis as `bounces:imap:{user}`.
  - Parsing is pure (`sending/dsn.utils.ts`). A notice is matched to the email by `X-Trace-Id` (added to every send), then Message-ID, then the unsubscribe link.
  - `bounces.service.ts` `applyBounce`:
    - `hard` puts the address on the org's `email_blacklist` (`added_by='bounce'`).
    - `block` (reputation/spam) only marks the email; the address is kept.
    - `other` suppresses after 3 bounces.
    - `soft` is ignored.
  - Maddy's `remote_queue` needs a `bounce { destination $(local_domains) { deliver_to &local_mailboxes } }` block, or its own rejections (e.g. Gmail 550) never reach the mailbox.
- **Warm-up.** `organizations.settings.sending_ramp = { enabled, started_at }`. `email-sender.worker` gives Gmail, Yahoo and Outlook each a daily cap per org (`ramp.utils.ts`: 50→3,000 over 7 days, India days, Redis `org:ramp:{org}:{provider}:{day}`). Over-cap traces stay `outgoing` and are re-queued for 9:00 IST the next day, so the campaign stays `sending`.
- **Sender health** (`sending/sender-health.service.ts`, pure maths in `sender-health.utils.ts`, unit tested). The `sender-health` job runs every 15 min. It works out each org's bounce, complaint and block rates over 24h and 7d, counting only sends after `email_hold_cleared_at`.
  - Warning: opens a `sender_alerts` row, one open row per org and kind. The super admin sees it in `/super-admin/sender-health` (with a nav badge).
  - Critical: also sets `organizations.email_hold`, which pauses all of the org's email (`email-sender.worker` stops campaigns, `checkCampaignAudience` / `assertNotHeld` refuse new sends, and transactional sends are refused too). Only a super admin resumes it.
- **New accounts.** `email_trusted_at` is null for new orgs; existing orgs were trusted in migration 035. An untrusted org can't send a campaign or A/B test to more than 2,000 people, and a list that looks bought (role, throwaway or invalid addresses) is refused for it. Either case raises an alert. An org is trusted by a super admin, or automatically after 14 days with 1,000+ healthy sends.
- **Spam complaints.** These arrive from SendGrid/SES webhooks, or as ARF reports (`arf.utils.ts`). ARF reports are read from customer mailboxes by the `bounces` job, and from the platform feedback-loop mailbox `FBL_IMAP_USER`/`FBL_IMAP_PASSWORD` by the `sender-health` job. `markTraceComplaint` puts the address on the blacklist (`added_by='complaint'`) and counts `campaigns.stat_complaints`. Every send carries `Feedback-ID: campaign:org:bulk|auto:rabbitgrowth` for Google Postmaster Tools, since Gmail sends no ARF reports.
- **Engagement.** `campaigns.skip_inactive_days` drops contacts who were emailed over a week ago and haven't opened in N days. Opens and clicks are also written to `contacts.last_open_at` / `last_click_at` by the tracking controller.

### Modules (switch on/off per org)
`modules/organization/modules.config.ts` defines the modules (email, automations, whatsapp, voice, social, leads, copilot) and the first-time setup goals; the web copy is `apps/web/src/config/modules.ts` (keep both in step). Switched-off modules are stored as `organizations.settings.modules = { key: false }` (missing = on); a module is usable when the plan includes it (`plans.features` for whatsapp/voice) **and** it is switched on. `getOrgLimits` returns the result as `modules`, `/auth/me` passes it to the web app, and `requireModule(key)` on a router blocks changes (not reads or pause/cancel/stop) while it's off. Nothing running is stopped: webhooks, API-key sends and workers don't check it. New orgs get `settings.onboarding_pending` and their admin is sent to `/welcome` (`/api/v1/organization/onboarding`). Contacts, lists, segments and settings are always on.

### Plans & billing (apps/api/src/modules/billing/)
Plans in INR. `plans.kind` is `bundle` (Starter / Pro / Enterprise), `module` (`module_key` email/whatsapp/social/voice, for "Build your own"), or `legacy`. Only `is_public` plans are sold (`GET /billing/plans`, public).
- **Organization plans.** An org has `plan_id` (bundle or null) plus `addon_plan_ids` (module plans).
- **Merging limits.** `getOrgLimits` merges them with `mergePlanLimits` in `billing.utils.ts` (pure, unit tested): each limit is the max across the plans, null (unlimited) wins, and features are combined. Trial caps come next, then `limits_override`, which always wins. Null limits reach callers as `1e12`, except campaigns and automations.
- **Plan feature flags.** `email`, `automations` and `social` count as included unless a plan sets them to `false` (`planFeatureDefaultOn`).
- **Billing state.** `billingState` is one of:
  - `trial`: `plan_cycle='trial'` and before `trial_ends_at`
  - `active`: `plan_expires_at` is in the future
  - `paused`: the trial or the paid period has ended
  - `legacy`: `plan_cycle` is null, so the plan never ends
  - `free`: `plan_cycle='free'`, the ₹0 Free plan (migration 038), which never ends
- **When paused.** Every limit is 0 and every feature is off, so workers and webhooks stop by themselves. `checkTenantStatus` returns 402 `{ details.code: 'plan_expired' }` except for `/auth`, `/billing`, `/notifications` and `GET /organization` (`allowedWhenPaused`). The web client then sends the user to `/billing`. Nothing is deleted.
- **Sign-up.** Sign-up takes `plan` or `modules` and starts a 14-day trial (`signupTrial`, default Pro); picking a ₹0 plan (`isFreePlan`) puts the org straight on Free (`freeColumns`), with no trial. Orgs that existed before launch pricing are `legacy`.
- **Free plan.** A trial or paused org can move to it with `POST /billing/free` (`switchToFree`). An active paid or legacy plan can't be cut short this way. Free orgs can't buy AI-credit top-ups.
- **Manual payment.** The admin sends `POST /billing/request` (amount quoted on the server; one pending request per org), pays by UPI or bank, then calls `/request/:id/paid` with the transaction ID. A super-admin approves in `/super-admin/plan-requests`. That sets the plans and cycle, and sets `plan_expires_at` with `nextExpiry`: an active plan extends from its current end. UPI and bank details come from env `BILLING_UPI_ID`, `BILLING_PAYEE_NAME`, `BILLING_BANK_DETAILS` (`\n` for new lines) and `BILLING_CONTACT_EMAIL`.
- **Top-up packs.** `TOPUP_PACKS` in `billing.utils.ts` (AI credits, AI calling minutes). They use the same request/approve flow as plans: `plan_requests.kind='topup'` (`POST /billing/topup`), with one pending plan and one pending top-up allowed per org. Calling-minute packs cost more on Starter (`price_starter`, `topupPrice`). Approval sets `topup_period` (the YYYY-MM in India time), and `getOrgLimits` adds that month's approved packs with `applyTopups`.
- **`billing-tick` job.** It runs hourly on the `billing` queue and sends reminders 3 days and 1 day before the end (tracked by `plan_reminded_at`), plus an "ended" notice. Nothing renews automatically.

### Frontend
React 19 + react-router 7 + Zustand + Tailwind. Pages in `apps/web/src/pages/`, super-admin pages under `pages/super-admin/`. Layout components: `Layout.tsx` (tenant), `SuperAdminLayout.tsx` (system). `ImpersonationBanner.tsx` shows when a super admin is acting as a tenant user. Editors: TipTap (rich text) + GrapesJS (drag-and-drop newsletter), with React Flow for the automation builder. Path alias `@/` → `apps/web/src/`.

### Database
Postgres via Knex. Migrations in `apps/api/src/db/migrations/` are timestamped and **must be applied in order**. Migration `20260316_003_multi_tenant_saas.ts` is the cutover point: anything earlier predates org scoping, anything after assumes `org_id` exists on tenant tables. New migrations: bump the date prefix and the sequence number (`20260XXX_NNN_*.ts`).

## Environment

`.env` lives at repo root and is loaded by both `apps/api/src/config/env.ts` and `knexfile.ts` (each walks up the path). Defaults in `env.ts` point at the **production-style** services on this host (Postgres `:5432` as `self_hosted_email`, Redis `:6379`), not the docker-compose ones (which use `:5433` / `:6380`). If you start `docker compose up`, override `DATABASE_URL` and `REDIS_URL` accordingly.

Required for anything beyond local poking: `JWT_SECRET`, `HMAC_SECRET` (changing `HMAC_SECRET` invalidates all existing tracking pixels and unsubscribe links). Optional provider creds: SMTP, SendGrid, AWS SES, and Twitter/Facebook/LinkedIn OAuth for the social-media module.

### WhatsApp (apps/api/src/modules/whatsapp/)
Two providers behind one `WhatsAppSender` interface (`providers/types.ts`): **Meta Cloud API** (`meta-cloud.provider.ts`, official, templates required outside the 24h window) and **QR-linked WhatsApp Web** via Baileys (`gateway/session-manager.ts`, unofficial — ban risk is surfaced in the UI and must stay that way).

- **Third process: `src/whatsapp-gateway.ts`.** Holds the long-lived Baileys sockets and runs the outbound `gateway/dispatcher.ts`. This is the one exception to "only worker.ts runs Workers": it consumes the `whatsapp-session` queue. Only one gateway may run (Redis lock `wa:gateway:lock`). Baileys auth state is stored encrypted in `whatsapp_session_keys`, not on disk.
- **All sends are queued rows** in `whatsapp_messages` (`status='queued'`). Nothing sends inline — the dispatcher claims rows with `FOR UPDATE SKIP LOCKED` and paces per number (QR: 8–20s gaps, warm-up cap 30/day +20/day ≤250; quiet hours; auto-pause on logout/ban/5 consecutive failures). Conversational replies (`sent_by` user/ai/system) jump the queue and bypass the daily bulk cap. Pacing maths lives in `whatsapp.utils.ts` (unit tested) — keep it pure.
- **Inbound** (Meta webhook `/webhooks/whatsapp`, signature-checked with the raw body kept by `express.json({ verify })` in `index.ts`; QR socket events) → `whatsapp-inbound` queue → `whatsapp-inbound.service.ts` in the worker: stores messages, applies receipts, STOP/START opt-out, AI handoff, and enqueues `whatsapp-ai-reply`.
- **Campaign counters** are atomic `increment`s; completion is "no queued/sending rows left" (`maybeCompleteCampaign`), not a Redis hash.
- **Stores** (`whatsapp-stores.service.ts`, pure parsing in `whatsapp-store.utils.ts`): Shopify / WooCommerce connect by webhook (`POST /webhooks/store/:token`, base64 HMAC of the raw body with the store's secret) → `whatsapp-store` queue in the worker. COD orders get a confirm/cancel question (`sent_by='store'`, priority like replies); the answer is read in the inbound handler *before* STOP ("cancel" is also a STOP word) and optionally written back (Shopify tags / Woo notes). Abandoned carts = Shopify checkouts and Woo unpaid orders, reminded by the `store-tick` job (`sent_by='cart'`, bulk rules).
- **Team inbox** (`whatsapp-team.service.ts`): `whatsapp_conversations.assigned_user_id` (a person's first reply claims an unassigned chat), `whatsapp_conversation_notes` (kind `note` = private team note, `event` = assignment/payment lines shown in the thread), `whatsapp_saved_replies` (`/shortcut` in the composer).
- **Payment links** (`whatsapp-payments.service.ts`, pure helpers in `whatsapp-payment.utils.ts`): Razorpay Payment Links (status by webhook `POST /webhooks/payments/razorpay/:token`, hex HMAC of the raw body, or the Refresh button) or plain UPI (public SPA page `/pay/:code` fed by `GET /api/v1/pay/:code`; nobody can see UPI money arrive, so it's marked paid by hand). Paid → event line in the chat + optional thank-you (`sent_by='system'`).
- **Payment reminders** (`whatsapp-bills.service.ts`, pure schedule and sheet reading in `whatsapp-bills.utils.ts`, unit tested; web `/whatsapp/reminders`). Bills (migration 040) are uploaded as CSV rows (any common column names, Indian day-first dates; the same `invoice_no` updates the bill) or added by hand. Settings are in `organizations.settings.bill_reminders`.
  - The `bill-reminders` job (every 15 min, `whatsapp-store` queue) sends each due reminder: a template on Meta numbers or text on QR numbers, with `bill_*` values, `sent_by='automation'` so bulk rules apply. It adds a payment link made by `createPaymentLink` (UPI or Razorpay, 90 days). Reminders go out at 10:00 IST on the chosen days from the due date (`nextReminderAt`; missed days collapse into one reminder).
  - A paid link closes its bill in `applyStatus`. STOP pauses the bill. An optional single AI call goes out when a bill is N days overdue (`bills.called_at`).
- **Sending API** (`whatsapp-api.controller.ts`, mounted at `/api/v1/whatsapp-api`). Endpoints: `POST /messages`, `GET /messages/:id`, `GET /accounts` and `GET /templates`. It needs an API key (`Bearer sk-…` or `X-API-Key`) with the `whatsapp:send` scope, plus plan feature `whatsapp_api` (Pro and Enterprise, migration 037). Messages are queued with `sent_by='api'`, which the dispatcher treats as bulk, so pacing, the daily cap and quiet hours all apply.
- Gated by plan feature flags `whatsapp` / `whatsapp_ai` (`requireFeature` in auth.middleware) and limits `max_whatsapp_messages_per_month` / `max_whatsapp_accounts` (Redis counter `org:wa:{org}:{YYYY-MM}`).
- Campaign audiences require `consent_records.consent_type='whatsapp_marketing'` by default and always exclude `contacts.whatsapp_opt_out`. Phones are matched on `contacts.phone_e164` (normalize with `shared/utils/phone.ts` `toE164`, default region IN).

### Leads (apps/api/src/modules/leads/)
A sales pipeline: `leads.status` is `new → contacted → interested → negotiation → won | lost` (`LEAD_STATUSES` in `leads.utils.ts`; won/lost are closed, and a new message re-opens a closed lead). `lost` needs a `lost_reason`. `temperature_set_by='user'` means a person chose hot/warm/cold and the AI (`leads-ai.service.ts`, voice post-call) must not change it; check with `aiMayUpdateTemperature`. Every write goes through `upsertLead` (dedupes on source ref, then the open lead by contact / chat / email / phone) or `updateLead` (writes `lead_events`, notifies the new owner, fires lead automations).
- **Marking**: `POST /leads/mark` (from a chat, contact or campaign row), `POST /leads/mark-campaign` (bulk, ≤5,000, skips people with an open lead), `GET /leads/lookup` for badges. Web: `components/leads/LeadMarker.tsx`.
- **Auto-capture** rules live in `organizations.settings.lead_rules` (WhatsApp campaign reply / button tap in `whatsapp-inbound.service.ts`, after the STOP check; email first click via a `capture-email-click` job). Email replies aren't tracked anywhere, so there's no email-reply rule.
- **Lead sources and instant reply** (`lead-intake.service.ts`, pure parts in `lead-intake.utils.ts`, unit tested). Built for pharma PCD / third-party companies buying IndiaMART leads.
  - IndiaMART: the org pastes its CRM key, stored encrypted in `lead_sources` (migration 039). The `lead-sources-sync` job (every 5 min, `lead-qualify` queue) pulls new enquiries in India-time windows of at most 7 days (IndiaMART allows one pull per 5 minutes). Its push API can also post to `/webhooks/lead-sources/:push_token`. Leads get source `indiamart`, deduped on IndiaMART's query ID.
  - Each new portal or lead-webhook lead gets a `lead-intake` job (`runIntake`), driven by `organizations.settings.lead_intake`: share out in turn (Redis `leads:turn:{org}`), notify, a first WhatsApp template (`sent_by='system'`, sets `leads.first_reply_at`), an AI call (`queueCall` with `scheduledAt`, 9 am – 8 pm IST only), then AI qualification.
  - Follow-up sequence (`lead_intake.sequence`, pharma preset `PHARMA_SEQUENCE`, migration 041): `runIntake` sets `leads.sequence_next_at`. The `lead-sequence` job (every 10 min) sends each step from the first-reply number (template per step on Meta, text with `lead_product` on QR, `sent_by='automation'`). It stops (`sequence_ended`) when an inbound WhatsApp message from the lead's phone arrives, or the lead is Interested, Negotiation, Won or Lost (`sequenceStopReason`).
  - Qualification also answers the org's `questions` into `leads.fields` (`mergeAnswers`), and with `auto_junk` moves junk to Lost (only `new`, untouched leads). AI-call extraction fields are merged into `leads.fields` too.
- **Follow-ups**: repeatable `lead-follow-up` job (5 min) on the `lead-qualify` queue notifies once per `follow_up_at` (`follow_up_notified_at`).
- **Lead automations**: `automation_campaigns.target_filter = [{ operator: 'lead_event', value: { event: created|hot|stage, stage? } }]` (must be the only filter). `fireLeadEvents` enrolls the lead's contact (made from email/phone if missing) through `automation/automation-enroll.ts`; the list/segment sync worker skips these automations.
