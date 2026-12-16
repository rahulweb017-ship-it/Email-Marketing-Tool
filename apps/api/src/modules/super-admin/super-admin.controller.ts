import { billingAdminRouter } from '../billing/billing.controller.js';
import { blogAdminRouter } from '../blog/blog.controller.js';
import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import { authenticate, requireSuperAdmin } from '../auth/auth.middleware.js';
import * as superAdminService from './super-admin.service.js';
import * as authService from '../auth/auth.service.js';
import {
  createTenantSchema,
  updateTenantSchema,
  updateTenantStatusSchema,
  createPlanSchema,
  updatePlanSchema,
  resetUserPasswordSchema,
  updateUserStatusSchema,
} from './super-admin.schema.js';
import { parsePagination, paginatedResponse } from '../../shared/utils/pagination.js';
import * as senderHealth from '../sending/sender-health.service.js';
import * as rzp from '../billing/billing-razorpay.service.js';

export const superAdminRouter = Router();

// All routes require super admin auth
superAdminRouter.use(authenticate, requireSuperAdmin);
superAdminRouter.use(billingAdminRouter);
superAdminRouter.use('/blog', blogAdminRouter);

// ============================================================
// DASHBOARD
// ============================================================
superAdminRouter.get('/dashboard', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const stats = await superAdminService.getDashboardStats();
    res.json(stats);
  } catch (err) {
    next(err);
  }
});

// ============================================================
// SENDER HEALTH (bounce / complaint / block rates, paused accounts, new-account review)
// ============================================================
superAdminRouter.get('/sender-health', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : 'open';
    const [accounts, alerts, open] = await Promise.all([
      senderHealth.healthOverview(),
      senderHealth.listAlerts(status || undefined),
      senderHealth.openAlertCount(),
    ]);
    res.json({ accounts, alerts, open });
  } catch (err) { next(err); }
});

superAdminRouter.get('/payment-settings', async (_req: Request, res: Response, next: NextFunction) => {
  try { res.json(await rzp.getRazorpaySettings()); } catch (err) { next(err); }
});

superAdminRouter.put('/payment-settings', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const saved = await rzp.saveRazorpaySettings(req.user!.id, req.body || {});
    await superAdminService.logAudit(req.user!.id, 'payment_settings.update', null, { key_id: saved.key_id, live: saved.live }, req.ip);
    res.json(saved);
  } catch (err) { next(err); }
});

superAdminRouter.get('/sender-health/count', async (_req: Request, res: Response, next: NextFunction) => {
  try { res.json({ open: await senderHealth.openAlertCount() }); } catch (err) { next(err); }
});

superAdminRouter.post('/sender-health/alerts/:id/dismiss', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await senderHealth.closeAlert(String(req.params.id), req.user!.id);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

superAdminRouter.post('/sender-health/:orgId/pause', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const reason = String(req.body?.reason || '').trim().slice(0, 300) || 'Paused by our team';
    await senderHealth.holdOrg(String(req.params.orgId), reason, req.user!.id);
    await superAdminService.logAudit(req.user!.id, 'tenant.email_paused', String(req.params.orgId), { reason }, req.ip);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

superAdminRouter.post('/sender-health/:orgId/resume', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await senderHealth.releaseOrg(String(req.params.orgId), req.user!.id);
    await superAdminService.logAudit(req.user!.id, 'tenant.email_resumed', String(req.params.orgId), {}, req.ip);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

superAdminRouter.post('/sender-health/:orgId/trust', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await senderHealth.trustOrg(String(req.params.orgId), req.user!.id);
    await superAdminService.logAudit(req.user!.id, 'tenant.email_trusted', String(req.params.orgId), {}, req.ip);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// ============================================================
// TENANT MANAGEMENT
// ============================================================
superAdminRouter.get('/tenants', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const pagination = parsePagination(req);
    const filters = {
      status: req.query.status as string | undefined,
      plan_id: req.query.plan_id as string | undefined,
      search: req.query.search as string | undefined,
    };
    const { data, total } = await superAdminService.listTenants(pagination, filters);
    res.json(paginatedResponse(data, total, pagination));
  } catch (err) {
    next(err);
  }
});

superAdminRouter.get('/tenants/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const tenant = await superAdminService.getTenant(req.params.id);
    res.json(tenant);
  } catch (err) {
    next(err);
  }
});

