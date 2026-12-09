import { Router } from 'express';
import { authenticate, checkTenantStatus, requireFeature, requireModule, requireRole } from '../auth/auth.middleware.js';
import { parsePagination, paginatedResponse } from '../../shared/utils/pagination.js';
import {
  aiTestSchema, campaignSchema, composeSchema, createAccountSchema, createTemplateSchema, knowledgeSchema,
  replySchema, saveContactSchema, scheduleCampaignSchema, sendMessageSchema, teachSchema, testCampaignSchema,
  updateAccountSchema, updateCampaignSchema, updateConversationSchema, linkSchema, updateLinkSchema,
  botSchema, updateBotSchema, botSimulateSchema, storeSchema, updateStoreSchema, storeTestSchema,
  noteSchema, savedReplySchema, updateSavedReplySchema, paymentSettingsSchema, paymentLinkSchema,
} from './whatsapp.schema.js';
import * as team from './whatsapp-team.service.js';
import * as payments from './whatsapp-payments.service.js';
import * as stores from './whatsapp-stores.service.js';
import * as bots from './whatsapp-bots.service.js';
import type { BotFlow } from './whatsapp-bot.engine.js';
import * as links from './whatsapp-links.service.js';
import * as accounts from './whatsapp-accounts.service.js';
import * as messages from './whatsapp-messages.service.js';
import * as campaigns from './whatsapp-campaigns.service.js';
import * as stats from './whatsapp-stats.service.js';
import * as aiService from './whatsapp-ai.service.js';

export const whatsappRouter = Router();

whatsappRouter.use(authenticate, checkTenantStatus, requireFeature('whatsapp'), requireModule('whatsapp'));

const org = (req: any): string => req.user!.org_id!;

// ─── Team inbox ───

whatsappRouter.get('/team', async (req, res, next) => {
  try { res.json({ data: await team.listTeam(org(req)) }); } catch (err) { next(err); }
});

whatsappRouter.get('/conversations/:id/notes', async (req, res, next) => {
  try { res.json({ data: await team.listNotes(org(req), String(req.params.id)) }); } catch (err) { next(err); }
});

whatsappRouter.post('/conversations/:id/notes', async (req, res, next) => {
  try { res.status(201).json(await team.addNote(org(req), String(req.params.id), req.user!.id, noteSchema.parse(req.body).body)); } catch (err) { next(err); }
});

whatsappRouter.delete('/notes/:id', async (req, res, next) => {
  try { await team.deleteNote(org(req), String(req.params.id), req.user!); res.status(204).end(); } catch (err) { next(err); }
});

whatsappRouter.get('/saved-replies', async (req, res, next) => {
  try { res.json({ data: await team.listSavedReplies(org(req)) }); } catch (err) { next(err); }
});

whatsappRouter.post('/saved-replies', async (req, res, next) => {
  try { res.status(201).json(await team.createSavedReply(org(req), req.user!.id, savedReplySchema.parse(req.body))); } catch (err) { next(err); }
});

whatsappRouter.patch('/saved-replies/:id', async (req, res, next) => {
  try { res.json(await team.updateSavedReply(org(req), String(req.params.id), updateSavedReplySchema.parse(req.body))); } catch (err) { next(err); }
});

whatsappRouter.delete('/saved-replies/:id', async (req, res, next) => {
  try { await team.deleteSavedReply(org(req), String(req.params.id)); res.status(204).end(); } catch (err) { next(err); }
});

// ─── Payment links ───

whatsappRouter.get('/payments/settings', async (req, res, next) => {
  try { res.json(await payments.getPaymentSettings(org(req))); } catch (err) { next(err); }
});

whatsappRouter.put('/payments/settings', requireRole('admin'), async (req, res, next) => {
  try { res.json(await payments.savePaymentSettings(org(req), paymentSettingsSchema.parse(req.body))); } catch (err) { next(err); }
});

whatsappRouter.get('/payments', async (req, res, next) => {
  try {
    const pagination = parsePagination(req);
    const { data, total } = await payments.listPaymentLinks(org(req), pagination, {
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      conversation_id: typeof req.query.conversation_id === 'string' ? req.query.conversation_id : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
    });
    res.json(paginatedResponse(data, total, pagination));
  } catch (err) { next(err); }
});

