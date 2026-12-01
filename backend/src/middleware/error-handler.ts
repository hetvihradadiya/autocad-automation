import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new AppError(404, 'NOT_FOUND', 'The requested API route does not exist.'));
};

export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  const known = error instanceof AppError;
  const invalidJson = error instanceof SyntaxError && 'body' in error;
  const tooLarge =
    typeof error === 'object' && error !== null && 'status' in error && error.status === 413;
  const status = known ? error.status : invalidJson ? 400 : tooLarge ? 413 : 500;
  const code = known
    ? error.code
    : invalidJson
      ? 'INVALID_JSON'
      : tooLarge
        ? 'PAYLOAD_TOO_LARGE'
        : 'INTERNAL_ERROR';
  const message = known
    ? error.message
    : invalidJson
      ? 'Request body must contain valid JSON.'
      : tooLarge
        ? 'Request body exceeds the 32 KB limit.'
        : 'An unexpected server error occurred.';

  logger.warn({ requestId: res.locals.requestId, status, code }, 'request failed');
  res.status(status).json({
    success: false,
    error: {
      code,
      message,
      ...(known && error.details !== undefined ? { details: error.details } : {}),
    },
    requestId: res.locals.requestId as string,
  });
};
