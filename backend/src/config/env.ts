import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const nonNegative = z.coerce.number().finite().nonnegative();
const positive = z.coerce.number().finite().positive();

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  FRONTEND_URL: z.url().default('http://localhost:3000'),
  GEMINI_API_KEY: z.string().default(''),
  GEMINI_MODEL: z.string().min(1).default('gemini-3.5-flash-lite'),
  GEMINI_MODE: z.enum(['mock', 'live']).default('mock'),
  APS_CLIENT_ID: z.string().default(''),
  APS_CLIENT_SECRET: z.string().default(''),
  APS_REGION: z
    .string()
    .regex(/^[a-z]+(?:-[a-z]+)*$/)
    .default('us-east'),
  APS_BUCKET_KEY: z.string().default(''),
  APS_NICKNAME: z.string().default(''),
  APS_ENGINE_ID: z.string().default(''),
  APS_ACTIVITY_ID: z.string().default(''),
  APS_TEXTILE_ACTIVITY_ID: z.string().default(''),
  APS_INPUT_TEMPLATE_PATH: z.string().default(''),
  CAD_MODE: z.enum(['mock', 'live']).default('mock'),
  APS_MAX_LIVE_JOBS: z.coerce.number().int().min(1).default(1),
  APS_ALLOW_LIVE_GENERATION: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  APS_ENABLE_PDF_PLOT: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  APS_ENABLE_ADSK_DEBUG: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  APS_FLEX_TOKEN_PRICE_INR: nonNegative.default(295),
  APS_MINUTES_PER_TOKEN: positive.default(12),
  APS_FREE_MONTHLY_MINUTES: nonNegative.default(300),
  USD_TO_INR: positive.default(90),
});

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(input: NodeJS.ProcessEnv): AppEnv {
  return envSchema.parse(input);
}

export function readEnv(): AppEnv {
  dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });
  return parseEnv(process.env);
}
