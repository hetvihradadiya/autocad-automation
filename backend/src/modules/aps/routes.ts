import { Router } from 'express';
import type { ApsService } from '../../services/aps.js';
import { sendSuccess } from '../../utils/response.js';

export function apsRoutes(aps: ApsService): Router {
  const router = Router();
  router.get('/engines', async (_req, res) => sendSuccess(res, await aps.listEngines()));
  return router;
}