whatsappRouter.get('/payments/stats', async (req, res, next) => {
  try { res.json(await payments.paymentStats(org(req))); } catch (err) { next(err); }
});

whatsappRouter.post('/payments', async (req, res, next) => {
  try { res.status(201).json(await payments.createPaymentLink(org(req), req.user!.id, paymentLinkSchema.parse(req.body))); } catch (err) { next(err); }
});

whatsappRouter.post('/payments/:id/mark-paid', async (req, res, next) => {
  try { res.json(await payments.markPaid(org(req), String(req.params.id), req.user!.id)); } catch (err) { next(err); }
});

whatsappRouter.post('/payments/:id/cancel', async (req, res, next) => {
  try { res.json(await payments.cancelLink(org(req), String(req.params.id), req.user!.id)); } catch (err) { next(err); }
});

whatsappRouter.post('/payments/:id/refresh', async (req, res, next) => {
  try { res.json(await payments.refreshLink(org(req), String(req.params.id))); } catch (err) { next(err); }
});

// ─── Shopify / WooCommerce stores ───

whatsappRouter.get('/stores', async (req, res, next) => {
  try { res.json({ data: await stores.listStores(org(req)) }); } catch (err) { next(err); }
});

whatsappRouter.post('/stores', requireRole('admin'), async (req, res, next) => {
  try { res.status(201).json(await stores.createStore(org(req), storeSchema.parse(req.body))); } catch (err) { next(err); }
});

whatsappRouter.patch('/stores/:id', requireRole('admin'), async (req, res, next) => {
  try { res.json(await stores.updateStore(org(req), String(req.params.id), updateStoreSchema.parse(req.body))); } catch (err) { next(err); }
});

whatsappRouter.delete('/stores/:id', requireRole('admin'), async (req, res, next) => {
  try { await stores.deleteStore(org(req), String(req.params.id)); res.status(204).end(); } catch (err) { next(err); }
});

whatsappRouter.get('/stores/:id/activity', async (req, res, next) => {
  try { res.json(await stores.storeActivity(org(req), String(req.params.id))); } catch (err) { next(err); }
});

whatsappRouter.post('/stores/:id/test', async (req, res, next) => {
  try { res.json(await stores.sendStoreTest(org(req), String(req.params.id), storeTestSchema.parse(req.body))); } catch (err) { next(err); }
});

// ─── Keyword replies and chatbots ───

whatsappRouter.get('/bots', async (req, res, next) => {
  try { res.json({ data: await bots.listBots(org(req)) }); } catch (err) { next(err); }
});

whatsappRouter.post('/bots/simulate', async (req, res, next) => {
  try {
    const input = botSimulateSchema.parse(req.body);
    res.json(bots.simulate(input.flow as BotFlow, input.state, input.text));
  } catch (err) { next(err); }
});

whatsappRouter.get('/bots/:id', async (req, res, next) => {
  try { res.json(await bots.getBot(org(req), String(req.params.id))); } catch (err) { next(err); }
});

whatsappRouter.post('/bots', async (req, res, next) => {
  try { res.status(201).json(await bots.createBot(org(req), botSchema.parse(req.body))); } catch (err) { next(err); }
});

whatsappRouter.patch('/bots/:id', async (req, res, next) => {
  try { res.json(await bots.updateBot(org(req), String(req.params.id), updateBotSchema.parse(req.body))); } catch (err) { next(err); }
});

whatsappRouter.delete('/bots/:id', async (req, res, next) => {
  try { await bots.deleteBot(org(req), String(req.params.id)); res.status(204).end(); } catch (err) { next(err); }
});

// ─── Click-to-WhatsApp links ───

whatsappRouter.get('/links', async (req, res, next) => {
  try { res.json({ data: await links.listLinks(org(req)) }); } catch (err) { next(err); }
});

whatsappRouter.post('/links', async (req, res, next) => {
  try { res.status(201).json(await links.createLink(org(req), linkSchema.parse(req.body))); } catch (err) { next(err); }
});

