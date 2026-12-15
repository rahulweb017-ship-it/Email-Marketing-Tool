// Payment reminders: /api/v1/whatsapp/bills (mounted before the main WhatsApp router).
import { Router } from 'express';
import { authenticate, checkTenantStatus, requireFeature, requireModule, requireRole } from '../auth/auth.middleware.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { parsePagination, paginatedResponse } from '../../shared/utils/pagination.js';
import * as bills from './whatsapp-bills.service.js';

export const whatsappBillsRouter = Router();
whatsappBillsRouter.use(authenticate, checkTenantStatus, requireModule('whatsapp'), requireFeature('whatsapp'));

const org = (req: any) => req.user!.org_id as string;
const q = (req: any, k: string) => (typeof req.query[k] === 'string' && req.query[k] ? String(req.query[k]) : undefined);

whatsappBillsRouter.get('/', async (req, res, next) => {
  try {
    const pagination = parsePagination(req);
    const { data, total } = await bills.listBills(org(req), pagination, { status: q(req, 'status'), search: q(req, 'search') });
    res.json(paginatedResponse(data, total, pagination));
  } catch (err) { next(err); }
});
whatsappBillsRouter.get('/stats', async (req, res, next) => {
  try { res.json(await bills.billStats(org(req))); } catch (err) { next(err); }
});
whatsappBillsRouter.get('/settings', async (req, res, next) => {
  try { res.json(await bills.getBillSettings(org(req))); } catch (err) { next(err); }
});
whatsappBillsRouter.put('/settings', requireRole('admin'), async (req, res, next) => {
  try { res.json(await bills.saveBillSettings(org(req), req.body)); } catch (err) { next(err); }
});
whatsappBillsRouter.post('/import', async (req, res, next) => {
  try {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : null;
    if (!rows) throw new AppError(400, 'Send the bills as rows');
    res.json(await bills.importBills(org(req), req.user!.id, rows));
  } catch (err) { next(err); }
});
whatsappBillsRouter.post('/', async (req, res, next) => {
  try { await bills.addBill(org(req), req.user!.id, req.body || {}); res.status(201).json({ ok: true }); } catch (err) { next(err); }
});
whatsappBillsRouter.post('/:id/:action(paid|cancel|pause|resume|remind)', async (req, res, next) => {
  try { res.json(await bills.updateBill(org(req), String(req.params.id), (req.params as any).action)); } catch (err) { next(err); }
});
whatsappBillsRouter.delete('/:id', async (req, res, next) => {
  try { await bills.deleteBill(org(req), String(req.params.id)); res.json({ ok: true }); } catch (err) { next(err); }
});
