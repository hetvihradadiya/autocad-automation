import { Router } from 'express';
import type { GeminiService } from '../../services/gemini.js';
import type { ApsService } from '../../services/aps.js';
import { sendSuccess } from '../../utils/response.js';

export function connectionRoutes(gemini: GeminiService, aps: ApsService): Router {
  const router = Router();
  router.get('/gemini', (_req, res) => sendSuccess(res, gemini.getStatus()));
  router.post('/gemini/test', async (_req, res) => sendSuccess(res, await gemini.testConnection()));
  router.get('/aps', (_req, res) => sendSuccess(res, aps.getStatus()));
  router.post('/aps/test', async (_req, res) => sendSuccess(res, await aps.testConnection()));
  return router;
}
