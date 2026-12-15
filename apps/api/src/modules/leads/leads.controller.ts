import { Router } from 'express';
import { authenticate, checkTenantStatus, requireRole, requireModule } from '../auth/auth.middleware.js';
import { env } from '../../config/env.js';
import { redis } from '../../config/redis.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { parsePagination, paginatedResponse } from '../../shared/utils/pagination.js';
import { qualifyLead } from '../ai/leads-ai.service.js';
import { replyToConversation } from '../whatsapp/whatsapp-messages.service.js';
import {
  convertSchema, createLeadSchema, leadRulesSchema, markCampaignSchema, markLeadSchema, noteSchema, updateLeadSchema, whatsappReplySchema,
} from './leads.schema.js';
import * as leads from './leads.service.js';
import { mapWebhookPayload } from './leads.utils.js';
import * as intake from './lead-intake.service.js';
import { queueIntake } from './lead-intake.service.js';
import { PHARMA_QUESTIONS, PHARMA_SEQUENCE } from './lead-intake.utils.js';

export const leadsRouter = Router();
leadsRouter.use(authenticate, checkTenantStatus, requireModule('leads'));

const org = (req: any) => req.user!.org_id as string;
const webhookUrl = (token: string) => `${env.APP_URL.replace(/\/+$/, '')}/webhooks/leads/${token}`;

const q = (req: any, k: string) => (typeof req.query[k] === 'string' && req.query[k] ? String(req.query[k]) : undefined);
const listFilters = (req: any) => ({
  status: q(req, 'status'), source: q(req, 'source'), temperature: q(req, 'temperature'), search: q(req, 'search'),
  owner: q(req, 'owner'), tag: q(req, 'tag'), due: q(req, 'due'), sort: q(req, 'sort'),
});
const idList = (v: unknown) => (typeof v === 'string' ? v.split(',') : []).map((s) => s.trim())
  .filter((s) => /^[0-9a-f-]{36}$/i.test(s));

// ---------- Lead sources (IndiaMART) and instant reply ----------
const pushUrl = (token: string) => `${env.APP_URL.replace(/\/+$/, '')}/webhooks/lead-sources/${token}`;
const withPushUrl = (s: any) => s && ({ ...s, push_url: pushUrl(s.push_token), push_token: undefined });

leadsRouter.get('/intake', async (req, res, next) => {
  try {
    const [settings, sources] = await Promise.all([intake.getIntake(org(req)), intake.listSources(org(req))]);
    res.json({ settings, sources: sources.map(withPushUrl), presets: { pharma: PHARMA_QUESTIONS, pharma_sequence: PHARMA_SEQUENCE } });
  } catch (err) { next(err); }
});
leadsRouter.put('/intake', requireRole('admin'), async (req, res, next) => {
  try { res.json(await intake.saveIntake(org(req), req.body)); } catch (err) { next(err); }
});
leadsRouter.get('/intake/report', async (req, res, next) => {
  try { res.json(await intake.intakeReport(org(req))); } catch (err) { next(err); }
});
leadsRouter.post('/sources/indiamart', requireRole('admin'), async (req, res, next) => {
  try {
    const key = typeof req.body?.key === 'string' ? req.body.key : '';
    res.json(withPushUrl(await intake.connectIndiamart(org(req), key)));
  } catch (err) { next(err); }
});
leadsRouter.post('/sources/:id/:action(pause|resume)', requireRole('admin'), async (req, res, next) => {
  try { await intake.setSourcePaused(org(req), String(req.params.id), req.params.action === 'pause'); res.json({ ok: true }); } catch (err) { next(err); }
});
leadsRouter.delete('/sources/:id', requireRole('admin'), async (req, res, next) => {
  try { await intake.deleteSource(org(req), String(req.params.id)); res.json({ ok: true }); } catch (err) { next(err); }
});

leadsRouter.get('/', async (req, res, next) => {
  try {
    const pagination = parsePagination(req);
    const { data, total } = await leads.listLeads(org(req), req.user!.id, pagination, listFilters(req));
    res.json(paginatedResponse(data, total, pagination));
  } catch (err) { next(err); }
});

leadsRouter.get('/board', async (req, res, next) => {
  try { res.json(await leads.boardLeads(org(req), req.user!.id, listFilters(req))); } catch (err) { next(err); }
});

leadsRouter.get('/stats', async (req, res, next) => {
  try { res.json(await leads.leadStats(org(req))); } catch (err) { next(err); }
});

leadsRouter.get('/team', async (req, res, next) => {
  try { res.json({ data: await leads.listTeam(org(req)) }); } catch (err) { next(err); }
});

leadsRouter.get('/lookup', async (req, res, next) => {
  try {
    res.json({ data: await leads.lookupLeads(org(req), { contact_ids: idList(req.query.contact_ids), conversation_ids: idList(req.query.conversation_ids) }) });
  } catch (err) { next(err); }
});