superAdminRouter.post('/tenants', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = createTenantSchema.parse(req.body);
    const result = await superAdminService.createTenant(input);

    await superAdminService.logAudit(
      req.user!.id, 'tenant.created', result.id,
      { org_name: input.org_name, admin_email: input.admin_email },
      req.ip,
    );

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

superAdminRouter.patch('/tenants/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = updateTenantSchema.parse(req.body);
    const result = await superAdminService.updateTenant(req.params.id, input);

    await superAdminService.logAudit(
      req.user!.id, 'tenant.updated', req.params.id,
      { changes: input },
      req.ip,
    );

    res.json(result);
  } catch (err) {
    next(err);
  }
});

superAdminRouter.patch('/tenants/:id/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = updateTenantStatusSchema.parse(req.body);
    const result = await superAdminService.updateTenantStatus(req.params.id, input);

    await superAdminService.logAudit(
      req.user!.id, `tenant.${input.status}`, req.params.id,
      { status: input.status, reason: input.reason },
      req.ip,
    );

    res.json(result);
  } catch (err) {
    next(err);
  }
});

superAdminRouter.get('/tenants/:id/users', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const users = await superAdminService.listTenantUsers(req.params.id);
    res.json({ data: users });
  } catch (err) {
    next(err);
  }
});

superAdminRouter.get('/tenants/:id/usage', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const usage = await superAdminService.getTenantUsageHistory(req.params.id);
    res.json({ data: usage });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// TENANT USER MANAGEMENT
// ============================================================
superAdminRouter.post('/tenants/:id/users/:userId/reset-password', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = resetUserPasswordSchema.parse(req.body);
    const result = await superAdminService.resetTenantUserPassword(req.params.id, req.params.userId, input);

    await superAdminService.logAudit(
      req.user!.id, 'user.password_reset', req.params.id,
      { target_user_id: req.params.userId },
      req.ip,
    );

    res.json(result);
  } catch (err) {
    next(err);
  }
});

superAdminRouter.patch('/tenants/:id/users/:userId/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = updateUserStatusSchema.parse(req.body);
    const result = await superAdminService.updateTenantUserStatus(req.params.id, req.params.userId, input);

    await superAdminService.logAudit(
      req.user!.id, input.is_active ? 'user.activated' : 'user.deactivated', req.params.id,
      { target_user_id: req.params.userId },
      req.ip,
    );

    res.json(result);
  } catch (err) {
    next(err);
  }
});

// ============================================================
// TENANT DELETION
// ============================================================
superAdminRouter.delete('/tenants/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await superAdminService.deleteTenant(req.params.id);

    await superAdminService.logAudit(
      req.user!.id, 'tenant.deleted', null,
      { deleted_org_id: req.params.id },
      req.ip,
    );

    res.json({ message: 'Tenant deleted' });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// IMPERSONATION
// ============================================================
superAdminRouter.post('/tenants/:id/impersonate', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await authService.impersonate(req.user!.id, req.params.id);

    await superAdminService.logAudit(
      req.user!.id, 'tenant.impersonated', req.params.id,
      { target_user_id: result.user.id, target_email: result.user.email },
      req.ip,
    );

    res.json(result);
  } catch (err) {
    next(err);
  }
});

// ============================================================
// PLAN MANAGEMENT
// ============================================================
superAdminRouter.get('/plans', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const plans = await superAdminService.listPlans();
    res.json({ data: plans });
  } catch (err) {
    next(err);
  }
});

superAdminRouter.post('/plans', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = createPlanSchema.parse(req.body);
    const plan = await superAdminService.createPlan(input);

    await superAdminService.logAudit(
      req.user!.id, 'plan.created', null,
      { plan_name: input.name },
      req.ip,
    );

    res.status(201).json(plan);
  } catch (err) {
    next(err);
  }
});

superAdminRouter.patch('/plans/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = updatePlanSchema.parse(req.body);
    const plan = await superAdminService.updatePlan(req.params.id, input);

    await superAdminService.logAudit(
      req.user!.id, 'plan.updated', null,
      { plan_id: req.params.id, changes: input },
      req.ip,
    );

    res.json(plan);
  } catch (err) {
    next(err);
  }
});

superAdminRouter.delete('/plans/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await superAdminService.deletePlan(req.params.id);

    await superAdminService.logAudit(
      req.user!.id, 'plan.deleted', null,
      { plan_id: req.params.id },
      req.ip,
    );

    res.json({ message: 'Plan deleted' });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// AUDIT LOGS
// ============================================================
superAdminRouter.get('/audit-logs', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const pagination = parsePagination(req);
    const { data, total } = await superAdminService.listAuditLogs(pagination);
    res.json(paginatedResponse(data, total, pagination));
  } catch (err) {
    next(err);
  }
});
