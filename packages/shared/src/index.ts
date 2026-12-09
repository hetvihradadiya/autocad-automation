import { z } from 'zod';

export const connectionStatusSchema = z.object({
  provider: z.enum(['gemini', 'aps']),
  mode: z.enum(['mock', 'live']),
  status: z.enum(['mock', 'unconfigured', 'ready', 'connected', 'error']),
  configured: z.boolean(),
  message: z.string(),
  model: z.string().optional(),
});

export type ConnectionStatus = z.infer<typeof connectionStatusSchema>;

export type ApiSuccess<T> = {
  success: true;
  data: T;
  requestId: string;
};

export type ApiFailure = {
  success: false;
  error: { code: string; message: string; details?: unknown };
  requestId: string;
};
export * from './cad.js';
export * from './textile.js';