leadsRouter.post('/mark', async (req, res, next) => {
  try { res.json(await leads.markLead(org(req), req.user!.id, markLeadSchema.parse(req.body))); } catch (err) { next(err); }
});

leadsRouter.post('/mark-campaign', async (req, res, next) => {
  try { res.json(await leads.markCampaign(org(req), req.user!.id, markCampaignSchema.parse(req.body))); } catch (err) { next(err); }
});

leadsRouter.get('/rules', async (req, res, next) => {
  try { res.json(await leads.getRules(org(req))); } catch (err) { next(err); }
});

leadsRouter.put('/rules', requireRole('admin'), async (req, res, next) => {
  try { res.json(await leads.saveRules(org(req), leadRulesSchema.parse(req.body))); } catch (err) { next(err); }
});

leadsRouter.get('/webhook', async (req, res, next) => {
  try { res.json({ url: webhookUrl(await leads.getWebhookToken(org(req))) }); } catch (err) { next(err); }
});

leadsRouter.post('/webhook/rotate', requireRole('admin'), async (req, res, next) => {
  try { res.json({ url: webhookUrl(await leads.getWebhookToken(org(req), true)) }); } catch (err) { next(err); }
});

leadsRouter.post('/', async (req, res, next) => {
  try { res.status(201).json(await leads.createManualLead(org(req), req.user!.id, createLeadSchema.parse(req.body))); } catch (err) { next(err); }
});

leadsRouter.get('/:id', async (req, res, next) => {
  try { res.json(await leads.getLead(org(req), String(req.params.id))); } catch (err) { next(err); }
});

leadsRouter.patch('/:id', async (req, res, next) => {
  try { res.json(await leads.updateLead(org(req), req.user!.id, String(req.params.id), updateLeadSchema.parse(req.body))); } catch (err) { next(err); }
});

leadsRouter.delete('/:id', async (req, res, next) => {
  try { await leads.deleteLead(org(req), String(req.params.id)); res.status(204).end(); } catch (err) { next(err); }
});

leadsRouter.post('/:id/notes', async (req, res, next) => {
  try { res.json(await leads.addNote(org(req), req.user!.id, String(req.params.id), noteSchema.parse(req.body).body)); } catch (err) { next(err); }
});

leadsRouter.post('/:id/convert', async (req, res, next) => {
  try { res.json(await leads.convertLead(org(req), req.user!.id, String(req.params.id), convertSchema.parse(req.body ?? {}))); } catch (err) { next(err); }
});

leadsRouter.post('/:id/qualify', async (req, res, next) => {
  try {
    await qualifyLead(String(req.params.id), { orgId: org(req), userId: req.user!.id });
    res.json(await leads.getLead(org(req), String(req.params.id)));
  } catch (err) { next(err); }
});

leadsRouter.post('/:id/whatsapp-reply', async (req, res, next) => {
  try {
    const lead = await leads.getLead(org(req), String(req.params.id));
    if (!lead.conversation_id) throw new AppError(400, 'This lead has no WhatsApp conversation');
    const { body } = whatsappReplySchema.parse(req.body);
    await replyToConversation(org(req), req.user!.id, lead.conversation_id, { body } as any);
    if (lead.status === 'new') await leads.updateLead(org(req), req.user!.id, lead.id, { status: 'contacted' });
    res.json(await leads.getLead(org(req), lead.id));
  } catch (err) { next(err); }
});

/** Public intake for ad platforms, social tools, Zapier/Make and custom website forms. */
export const leadsWebhookRouter = Router();
const WEBHOOK_PER_MINUTE = 120;

// IndiaMART's push API (each lead posted as it arrives). The pull every 5 minutes catches anything missed.
leadsWebhookRouter.post('/webhooks/lead-sources/:token', async (req, res, next) => {
  try {
    const created = await intake.receivePush(String(req.params.token), req.body);
    res.json({ CODE: 200, STATUS: 'SUCCESS', created });
  } catch (err) { next(err); }
});

leadsWebhookRouter.post('/webhooks/leads/:token', async (req, res, next) => {
  try {
    const orgId = await leads.orgForWebhookToken(String(req.params.token));
    if (!orgId) throw new AppError(404, 'Unknown lead webhook');
    const key = `leads:webhook:${orgId}:${Math.floor(Date.now() / 60_000)}`;
    const hits = await redis.incr(key).catch(() => 0);
    if (hits === 1) await redis.expire(key, 120).catch(() => undefined);
    if (hits > WEBHOOK_PER_MINUTE) throw new AppError(429, 'Too many leads in the last minute. Try again shortly.');
    const fields = mapWebhookPayload(req.body);
    if (!fields.name && !fields.email && !fields.phone) throw new AppError(400, 'Send at least a name, email or phone');
    const { id, created } = await leads.upsertLead(orgId, { ...fields, source: fields.source! });
    if (created) await queueIntake(id);
    else await leads.queueQualification(id);
    res.status(created ? 201 : 200).json({ id, created });
  } catch (err) { next(err); }
});
