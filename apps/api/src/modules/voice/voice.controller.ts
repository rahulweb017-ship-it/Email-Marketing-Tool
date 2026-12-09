import { Router } from 'express';
import { authenticate, checkTenantStatus, requireFeature, requireRole, requireModule } from '../auth/auth.middleware.js';
import { parsePagination, paginatedResponse } from '../../shared/utils/pagination.js';
import {
  agentSchema, browserTestSchema, campaignSchema, createAccountSchema, numberSchema, previewVoiceSchema, startCallSchema,
  startCampaignSchema, updateAgentSchema, updateCampaignSchema, updateNumberSchema,
} from './voice.schema.js';
import * as numbers from './voice-numbers.service.js';
import * as agents from './voice-agents.service.js';
import * as calls from './voice-calls.service.js';
import * as campaigns from './voice-campaigns.service.js';
import { SUGGESTED_VOICES } from './speech/sarvam.js';
import { CALL_OUTCOMES, CALL_STATUSES, VOICE_LANGUAGES } from './voice.utils.js';
import { VOICE_PROVIDERS } from './providers/index.js';

export const voiceRouter = Router();

voiceRouter.use(authenticate, checkTenantStatus, requireFeature('voice'), requireModule('voice'));

const org = (req: any): string => req.user!.org_id!;
const id = (req: any): string => String(req.params.id);

// ─── Overview & reference data ───

voiceRouter.get('/overview', async (req, res, next) => {
  try { res.json(await calls.overview(org(req), Math.min(365, parseInt(String(req.query.days || '30'), 10) || 30))); } catch (err) { next(err); }
});

voiceRouter.get('/meta', (_req, res) => {
  res.json({ languages: VOICE_LANGUAGES, voices: SUGGESTED_VOICES, providers: VOICE_PROVIDERS, outcomes: CALL_OUTCOMES, statuses: CALL_STATUSES });
});

// ─── Telephony accounts ───

voiceRouter.get('/accounts', async (req, res, next) => {
  try { res.json({ data: await numbers.listAccounts(org(req)) }); } catch (err) { next(err); }
});

voiceRouter.post('/accounts', requireRole('admin'), async (req, res, next) => {
  try { res.status(201).json(await numbers.createAccount(org(req), req.user!.id, createAccountSchema.parse(req.body))); } catch (err) { next(err); }
});

voiceRouter.delete('/accounts/:id', requireRole('admin'), async (req, res, next) => {
  try { await numbers.deleteAccount(org(req), id(req)); res.status(204).end(); } catch (err) { next(err); }
});

// ─── Numbers ───

voiceRouter.get('/numbers', async (req, res, next) => {
  try { res.json({ data: await numbers.listNumbers(org(req)) }); } catch (err) { next(err); }
});

voiceRouter.post('/numbers', requireRole('admin'), async (req, res, next) => {
  try { res.status(201).json(await numbers.createNumber(org(req), numberSchema.parse(req.body))); } catch (err) { next(err); }
});

voiceRouter.patch('/numbers/:id', requireRole('admin'), async (req, res, next) => {
  try { res.json(await numbers.updateNumber(org(req), id(req), updateNumberSchema.parse(req.body))); } catch (err) { next(err); }
});

voiceRouter.delete('/numbers/:id', requireRole('admin'), async (req, res, next) => {
  try { await numbers.deleteNumber(org(req), id(req)); res.status(204).end(); } catch (err) { next(err); }
});

// ─── Agents ───

voiceRouter.get('/agents', async (req, res, next) => {
  try { res.json({ data: await agents.listAgents(org(req)) }); } catch (err) { next(err); }
});

voiceRouter.post('/agents', async (req, res, next) => {
  try { res.status(201).json(await agents.createAgent(org(req), req.user!.id, agentSchema.parse(req.body))); } catch (err) { next(err); }
});

voiceRouter.get('/agents/:id', async (req, res, next) => {
  try { res.json(await agents.getAgent(org(req), id(req))); } catch (err) { next(err); }
});

voiceRouter.patch('/agents/:id', async (req, res, next) => {
  try { res.json(await agents.updateAgent(org(req), id(req), updateAgentSchema.parse(req.body))); } catch (err) { next(err); }
});

