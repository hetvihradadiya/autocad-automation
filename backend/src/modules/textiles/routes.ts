import { Router } from 'express';
import { z } from 'zod';
import { textileSchema } from '@ai-cad/shared';
import type { AppEnv } from '../../config/env.js';
import { generateTextile } from '../../services/textile.js';
import { textileDxf } from '../../services/textile-cad.js';
import { textileDwg } from '../../services/textile-dwg.js';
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
const exportSchema = z
  .object({
    design: textileSchema,
    productIndex: z.number().int().nonnegative(),
    svg: z.string().min(100).max(3_000_000),
  })
  .strict();
export function textileRoutes(env: AppEnv): Router {
  const router = Router();
  router.post('/export/dxf', async (req, res) => {
    const parsed = exportSchema.safeParse(req.body);
    if (!parsed.success)
      throw new AppError(400, 'INVALID_REQUEST', 'Invalid textile export request.');
    const dxf = await textileDxf(parsed.data.design, parsed.data.productIndex, parsed.data.svg);
    res.setHeader('Content-Type', 'application/dxf');
    res.setHeader('Content-Disposition', 'attachment; filename="textile-artwork.dxf"');
    res.send(dxf);
  });
  router.post('/export/dwg', async (req, res) => {
    const parsed = exportSchema.safeParse(req.body);
    if (!parsed.success)
      throw new AppError(400, 'INVALID_REQUEST', 'Valid textile artwork is required.');
    const dxf = await textileDxf(parsed.data.design, parsed.data.productIndex, parsed.data.svg);
    const data = await textileDwg(dxf);
    res.setHeader('Content-Type', 'application/acad');
    res.setHeader('Content-Disposition', 'attachment; filename="textile-artwork.dwg"');
    res.send(data);
  });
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
