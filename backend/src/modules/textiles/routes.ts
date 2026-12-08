import { Router } from 'express';
import { z } from 'zod';
import { textileSchema } from '@ai-cad/shared';
import type { AppEnv } from '../../config/env.js';
import { generateTextile } from '../../services/textile.js';
import { AppError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';

const requestSchema = z
  .object({
    prompt: z.string().trim().min(3).max(2000),
    previous: textileSchema.optional(),
    referenceImage: z.string().max(700000).optional(),
    targetProduct: z.enum(['bedsheet', 'cushion', 'pillow_cover', 'duvet_cover']).optional(),
  })
  .strict();
export function textileRoutes(env: AppEnv): Router {
  const router = Router();
  router.post('/generate', async (req, res) => {
    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success)
      throw new AppError(
        400,
        'INVALID_REQUEST',
        'Invalid textile request.',
        z.flattenError(parsed.error),
      );
    sendSuccess(
      res,
      await generateTextile(
        env,
        parsed.data.prompt,
        parsed.data.previous,
        parsed.data.referenceImage,
        parsed.data.targetProduct,
      ),
    );
  });
  return router;
}
