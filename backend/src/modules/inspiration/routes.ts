import { validateTextile } from '@ai-cad/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { AppEnv } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import { generateTextile } from '../../services/textile.js';
import { referenceImage, variations } from '../../services/inspiration.js';
const schema = z
  .object({
    kind: z.enum(['png', 'jpeg', 'dwg']),
    data: z
      .string()
      .min(16)
      .max(2800000)
      .regex(/^[A-Za-z0-9+/]+={0,2}$/),
    prompt: z.string().trim().max(2000).default(''),
    count: z.number().int().min(10).max(15).default(12),
  })
  .strict();
export function inspirationRoutes(env: AppEnv) {
  const router = Router();
  router.post('/generate', async (req, res) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success)
      throw new AppError(
        400,
        'INVALID_REQUEST',
        'Upload a PNG, JPG or DWG up to 2 MB and choose 10–15 designs.',
      );
    if (env.GEMINI_MODE !== 'live')
      throw new AppError(
        422,
        'LIVE_ANALYSIS_REQUIRED',
        'Image analysis requires live Gemini mode and a configured backend API key.',
      );
    const input = parsed.data;
    const image = await referenceImage(input.data, input.kind);
    const result = await generateTextile(
      env,
      `Create one original bedsheet surface design inspired by this reference. Preserve its visual theme and motif family. ${input.prompt || 'Choose suitable colors and composition automatically.'}`,
      undefined,
      image,
    );
    if (result.design.status !== 'ready' || !result.design.products.length)
      throw new AppError(
        422,
        'UNSUPPORTED_DESIGN',
        result.design.message || 'Could not analyze this design.',
      );
    sendSuccess(res, {
      mode: result.mode,
      analysis: `${result.design.theme} · ${result.design.style}`,
      designs: variations(validateTextile(result.design), input.count),
    });
  });
  return router;
}
