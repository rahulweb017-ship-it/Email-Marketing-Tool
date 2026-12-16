import { Router } from 'express';
import { authenticate, checkTenantStatus, requireRole } from '../auth/auth.middleware.js';
import { approveRequestSchema, markPaidSchema, planRequestSchema, rejectRequestSchema, topupRequestSchema, trialSchema } from './billing.schema.js';
import * as billing from './billing.service.js';
import * as razorpay from './billing-razorpay.service.js';
import { logAudit } from '../super-admin/super-admin.service.js';

export const billingRouter = Router();
const org = (req: any) => req.user!.org_id as string;

/** Public: the pricing page and sign-up read the plans on sale. */
billingRouter.get('/plans', async (_req, res, next) => {
  try { res.json({ data: await billing.listPublicPlans() }); } catch (err) { next(err); }
});

/** Public: top-up packs (extra AI credits / calling minutes for the month). */
billingRouter.get('/topups', (_req, res) => {
  res.json({ data: billing.listTopupPacks() });
});

// Everything below is for a signed-in organization. A paused organization can still reach these.
billingRouter.use(authenticate, checkTenantStatus);

billingRouter.get('/', async (req, res, next) => {
  try { res.json(await billing.getBilling(org(req))); } catch (err) { next(err); }
});

billingRouter.post('/trial', requireRole('admin'), async (req, res, next) => {
  try { res.json(await billing.switchTrial(org(req), trialSchema.parse(req.body))); } catch (err) { next(err); }
});

billingRouter.post('/request', requireRole('admin'), async (req, res, next) => {
  try { res.status(201).json(await billing.createRequest(org(req), req.user!.id, planRequestSchema.parse(req.body))); } catch (err) { next(err); }
});

billingRouter.post('/free', requireRole('admin'), async (req, res, next) => {
  try { res.json(await billing.switchToFree(org(req))); } catch (err) { next(err); }
});

billingRouter.post('/topup', requireRole('admin'), async (req, res, next) => {
  try { res.status(201).json(await billing.createTopupRequest(org(req), req.user!.id, topupRequestSchema.parse(req.body))); } catch (err) { next(err); }
});

billingRouter.post('/request/:id/paid', requireRole('admin'), async (req, res, next) => {
  try { res.json(await billing.markRequestPaid(org(req), String(req.params.id), markPaidSchema.parse(req.body).payment_ref)); } catch (err) { next(err); }
});

billingRouter.post('/request/:id/cancel', requireRole('admin'), async (req, res, next) => {
  try { await billing.cancelRequest(org(req), String(req.params.id)); res.status(204).end(); } catch (err) { next(err); }
});

// Razorpay checkout ("Pay now")
billingRouter.post('/request/:id/razorpay', requireRole('admin'), async (req, res, next) => {
  try { res.json(await razorpay.startCheckout(org(req), req.user!.id, String(req.params.id))); } catch (err) { next(err); }
});
billingRouter.post('/razorpay/confirm', requireRole('admin'), async (req, res, next) => {
  try { res.json(await razorpay.confirmCheckout(org(req), req.body || {})); } catch (err) { next(err); }
});

/** Razorpay webhook for plan payments, mounted at the root: POST /webhooks/billing/razorpay */
export const billingWebhookRouter = Router();
billingWebhookRouter.post('/webhooks/billing/razorpay', async (req, res) => {
  try {
    await razorpay.handleWebhook((req as any).rawBody, req.header('x-razorpay-signature'), req.body);
    res.sendStatus(200);
  } catch (err: any) {
    const code = err?.statusCode;
    if (code === 401 || code === 404) { res.sendStatus(code); return; }
    console.error('[billing] Razorpay webhook failed:', err.message);
    res.sendStatus(500); // Razorpay retries
  }
});

/** Super-admin side, mounted under /api/v1/super-admin (requireSuperAdmin is applied there). */
export const billingAdminRouter = Router();

billingAdminRouter.get('/plan-requests', async (req, res, next) => {
  try {
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
    res.json({ data: await billing.listRequests(status), pending: await billing.pendingRequestCount() });
  } catch (err) { next(err); }
});

billingAdminRouter.post('/plan-requests/:id/approve', async (req, res, next) => {
  try {
    const r = await billing.approveRequest(req.user!.id, String(req.params.id), approveRequestSchema.parse(req.body ?? {}));
    await logAudit(req.user!.id, 'plan_request.approved', r!.org_id, { request_id: r!.id, plans: r!.plan_names, cycle: r!.cycle, amount: r!.amount, payment_ref: r!.payment_ref }, req.ip);
    res.json(r);
  } catch (err) { next(err); }
});

billingAdminRouter.post('/plan-requests/:id/reject', async (req, res, next) => {
  try {
    const r = await billing.rejectRequest(req.user!.id, String(req.params.id), rejectRequestSchema.parse(req.body).admin_note);
    await logAudit(req.user!.id, 'plan_request.rejected', r!.org_id, { request_id: r!.id, note: r!.admin_note }, req.ip);
    res.json(r);
  } catch (err) { next(err); }
});
