import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate, checkTenantStatus, requireRole, requireModule } from '../auth/auth.middleware.js';
import { AppError } from '../../shared/middleware/error-handler.js';
import * as domains from './sending-domains.service.js';
import { getWarmUp, setWarmUp } from '../sending/warm-up.service.js';

/** Sending domains for "Rabbit Growth Mail" (send through our own mail server). */
export const sendingDomainsRouter = Router();
sendingDomainsRouter.use(authenticate, checkTenantStatus, requireRole('admin'), requireModule('email'));

sendingDomainsRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await domains.listDomains(req.user!.org_id!);
    res.json({ data, server: domains.serverInfo() });
  } catch (err) { next(err); }
});

// Warm-up: daily limits for Gmail / Yahoo / Outlook that grow day by day, plus bounces caught.
sendingDomainsRouter.get('/warm-up', async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.json(await getWarmUp(req.user!.org_id!));
  } catch (err) { next(err); }
});

sendingDomainsRouter.put('/warm-up', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = z.object({ enabled: z.boolean() }).safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'enabled must be true or false');
    res.json(await setWarmUp(req.user!.org_id!, parsed.data.enabled));
  } catch (err) { next(err); }
});

const addSchema = z.object({ domain: z.string().trim().min(1).max(300) });

sendingDomainsRouter.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = addSchema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'Enter your domain, for example yourshop.in');
    res.status(201).json(await domains.addDomain(req.user!.org_id!, parsed.data.domain));
  } catch (err) { next(err); }
});

sendingDomainsRouter.post('/:id/verify', async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.json(await domains.verifyDomain(req.user!.org_id!, String(req.params.id)));
  } catch (err) { next(err); }
});

sendingDomainsRouter.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await domains.deleteDomain(req.user!.org_id!, String(req.params.id));
    res.status(204).end();
  } catch (err) { next(err); }
});
