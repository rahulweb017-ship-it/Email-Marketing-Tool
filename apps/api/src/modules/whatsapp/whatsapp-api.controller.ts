import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { db } from '../../config/database.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { toE164 } from '../../shared/utils/phone.js';
import { validateApiKey } from '../api-keys/api-key.service.js';
import { checkTenantStatus, requireFeature } from '../auth/auth.middleware.js';
import { checkWhatsAppLimit } from '../usage/usage.service.js';
import { queueOutbound } from './whatsapp-messages.service.js';

/**
 * WhatsApp sending API (Pro / Enterprise: plan feature `whatsapp_api`), for a customer's own
 * website, app or CRM. Authenticated with an API key (`Authorization: Bearer sk-…`) that has the
 * `whatsapp:send` scope. Messages are queued like any other (`sent_by='api'`), so the number's
 * pacing, daily cap and quiet hours apply, opted-out people are skipped, and on a Meta number a
 * free-form message needs the customer to have written in the last 24 hours (else use a template).
 */
export const whatsappApiRouter = Router();

async function apiKeyOnly(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization || '';
    const key = header.startsWith('Bearer ') ? header.slice(7).trim() : String(req.headers['x-api-key'] || '');
    const record = key ? await validateApiKey(key) : null;
    if (!record) return next(new AppError(401, 'Invalid or expired API key'));
    if (!record.scopes?.includes('whatsapp:send')) return next(new AppError(403, 'This API key does not have the whatsapp:send permission'));
    req.user = { id: record.id, org_id: record.org_id, role: 'api_key', is_super_admin: false };
    next();
  } catch (err) { next(err); }
}

whatsappApiRouter.use(apiKeyOnly, checkTenantStatus, requireFeature('whatsapp'), requireFeature('whatsapp_api'));

const org = (req: Request) => req.user!.org_id as string;

const sendSchema = z.object({
  /** Phone number; Indian numbers may be given without +91. */
  to: z.string().trim().min(6).max(30),
  /** Which WhatsApp number sends it; default: the first connected one. */
  account_id: z.string().uuid().optional(),
  text: z.string().max(4096).optional(),
  media: z.object({
    type: z.enum(['image', 'video', 'audio', 'document']),
    url: z.string().url().max(2000),
    filename: z.string().max(200).optional(),
  }).optional(),
  /** Template by id or by name (a Meta template must be approved). */
  template_id: z.string().uuid().optional(),
  template_name: z.string().max(200).optional(),
  /** Template variables: {"1": "Priya", "2": "ORD-123"} */
  variables: z.record(z.string().max(1000)).optional(),
  /** Up to 3 reply buttons on a free-form message. */
  buttons: z.array(z.string().max(20)).max(3).optional(),
}).refine((v) => v.text || v.media || v.template_id || v.template_name, { message: 'Give text, media or a template' });

const shapeMessage = (m: any) => ({
  id: m.id,
  to: m.phone_e164,
  account_id: m.account_id,
  status: m.status,
  type: m.type,
  error: m.error || null,
  created_at: m.created_at,
  sent_at: m.sent_at ?? null,
  delivered_at: m.delivered_at ?? null,
  read_at: m.read_at ?? null,
});

/** POST /api/v1/whatsapp-api/messages: queue one message. */
whatsappApiRouter.post('/messages', async (req, res, next) => {
  try {
    const input = sendSchema.parse(req.body);
    const orgId = org(req);
    const phone = toE164(input.to, 'IN');
    if (!phone) throw new AppError(400, 'Enter a valid mobile number, e.g. +919876543210');

    const accounts = db('whatsapp_accounts').where({ org_id: orgId });
    const account = input.account_id
      ? await accounts.where('id', input.account_id).first()
      : await accounts.where('status', 'connected').orderBy('created_at', 'asc').first();
    if (!account) throw new AppError(input.account_id ? 404 : 400, input.account_id ? 'WhatsApp number not found' : 'No connected WhatsApp number');
    if (account.status !== 'connected') throw new AppError(400, `WhatsApp number "${account.name}" is ${String(account.status).replace('_', ' ')}`);

    let templateId = input.template_id;
    if (!templateId && input.template_name) {
      const t = await db('whatsapp_templates').where({ org_id: orgId, name: input.template_name })
        .orderByRaw(`CASE status WHEN 'APPROVED' THEN 0 ELSE 1 END`).first('id');
      if (!t) throw new AppError(404, `Template "${input.template_name}" not found`);
      templateId = t.id;
    }

    await checkWhatsAppLimit(orgId, 1);
    const contact = await db('contacts').where({ org_id: orgId, phone_e164: phone }).first() || null;
    const message = await queueOutbound({
      orgId, account, phoneE164: phone, contact,
      body: input.text, media: input.media, templateId, variableMapping: input.variables, buttons: input.buttons,
      sentBy: 'api',
    });
    res.status(202).json(shapeMessage(message));
  } catch (err) { next(err); }
});

/** GET /api/v1/whatsapp-api/messages/:id: status of a message sent through the API. */
whatsappApiRouter.get('/messages/:id', async (req, res, next) => {
  try {
    const id = z.string().uuid().safeParse(req.params.id);
    if (!id.success) throw new AppError(404, 'Message not found');
    const m = await db('whatsapp_messages').where({ id: id.data, org_id: org(req) }).first();
    if (!m) throw new AppError(404, 'Message not found');
    res.json(shapeMessage(m));
  } catch (err) { next(err); }
});

/** GET /api/v1/whatsapp-api/accounts: the organization's WhatsApp numbers. */
whatsappApiRouter.get('/accounts', async (req, res, next) => {
  try {
    const rows = await db('whatsapp_accounts').where({ org_id: org(req) }).orderBy('created_at', 'asc')
      .select('id', 'name', 'phone_e164', 'provider', 'status');
    res.json({ data: rows });
  } catch (err) { next(err); }
});

/** GET /api/v1/whatsapp-api/templates: templates that can be sent. */
whatsappApiRouter.get('/templates', async (req, res, next) => {
  try {
    const rows = await db('whatsapp_templates').where({ org_id: org(req) })
      .where((q) => q.whereNot('source', 'meta').orWhere('status', 'APPROVED'))
      .orderBy('name').select('id', 'name', 'language', 'source', 'status', 'body');
    res.json({ data: rows });
  } catch (err) { next(err); }
});
