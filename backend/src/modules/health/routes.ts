import { Router } from 'express';
import type { AppEnv } from '../../config/env.js';
import { sendSuccess } from '../../utils/response.js';

export function healthRoutes(env: AppEnv): Router {
  const router = Router();
  router.get('/', (_req, res) => {
    sendSuccess(res, {
      service: 'ai-cad-backend',
      status: 'ok',
      environment: env.NODE_ENV,
    });
  });
  return router;
}
