import { Router } from 'express';
import { authenticate, checkTenantStatus, requireRole } from '../auth/auth.middleware.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import { isModuleKey } from './modules.config.js';
import { onboardingSchema, updateModulesSchema } from './organization.schema.js';
import * as service from './organization.service.js';

export const organizationRouter = Router();
organizationRouter.use(authenticate, checkTenantStatus);

const org = (req: any): string => {
  if (!req.user?.org_id) throw new AppError(400, 'No organization associated with this account');
  return req.user.org_id;
};

organizationRouter.get('/modules', async (req, res, next) => {
  try { res.json({ data: await service.listModules(org(req)) }); } catch (err) { next(err); }
});

organizationRouter.put('/modules', requireRole('admin'), async (req, res, next) => {
  try { res.json({ data: await service.updateModules(org(req), updateModulesSchema.parse(req.body)) }); } catch (err) { next(err); }
});

organizationRouter.get('/modules/:key/active', async (req, res, next) => {
  try {
    const key = String(req.params.key);
    if (!isModuleKey(key)) throw new AppError(404, 'Unknown module');
    res.json({ data: await service.activeItems(org(req), key) });
  } catch (err) { next(err); }
});

organizationRouter.post('/onboarding', requireRole('admin'), async (req, res, next) => {
  try { res.json({ data: await service.completeOnboarding(org(req), onboardingSchema.parse(req.body)) }); } catch (err) { next(err); }
});