whatsappRouter.patch('/links/:id', async (req, res, next) => {
  try { res.json(await links.updateLink(org(req), String(req.params.id), updateLinkSchema.parse(req.body))); } catch (err) { next(err); }
});

whatsappRouter.delete('/links/:id', async (req, res, next) => {
  try { await links.deleteLink(org(req), String(req.params.id)); res.status(204).end(); } catch (err) { next(err); }
});

// ─── Accounts ───

whatsappRouter.get('/accounts', async (req, res, next) => {
  try { res.json({ data: await accounts.listAccounts(org(req)) }); } catch (err) { next(err); }
});

whatsappRouter.post('/accounts', requireRole('admin'), async (req, res, next) => {
  try {
    const input = createAccountSchema.parse(req.body);
    res.status(201).json(await accounts.createAccount(org(req), req.user!.id, input));
  } catch (err) { next(err); }
});

whatsappRouter.get('/accounts/:id', async (req, res, next) => {
  try { res.json(await accounts.getAccount(org(req), String(req.params.id))); } catch (err) { next(err); }
});

whatsappRouter.patch('/accounts/:id', requireRole('admin'), async (req, res, next) => {
  try {
    const input = updateAccountSchema.parse(req.body);
    res.json(await accounts.updateAccount(org(req), String(req.params.id), input));
  } catch (err) { next(err); }
});

whatsappRouter.delete('/accounts/:id', requireRole('admin'), async (req, res, next) => {
  try { await accounts.deleteAccount(org(req), String(req.params.id)); res.status(204).end(); } catch (err) { next(err); }
});

whatsappRouter.get('/accounts/:id/qr', async (req, res, next) => {
  try { res.json(await accounts.getQr(org(req), String(req.params.id))); } catch (err) { next(err); }
});

whatsappRouter.post('/accounts/:id/connect', requireRole('admin'), async (req, res, next) => {
  try { res.json(await accounts.connectAccount(org(req), String(req.params.id))); } catch (err) { next(err); }
});

whatsappRouter.post('/accounts/:id/logout', requireRole('admin'), async (req, res, next) => {
  try { res.json(await accounts.logoutAccount(org(req), String(req.params.id))); } catch (err) { next(err); }
});

// ─── Templates ───

whatsappRouter.get('/templates', async (req, res, next) => {
  try { res.json({ data: await accounts.listTemplates(org(req), req.query.account_id as string | undefined) }); } catch (err) { next(err); }
});

whatsappRouter.post('/templates', async (req, res, next) => {
  try {
    const input = createTemplateSchema.parse(req.body);
    res.status(201).json(await accounts.createTemplate(org(req), input));
  } catch (err) { next(err); }
});

whatsappRouter.post('/accounts/:id/templates/sync', async (req, res, next) => {
  try { res.json(await accounts.syncTemplates(org(req), String(req.params.id))); } catch (err) { next(err); }
});

whatsappRouter.delete('/templates/:id', async (req, res, next) => {
  try { await accounts.deleteTemplate(org(req), String(req.params.id)); res.status(204).end(); } catch (err) { next(err); }
});

// ─── Single send ───

whatsappRouter.post('/messages', async (req, res, next) => {
  try {
    const input = sendMessageSchema.parse(req.body);
    res.status(202).json(await messages.sendSingle(org(req), req.user!.id, input));
  } catch (err) { next(err); }
});

whatsappRouter.get('/contacts/:contactId/activity', async (req, res, next) => {
  try { res.json({ data: await messages.getContactWhatsAppActivity(org(req), String(req.params.contactId)) }); } catch (err) { next(err); }
});

// ─── Inbox ───

whatsappRouter.get('/conversations', async (req, res, next) => {
  try {
    const pagination = parsePagination(req);
    const { data, total } = await messages.listConversations(org(req), pagination, {
      account_id: req.query.account_id as string | undefined,
      status: req.query.status as string | undefined,
      unread: req.query.unread === 'true',
      search: req.query.search as string | undefined,
      intent: typeof req.query.intent === 'string' ? req.query.intent : undefined,
      hot: req.query.hot === 'true',
      assigned: typeof req.query.assigned === 'string' ? req.query.assigned : undefined,
      userId: req.user!.id,
    });
    res.json(paginatedResponse(data, total, pagination));
  } catch (err) { next(err); }
});

