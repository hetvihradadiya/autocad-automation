import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import { logger } from '../utils/logger.js';

export const requestId: RequestHandler = (req, res, next) => {
  const id = randomUUID();
  const started = Date.now();
  res.locals.requestId = id;
  res.setHeader('X-Request-Id', id);
  res.on('finish', () => {
    logger.info(
      {
        requestId: id,
        method: req.method,
        path: req.originalUrl.split('?')[0],
        status: res.statusCode,
        durationMs: Date.now() - started,
      },
      'request completed',
    );
  });
  next();
};
