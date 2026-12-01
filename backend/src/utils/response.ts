import type { Response } from 'express';
import type { ApiSuccess } from '@ai-cad/shared';

export function sendSuccess<T>(res: Response, data: T, status = 200): void {
  const response: ApiSuccess<T> = {
    success: true,
    data,
    requestId: res.locals.requestId as string,
  };
  res.status(status).json(response);
}