whatsappRouter.get('/conversations/:id', async (req, res, next) => {
  try { res.json(await messages.getConversation(org(req), String(req.params.id))); } catch (err) { next(err); }
});

whatsappRouter.get('/conversations/:id/messages', async (req, res, next) => {
  try {
    const data = await messages.getConversationMessages(org(req), String(req.params.id), {
      before: req.query.before as string | undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.json({ data });
  } catch (err) { next(err); }
});

whatsappRouter.post('/conversations/:id/reply', async (req, res, next) => {
  try {
    const input = replySchema.parse(req.body);
    res.status(202).json(await messages.replyToConversation(org(req), req.user!.id, String(req.params.id), input));
  } catch (err) { next(err); }
});

whatsappRouter.patch('/conversations/:id', async (req, res, next) => {
  try {
    const input = updateConversationSchema.parse(req.body);
    res.json(await messages.updateConversation(org(req), String(req.params.id), input, req.user!.id));
  } catch (err) { next(err); }
});

whatsappRouter.post('/conversations/:id/save-contact', async (req, res, next) => {
  try {
    const input = saveContactSchema.parse(req.body);
    res.json(await messages.saveConversationContact(org(req), String(req.params.id), input));
  } catch (err) { next(err); }
});

whatsappRouter.post('/conversations/:id/suggest', requireFeature('whatsapp_ai'), async (req, res, next) => {
  try { res.json(await aiService.suggestReplies(org(req), String(req.params.id))); } catch (err) { next(err); }
});

// ─── Campaigns ───

whatsappRouter.get('/campaigns', async (req, res, next) => {
  try {
    const pagination = parsePagination(req);
    const { data, total } = await campaigns.listCampaigns(org(req), pagination, {
      state: req.query.state as string | undefined,
      search: req.query.search as string | undefined,
    });
    res.json(paginatedResponse(data, total, pagination));
  } catch (err) { next(err); }
});

whatsappRouter.post('/campaigns', async (req, res, next) => {
  try {
    const input = campaignSchema.parse(req.body);
    res.status(201).json(await campaigns.createCampaign(org(req), req.user!.id, input));
  } catch (err) { next(err); }
});

whatsappRouter.post('/campaigns/preview-message', async (req, res, next) => {
  try { res.json(await campaigns.previewMessage(org(req), req.body)); } catch (err) { next(err); }
});

whatsappRouter.get('/campaigns/:id', async (req, res, next) => {
  try { res.json(await campaigns.getCampaign(org(req), String(req.params.id))); } catch (err) { next(err); }
});

whatsappRouter.patch('/campaigns/:id', async (req, res, next) => {
  try {
    const input = updateCampaignSchema.parse(req.body);
    res.json(await campaigns.updateCampaign(org(req), String(req.params.id), input));
  } catch (err) { next(err); }
});

whatsappRouter.delete('/campaigns/:id', async (req, res, next) => {
  try { await campaigns.deleteCampaign(org(req), String(req.params.id)); res.status(204).end(); } catch (err) { next(err); }
});

whatsappRouter.get('/campaigns/:id/audience', async (req, res, next) => {
  try { res.json(await campaigns.previewAudience(org(req), String(req.params.id))); } catch (err) { next(err); }
});

// Look up which audience numbers are on WhatsApp before sending (QR-linked numbers only)
whatsappRouter.post('/campaigns/:id/check-numbers', async (req, res, next) => {
  try { res.json(await campaigns.startNumberCheck(org(req), String(req.params.id))); } catch (err) { next(err); }
});

whatsappRouter.get('/campaigns/:id/check-numbers', async (req, res, next) => {
  try {
    await campaigns.getCampaign(org(req), String(req.params.id));
    res.json(await campaigns.getNumberCheck(String(req.params.id)));
  } catch (err) { next(err); }
});

whatsappRouter.post('/campaigns/:id/schedule', async (req, res, next) => {
  try {
    const input = scheduleCampaignSchema.parse(req.body);
    res.json(await campaigns.scheduleCampaign(org(req), String(req.params.id), input.schedule_at));
  } catch (err) { next(err); }
});

whatsappRouter.post('/campaigns/:id/pause', async (req, res, next) => {
  try { res.json(await campaigns.pauseCampaign(org(req), String(req.params.id))); } catch (err) { next(err); }
});

whatsappRouter.post('/campaigns/:id/resume', async (req, res, next) => {
  try { res.json(await campaigns.resumeCampaign(org(req), String(req.params.id))); } catch (err) { next(err); }
});

whatsappRouter.post('/campaigns/:id/cancel', async (req, res, next) => {
  try { res.json(await campaigns.cancelCampaign(org(req), String(req.params.id))); } catch (err) { next(err); }
});

whatsappRouter.post('/campaigns/:id/test', async (req, res, next) => {
  try {
    const input = testCampaignSchema.parse(req.body);
    res.json(await campaigns.testCampaign(org(req), req.user!.id, String(req.params.id), input.phones));
  } catch (err) { next(err); }
});

whatsappRouter.get('/campaigns/:id/stats', async (req, res, next) => {
  try { res.json(await stats.getCampaignStats(org(req), String(req.params.id))); } catch (err) { next(err); }
});

whatsappRouter.get('/campaigns/:id/messages', async (req, res, next) => {
  try {
    const pagination = parsePagination(req);
    const { data, total } = await campaigns.getCampaignMessages(org(req), String(req.params.id), pagination, req.query.status as string | undefined, req.query.engaged as string | undefined);
    res.json(paginatedResponse(data, total, pagination));
  } catch (err) { next(err); }
});

// ─── Dashboard stats ───

const days = (req: any) => Math.min(365, Math.max(1, Number(req.query.days) || 30));

whatsappRouter.get('/stats/overview', async (req, res, next) => {
  try { res.json(await stats.getOverview(org(req), days(req))); } catch (err) { next(err); }
});

whatsappRouter.get('/stats/daily', async (req, res, next) => {
  try { res.json({ data: await stats.getDaily(org(req), days(req)) }); } catch (err) { next(err); }
});

whatsappRouter.get('/stats/accounts', async (req, res, next) => {
  try { res.json({ data: await stats.getAccountHealth(org(req)) }); } catch (err) { next(err); }
});

// ─── AI ───

whatsappRouter.post('/ai/compose', requireFeature('whatsapp_ai'), async (req, res, next) => {
  try {
    const input = composeSchema.parse(req.body);
    res.json(await aiService.composeMessage(org(req), input));
  } catch (err) { next(err); }
});

whatsappRouter.post('/ai/test', requireFeature('whatsapp_ai'), async (req, res, next) => {
  try {
    const input = aiTestSchema.parse(req.body);
    res.json(await aiService.testBot(org(req), input.account_id, input.messages));
  } catch (err) { next(err); }
});

whatsappRouter.post('/ai/teach', requireFeature('whatsapp_ai'), async (req, res, next) => {
  try {
    const input = teachSchema.parse(req.body);
    res.status(201).json(await aiService.teachFromMessage(org(req), input.message_id, input.question));
  } catch (err) { next(err); }
});

whatsappRouter.get('/ai/knowledge', async (req, res, next) => {
  try { res.json({ data: await aiService.listKnowledge(org(req)) }); } catch (err) { next(err); }
});

whatsappRouter.post('/ai/knowledge', async (req, res, next) => {
  try {
    const input = knowledgeSchema.parse(req.body);
    res.status(201).json(await aiService.createKnowledge(org(req), input));
  } catch (err) { next(err); }
});

whatsappRouter.patch('/ai/knowledge/:id', async (req, res, next) => {
  try {
    const input = knowledgeSchema.partial().parse(req.body);
    res.json(await aiService.updateKnowledge(org(req), String(req.params.id), input));
  } catch (err) { next(err); }
});

whatsappRouter.delete('/ai/knowledge/:id', async (req, res, next) => {
  try { await aiService.deleteKnowledge(org(req), String(req.params.id)); res.status(204).end(); } catch (err) { next(err); }
});
