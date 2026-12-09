import express from 'express';
import { inspirationRoutes } from './modules/inspiration/routes.js';
import cors from 'cors';
import helmet from 'helmet';
import type { AppEnv } from './config/env.js';
import { readEnv } from './config/env.js';
import { requestId } from './middleware/request-id.js';
import { errorHandler, notFound } from './middleware/error-handler.js';
import { healthRoutes } from './modules/health/routes.js';
import { connectionRoutes } from './modules/connections/routes.js';
import { apsRoutes } from './modules/aps/routes.js';
import { GeminiService } from './services/gemini.js';
import { ApsService } from './services/aps.js';
import { CadStore } from './services/cad/store.js';
import { designRoutes, jobRoutes, usageRoutes } from './modules/designs/routes.js';
import { textileRoutes } from './modules/textiles/routes.js';

export function createApp(env: AppEnv = readEnv(), store = new CadStore()) {
  const app = express();
  const gemini = new GeminiService(env);
  const aps = new ApsService(env);

  app.disable('x-powered-by');
  app.use(requestId);
  app.use(helmet());
  app.use(cors({ origin: env.FRONTEND_URL }));
  app.use('/api/inspiration', express.json({ limit: '4mb' }), inspirationRoutes(env));
  app.use('/api/textiles', express.json({ limit: '4mb' }));
  app.use(express.json({ limit: '32kb' }));

  app.use('/api/health', healthRoutes(env));
  app.use('/api/connections', connectionRoutes(gemini, aps));
  app.use('/api/aps', apsRoutes(aps));
  app.use('/api/designs', designRoutes(env, store));
  app.use('/api/textiles', textileRoutes(env));
  app.use('/api/jobs', jobRoutes(env, store));
  app.use('/api/usage', usageRoutes(env, store));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
