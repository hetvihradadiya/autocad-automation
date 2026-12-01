import { Router } from 'express';
import { z } from 'zod';
import { analysisSchema, parameterSchema, requiredFields, type Analysis } from '@ai-cad/shared';
import type { AppEnv } from '../../config/env.js';
import { CadAnalyzer } from '../../services/cad/analyze.js';
import { buildGeometry } from '../../services/cad/geometry.js';
import { compileAutoLisp, compileMockDxf } from '../../services/cad/compiler.js';
import { CadStore } from '../../services/cad/store.js';
import { CadAutomation } from '../../services/cad/automation.js';
import { ApsService } from '../../services/aps.js';
import { AppError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
const promptSchema = z.object({ prompt: z.string().trim().min(8).max(2000) }).strict();
const patchSchema = z
  .object({ parameters: parameterSchema.partial(), reset: z.boolean().optional() })
  .strict();
const generateSchema = z
  .object({ confirmLive: z.literal(true).optional(), version: z.number().int().positive() })
  .strict();
const idSchema = z.uuid();
function id(value: string) {
  const result = idSchema.safeParse(value);
  if (!result.success) throw new AppError(400, 'INVALID_ID', 'Invalid design ID.');
  return result.data;
}
function validate(a: Analysis): Analysis {
  if (!a.designType) return a;
  const missing = requiredFields[a.designType].filter((k) => a.parameters[k] === null);
  a.missingFields = missing;
  a.status = missing.length ? 'clarification_required' : 'ready';
  a.clarificationQuestion = missing.length ? `Specify ${missing.join(', ')}.` : null;
  if (!missing.length) buildGeometry(a);
  return a;
}
function body<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new AppError(
      400,
      'INVALID_REQUEST',
      'Request validation failed.',
      z.flattenError(result.error),
    );
  return result.data;
}
export function designRoutes(env: AppEnv, store: CadStore): Router {
  const router = Router(),
    analyzer = new CadAnalyzer(env);
  const automation = new CadAutomation(env, new ApsService(env), store);
  router.post('/analyze', async (req, res) => {
    const { prompt } = body(promptSchema, req.body);
    const { analysis, usage } = await analyzer.analyze(prompt);
    if (analysis.status === 'ready') validate(analysis);
    sendSuccess(res, await store.create(prompt, analysis, usage), 201);
  });
  router.get('/:id', async (req, res) =>
    sendSuccess(res, await store.getDesign(id(req.params.id!))),
  );
  router.patch('/:id/parameters', async (req, res) => {
    const design = await store.getDesign(id(req.params.id!));
    const input = body(patchSchema, req.body);
    const base = input.reset ? design.original : design.analysis;
    const analysis = validate(
      analysisSchema.parse({ ...base, parameters: { ...base.parameters, ...input.parameters } }),
    );
    sendSuccess(res, await store.updateDesign(design.id, analysis));
  });
  router.post('/:id/modify', async (req, res) => {
    const design = await store.getDesign(id(req.params.id!));
    const { prompt } = body(promptSchema, req.body);
    const result = await analyzer.analyze(prompt, design.analysis);
    let analysis = result.analysis;
    if (env.GEMINI_MODE === 'mock' && analysis.designType === design.analysis.designType) {
      analysis = validate(
        analysisSchema.parse({
          ...design.analysis,
          parameters: {
            ...design.analysis.parameters,
            ...Object.fromEntries(
              Object.entries(analysis.parameters).filter(([, v]) => v !== null),
            ),
            ...(/(?:remove|without|no) (?:the )?central hole/i.test(prompt)
              ? { centralHoleDiameter: null }
              : {}),
          },
        }),
      );
    } else if (analysis.status === 'ready') analysis = validate(analysis);
    sendSuccess(res, await store.updateDesign(design.id, analysis, prompt, result.usage));
  });
  router.get('/:id/geometry', async (req, res) => {
    const d = await store.getDesign(id(req.params.id!));
    sendSuccess(res, { designId: d.id, version: d.version, geometry: buildGeometry(d.analysis) });
  });
  router.get('/:id/autolisp', async (req, res) => {
    const d = await store.getDesign(id(req.params.id!));
    sendSuccess(res, {
      designId: d.id,
      version: d.version,
      source: compileAutoLisp(buildGeometry(d.analysis)),
    });
  });
  router.post('/:id/generate', async (req, res) => {
    const d = await store.getDesign(id(req.params.id!));
    const input = body(generateSchema, req.body);
    if (input.version !== d.version)
      throw new AppError(409, 'STALE_DESIGN', 'Reload the latest design before generating.');
    const g = buildGeometry(d.analysis);
    if (env.CAD_MODE === 'live') {
      if (!env.APS_ALLOW_LIVE_GENERATION || !input.confirmLive)
        throw new AppError(
          403,
          'LIVE_CONFIRMATION_REQUIRED',
          'Live generation requires APS_ALLOW_LIVE_GENERATION=true and explicit confirmation.',
        );
      sendSuccess(res, { job: store.toPublicJob(await automation.submit(d)) }, 202);
      return;
    }
    const job = await store.createJob(d, 'mock', env.APS_MAX_LIVE_JOBS);
    sendSuccess(
      res,
      {
        job: store.toPublicJob(job),
        fixture: { format: 'dxf', kind: 'mock', entityCount: g.entities.length },
      },
      201,
    );
  });
  router.get('/:id/download/:format', async (req, res) => {
    const d = await store.getDesign(id(req.params.id!));
    const format = req.params.format;
    if (!['json', 'lsp', 'dxf', 'dwg', 'pdf'].includes(format!))
      throw new AppError(400, 'INVALID_FORMAT', 'Unsupported download format.');
    if (env.CAD_MODE === 'live' && ['dwg', 'dxf', 'pdf'].includes(format!)) {
      if (!d.lastJobId)
        throw new AppError(404, 'OUTPUT_NOT_AVAILABLE', 'This design has no Autodesk job.');
      const job = await store.getJob(d.lastJobId);
      if (job.designVersion !== d.version || !['success', 'partial'].includes(job.status))
        throw new AppError(404, 'OUTPUT_NOT_AVAILABLE', 'Autodesk outputs are not ready.');
      const key = job.outputs[format as 'dwg' | 'dxf' | 'pdf'];
      if (!key)
        throw new AppError(
          404,
          'OUTPUT_NOT_AVAILABLE',
          `${format?.toUpperCase()} output is unavailable.`,
        );
      const file = await automation.oss.download(key);
      res.setHeader(
        'Content-Type',
        format === 'pdf'
          ? 'application/pdf'
          : format === 'dxf'
            ? 'application/dxf'
            : 'application/acad',
      );
      res.setHeader('Content-Disposition', `attachment; filename="design-${d.id}.${format}"`);
      res.send(file);
      return;
    }
    if (format === 'dwg' || format === 'pdf')
      throw new AppError(
        404,
        'OUTPUT_NOT_AVAILABLE',
        'No real Autodesk output exists for this format.',
      );
    const g = buildGeometry(d.analysis);
    const content =
      format === 'json'
        ? JSON.stringify(d.analysis, null, 2)
        : format === 'lsp'
          ? compileAutoLisp(g)
          : compileMockDxf(g);
    const ext = format === 'lsp' ? 'lsp' : format;
    res.setHeader(
      'Content-Type',
      format === 'json' ? 'application/json' : format === 'dxf' ? 'application/dxf' : 'text/plain',
    );
    res.setHeader('Content-Disposition', `attachment; filename="design-${d.id}.${ext}"`);
    res.send(content);
  });
  return router;
}
export function jobRoutes(env: AppEnv, store: CadStore): Router {
  const automation = new CadAutomation(env, new ApsService(env), store);
  const router = Router();
  router.get('/:id', async (req, res) =>
    sendSuccess(
      res,
      store.toPublicJob(await automation.poll(await store.getJob(id(req.params.id!)))),
    ),
  );
  router.get('/:id/report', async (req, res) => {
    const job = await store.getJob(id(req.params.id!));
    const report = await automation.getReport(job);
    const label = (job.workItemId ?? job.id).replace(/[^a-zA-Z0-9_-]/g, '');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="workitem-report-${label}.log"`);
    res.send(report);
  });
  return router;
}
export function usageRoutes(env: AppEnv, store: CadStore): Router {
  const router = Router();
  router.get('/', async (_req, res) => {
    const u = await store.usage();
    sendSuccess(res, {
      ...u,
      estimatedFlexTokens: u.processingSecondsReported / 60 / env.APS_MINUTES_PER_TOKEN,
      equivalentPaidCostInr:
        (u.processingSecondsReported / 60 / env.APS_MINUTES_PER_TOKEN) *
        env.APS_FLEX_TOKEN_PRICE_INR,
      geminiEstimatedCostInr: env.GEMINI_MODE === 'mock' ? 0 : null,
      viewerTranslationCostInr: 0,
      flexTokenPriceInr: env.APS_FLEX_TOKEN_PRICE_INR,
      minutesPerToken: env.APS_MINUTES_PER_TOKEN,
      freeMonthlyMinutesReference: env.APS_FREE_MONTHLY_MINUTES,
      accountRemainingFreeMinutes: null,
      mode: env.CAD_MODE,
    });
  });
  return router;
}