voiceRouter.delete('/agents/:id', async (req, res, next) => {
  try { await agents.deleteAgent(org(req), id(req)); res.status(204).end(); } catch (err) { next(err); }
});

// Talk to the agent through the browser mic (returns the gateway WebSocket path to connect to)
voiceRouter.post('/agents/:id/browser-test', async (req, res, next) => {
  try {
    const { phone } = browserTestSchema.parse(req.body || {});
    res.status(201).json(await calls.startBrowserTest(org(req), req.user!.id, id(req), phone));
  } catch (err) { next(err); }
});

voiceRouter.post('/voices/preview', async (req, res, next) => {
  try {
    const audio = await agents.voicePreview(previewVoiceSchema.parse(req.body));
    res.type('audio/wav').send(audio);
  } catch (err) { next(err); }
});

// ─── Calls ───

voiceRouter.get('/calls', async (req, res, next) => {
  try {
    const pagination = parsePagination(req);
    const q = (k: string) => (req.query[k] ? String(req.query[k]) : undefined);
    const { data, total } = await calls.listCalls(org(req), pagination, {
      status: q('status'), outcome: q('outcome'), direction: q('direction'), campaign_id: q('campaign_id'),
      agent_id: q('agent_id'), contact_id: q('contact_id'), search: q('search'),
    });
    res.json(paginatedResponse(data, total, pagination));
  } catch (err) { next(err); }
});

voiceRouter.post('/calls', async (req, res, next) => {
  try {
    const input = startCallSchema.parse(req.body);
    res.status(201).json(await calls.queueCall({
      orgId: org(req), agentId: input.agent_id, numberId: input.number_id, to: input.to, contactId: input.contact_id,
      source: 'manual', userId: req.user!.id,
    }));
  } catch (err) { next(err); }
});

voiceRouter.get('/calls/:id', async (req, res, next) => {
  try { res.json(await calls.getCall(org(req), id(req))); } catch (err) { next(err); }
});

voiceRouter.post('/calls/:id/hangup', async (req, res, next) => {
  try { res.json(await calls.hangupCall(org(req), id(req))); } catch (err) { next(err); }
});

// ─── Campaigns ───

voiceRouter.get('/campaigns', async (req, res, next) => {
  try {
    const pagination = parsePagination(req);
    const { data, total } = await campaigns.listCampaigns(org(req), pagination, {
      state: req.query.state ? String(req.query.state) : undefined, search: req.query.search ? String(req.query.search) : undefined,
    });
    res.json(paginatedResponse(data, total, pagination));
  } catch (err) { next(err); }
});

voiceRouter.post('/campaigns', async (req, res, next) => {
  try { res.status(201).json(await campaigns.createCampaign(org(req), req.user!.id, campaignSchema.parse(req.body))); } catch (err) { next(err); }
});

voiceRouter.get('/campaigns/:id', async (req, res, next) => {
  try { res.json(await campaigns.getCampaign(org(req), id(req))); } catch (err) { next(err); }
});

voiceRouter.patch('/campaigns/:id', async (req, res, next) => {
  try { res.json(await campaigns.updateCampaign(org(req), id(req), updateCampaignSchema.parse(req.body))); } catch (err) { next(err); }
});

voiceRouter.delete('/campaigns/:id', async (req, res, next) => {
  try { await campaigns.deleteCampaign(org(req), id(req)); res.status(204).end(); } catch (err) { next(err); }
});

voiceRouter.get('/campaigns/:id/preview', async (req, res, next) => {
  try { res.json(await campaigns.previewAudience(org(req), id(req))); } catch (err) { next(err); }
});

voiceRouter.post('/campaigns/:id/start', async (req, res, next) => {
  try {
    const { schedule_at } = startCampaignSchema.parse(req.body || {});
    res.json(await campaigns.startCampaign(org(req), id(req), schedule_at));
  } catch (err) { next(err); }
});

for (const action of ['pause', 'resume', 'cancel'] as const) {
  voiceRouter.post(`/campaigns/:id/${action}`, async (req, res, next) => {
    try {
      const fn = { pause: campaigns.pauseCampaign, resume: campaigns.resumeCampaign, cancel: campaigns.cancelCampaign }[action];
      res.json(await fn(org(req), id(req)));
    } catch (err) { next(err); }
  });
}
