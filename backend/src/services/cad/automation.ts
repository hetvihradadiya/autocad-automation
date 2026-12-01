import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { AppEnv } from '../../config/env.js';
import { ApsService } from '../aps.js';
import { AppError } from '../../utils/errors.js';
import { compileAutoLisp, compileScript, validateCadScripts } from './compiler.js';
import { buildGeometry } from './geometry.js';
import { parseApsReport, sanitizeApsReport } from './report.js';
import { CadStore, type DesignRecord, type JobRecord } from './store.js';
import { ApsClient } from './aps-client.js';
import { OssStorage, trustedSignedUrl } from './oss.js';
const activitySchema = z
  .object({ id: z.string(), version: z.number().int().positive(), engine: z.string() })
  .passthrough();
const workItemSchema = z.object({ id: z.string(), status: z.string() }).passthrough();
const statusSchema = z
  .object({
    status: z.string(),
    reportUrl: z.string().optional(),
    stats: z
      .object({
        timeInstructionsStarted: z.string().optional(),
        timeInstructionsEnded: z.string().optional(),
      })
      .optional(),
  })
  .passthrough();
const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url));
function templatePath(value: string): string {
  return isAbsolute(value) ? value : resolve(repoRoot, value);
}
export function chooseAutoCadEngine(available: string[]): string | null {
  const candidates = available.filter((engine) => /^Autodesk\.AutoCAD\+/i.test(engine));
  candidates.sort((a, b) => {
    const av = a.match(/\+(\d+)(?:_(\d+))?$/);
    const bv = b.match(/\+(\d+)(?:_(\d+))?$/);
    const major = Number(bv?.[1] ?? -1) - Number(av?.[1] ?? -1);
    const minor = Number(bv?.[2] ?? 0) - Number(av?.[2] ?? 0);
    return major || minor || b.localeCompare(a);
  });
  return candidates[0] ?? null;
}
export class CadAutomation {
  readonly client: ApsClient;
  readonly oss: OssStorage;
  constructor(
    private readonly env: AppEnv,
    private readonly aps: ApsService,
    private readonly store: CadStore,
  ) {
    this.client = new ApsClient(env, aps);
    this.oss = new OssStorage(env, this.client);
  }
  async setup(): Promise<{
    engine: string;
    owner: string;
    activityId: string;
    bucket: string;
    appBundle: string;
    engineSelection: 'configured' | 'discovered';
  }> {
    await this.aps.testConnection();
    const engines = await this.aps.listEngines();
    const configuredEngine = this.env.APS_ENGINE_ID.trim();
    const engine = configuredEngine || chooseAutoCadEngine(engines.autoCadEngines);
    if (!engine || !engines.autoCadEngines.includes(engine))
      throw new AppError(
        422,
        'APS_ENGINE_UNAVAILABLE',
        configuredEngine
          ? 'APS_ENGINE_ID is not in the currently available AutoCAD engine list.'
          : 'APS returned no available AutoCAD engines for this project.',
        { configuredEngine, available: engines.autoCadEngines },
      );
    const raw = await this.client.request('GET', this.client.da('/forgeapps/me'));
    let owner =
      typeof raw === 'string'
        ? raw
        : typeof raw === 'object' && raw !== null && 'nickname' in raw
          ? String(raw.nickname)
          : '';
    if (owner === this.env.APS_CLIENT_ID && this.env.APS_NICKNAME) {
      if (!/^[A-Za-z0-9_]{1,20}$/.test(this.env.APS_NICKNAME))
        throw new AppError(
          422,
          'APS_NICKNAME_INVALID',
          'APS_NICKNAME must be 1–20 letters, digits or underscores.',
        );
      await this.client.request('PATCH', this.client.da('/forgeapps/me'), {
        nickname: this.env.APS_NICKNAME,
      });
      owner = this.env.APS_NICKNAME;
    }
    if (!owner || !/^[A-Za-z0-9_]{1,64}$/.test(owner))
      throw new AppError(
        502,
        'APS_BAD_RESPONSE',
        'APS returned an invalid application nickname or ID.',
      );
    const setupBucket = new OssStorage(
      this.env,
      this.client,
      this.env.APS_BUCKET_KEY || `aicad-${randomUUID()}`,
    );
    await setupBucket.ensureBucket();
    const name = this.env.APS_ACTIVITY_ID
      ? this.env.APS_ACTIVITY_ID.split('.')[1]?.split('+')[0]
      : 'AiCadStudio';
    if (!name || !/^[A-Za-z0-9_]{1,40}$/.test(name))
      throw new AppError(
        422,
        'APS_ACTIVITY_INVALID',
        'Use an Activity ID with an alphanumeric or underscore name.',
      );
    const full = `${owner}.${name}`;
    const existing = await this.client.request(
      'GET',
      this.client.da(`/activities/${encodeURIComponent(`${full}+prod`)}`),
      undefined,
      true,
    );
    let activity;
    if (existing) {
      const parsed = activitySchema.safeParse(existing);
      if (!parsed.success)
        throw new AppError(502, 'APS_BAD_RESPONSE', 'Existing Activity has invalid metadata.');
      activity = parsed.data;
      const activityShape = z
        .object({
          commandLine: z.array(z.string()),
          appbundles: z.array(z.string()),
          parameters: z.record(
            z.string(),
            z.object({ verb: z.string(), localName: z.string() }).passthrough(),
          ),
        })
        .safeParse(existing);
      const required = ['SeedDwg', 'Lisp', 'Script', 'OutputDwg', 'OutputDxf', 'OutputPdf'];
      if (
        activity.engine !== engine ||
        !activityShape.success ||
        activityShape.data.appbundles.length !== 0 ||
        !activityShape.data.commandLine.some((line) => line.includes('$(args[Script].path)')) ||
        required.some((key) => !activityShape.data.parameters[key])
      )
        throw new AppError(
          409,
          'APS_ACTIVITY_MISMATCH',
          'Existing Activity does not match the script-only workflow; configure a new Activity ID.',
        );
    } else {
      activity = activitySchema.parse(
        await this.client.request('POST', this.client.da('/activities'), {
          id: name,
          engine,
          appbundles: [],
          description: 'AI CAD Studio script-only CAD generation',
          commandLine: [
            '$(engine.path)\\accoreconsole.exe /i "$(args[SeedDwg].path)" /s "$(args[Script].path)"',
          ],
          parameters: {
            SeedDwg: { verb: 'get', localName: 'seed.dwg', required: true },
            Lisp: { verb: 'get', localName: 'design.lsp', required: true },
            Script: { verb: 'get', localName: 'bootstrap.scr', required: true },
            OutputDwg: { verb: 'put', localName: 'design.dwg', required: true },
            OutputDxf: { verb: 'put', localName: 'design.dxf', required: true },
            OutputPdf: { verb: 'put', localName: 'design.pdf', required: false },
          },
        }),
      );
    }
    const alias = await this.client.request(
      'GET',
      this.client.da(`/activities/${encodeURIComponent(name)}/aliases/prod`),
      undefined,
      true,
    );
    if (
      alias &&
      z.object({ version: z.number() }).safeParse(alias).success &&
      (alias as { version: number }).version !== activity.version
    )
      await this.client.request(
        'PATCH',
        this.client.da(`/activities/${encodeURIComponent(name)}/aliases/prod`),
        { version: activity.version },
      );
    if (!alias)
      await this.client.request(
        'POST',
        this.client.da(`/activities/${encodeURIComponent(name)}/aliases`),
        { id: 'prod', version: activity.version },
      );
    return {
      engine,
      engineSelection: configuredEngine ? 'configured' : 'discovered',
      owner,
      activityId: `${full}+prod`,
      bucket: setupBucket.bucket,
      appBundle: 'not required for script-only Activity',
    };
  }
  async submit(design: DesignRecord): Promise<JobRecord> {
    if (this.env.CAD_MODE !== 'live' || !this.env.APS_ALLOW_LIVE_GENERATION)
      throw new AppError(403, 'LIVE_DISABLED', 'Live CAD generation is disabled.');
    if (!this.env.APS_ACTIVITY_ID || !this.env.APS_BUCKET_KEY || !this.env.APS_INPUT_TEMPLATE_PATH)
      throw new AppError(
        422,
        'APS_NOT_CONFIGURED',
        'Run npm run setup:aps and set APS_ACTIVITY_ID, APS_BUCKET_KEY and APS_INPUT_TEMPLATE_PATH.',
      );
    const seedPath = templatePath(this.env.APS_INPUT_TEMPLATE_PATH);
    const seed = await readFile(seedPath).catch(() => {
      throw new AppError(422, 'APS_SEED_REQUIRED', `Seed DWG file is missing at ${seedPath}.`);
    });
    if (seed.length < 1024 || seed.subarray(0, 4).toString('ascii') !== 'AC10')
      throw new AppError(
        422,
        'APS_SEED_INVALID',
        'Seed file does not appear to be a valid AutoCAD DWG.',
      );
    const g = buildGeometry(design.analysis);
    const lisp = compileAutoLisp(g);
    const script = compileScript({ enablePdfPlot: this.env.APS_ENABLE_PDF_PLOT });
    validateCadScripts(lisp, script);
    const job = await this.store.createJob(design, 'live', this.env.APS_MAX_LIVE_JOBS);
    const keys = {
      seed: this.oss.key('dwg'),
      lisp: this.oss.key('lsp'),
      script: this.oss.key('scr'),
      dwg: this.oss.key('dwg'),
      dxf: this.oss.key('dxf'),
      ...(this.env.APS_ENABLE_PDF_PLOT ? { pdf: this.oss.key('pdf') } : {}),
    };
    await this.store.updateJob(job.id, {
      outputs: { dwg: keys.dwg, dxf: keys.dxf, ...(keys.pdf ? { pdf: keys.pdf } : {}) },
      inputs: [keys.seed, keys.lisp, keys.script],
    });
    try {
      await this.oss.upload(keys.seed, seed);
      await this.oss.upload(keys.lisp, Buffer.from(lisp));
      await this.oss.upload(keys.script, Buffer.from(script));
    } catch (error) {
      await this.store.updateJob(job.id, {
        status: 'failed',
        error: error instanceof Error ? error.message : 'APS input upload failed.',
      });
      throw error;
    }
    const token = await this.aps.getAccessToken();
    const input = (key: string) => ({
      url: this.oss.urn(key),
      headers: { Authorization: `Bearer ${token}` },
    });
    const output = (key: string) => ({
      url: this.oss.urn(key),
      verb: 'put',
      headers: { Authorization: `Bearer ${token}` },
    });
    try {
      const result = workItemSchema.parse(
        await this.client.request('POST', this.client.da('/workitems'), {
          activityId: this.env.APS_ACTIVITY_ID,
          arguments: {
            SeedDwg: input(keys.seed),
            Lisp: input(keys.lisp),
            Script: input(keys.script),
            OutputDwg: output(keys.dwg),
            OutputDxf: output(keys.dxf),
            ...(keys.pdf ? { OutputPdf: output(keys.pdf) } : {}),
            ...(this.env.APS_ENABLE_ADSK_DEBUG ? { adskDebug: { uploadJobFolder: true } } : {}),
          },
        }),
      );
      return this.store.updateJob(job.id, {
        status: 'submitted',
        workItemId: result.id,
        apsStatus: result.status,
      });
    } catch (error) {
      await this.store.updateJob(job.id, {
        status: 'ambiguous',
        error: 'Submission outcome is unknown; inspect APS before any retry.',
      });
      throw error;
    }
  }
  private async captureReport(
    job: JobRecord,
    reportUrl?: string | null,
  ): Promise<{ reportFile: string | null; sanitized: string | null }> {
    const existing = await this.store.readReport(job);
    if (existing) {
      const reportFile = job.reportFile ?? (await this.store.saveReport(job.id, existing));
      return { reportFile, sanitized: existing };
    }
    if (!reportUrl) return { reportFile: null, sanitized: null };
    try {
      const trustedUrl = trustedSignedUrl(reportUrl);
      const response = await fetch(trustedUrl, {
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) return { reportFile: null, sanitized: null };
      const raw = await response.text();
      if (raw.length > 5_000_000) return { reportFile: null, sanitized: null };
      const sanitized = sanitizeApsReport(raw);
      const reportFile = await this.store.saveReport(job.id, sanitized);
      return { reportFile, sanitized };
    } catch {
      return { reportFile: null, sanitized: null };
    }
  }
  async getReport(job: JobRecord): Promise<string> {
    const cached = await this.store.readReport(job);
    if (cached) return cached;
    if (job.mode === 'live' && job.workItemId && this.env.CAD_MODE === 'live') {
      const result = statusSchema.parse(
        await this.client.request(
          'GET',
          this.client.da(`/workitems/${encodeURIComponent(job.workItemId)}`),
        ),
      );
      const { reportFile, sanitized } = await this.captureReport(job, result.reportUrl);
      if (sanitized) {
        await this.store.updateJob(job.id, {
          reportFile,
          hasReport: Boolean(reportFile),
          reportUrl: result.reportUrl ? sanitizeApsReport(result.reportUrl) : job.reportUrl,
        });
        return sanitized;
      }
    }
    throw new AppError(404, 'REPORT_NOT_FOUND', 'Execution report is not available for this job.');
  }
  private async finish(job: JobRecord, patch: Partial<JobRecord>): Promise<JobRecord> {
    const updated = await this.store.updateJob(job.id, patch);
    await Promise.allSettled((job.inputs ?? []).map((key) => this.oss.remove(key)));
    return updated;
  }
  async poll(job: JobRecord): Promise<JobRecord> {
    if (job.mode !== 'live' || !job.workItemId) return job;
    if (!['submitted', 'processing'].includes(job.status)) {
      if (job.status === 'failed' && !job.apsStatus) {
        const saved = await this.store.readReport(job);
        const inferredStatus =
          job.error?.match(/^APS WorkItem status:\s*(.+)$/)?.[1]?.trim() ?? 'failedInstructions';
        if (saved) {
          const parsed = parseApsReport(inferredStatus, saved);
          return {
            ...job,
            apsStatus: inferredStatus,
            hasReport: true,
            error: parsed.summary,
            failedInstruction: parsed.failedInstruction,
            suggestedAction: parsed.suggestedAction,
          };
        }
      }
      return job;
    }
    const result = statusSchema.parse(
      await this.client.request(
        'GET',
        this.client.da(`/workitems/${encodeURIComponent(job.workItemId)}`),
      ),
    );
    const status = result.status;
    const start = result.stats?.timeInstructionsStarted,
      end = result.stats?.timeInstructionsEnded;
    const durationSeconds =
      start && end ? Math.max(0, (Date.parse(end) - Date.parse(start)) / 1000) : null;
    const sanitizedUrl = result.reportUrl ? sanitizeApsReport(result.reportUrl) : null;
    if (status === 'pending' || status === 'inprogress')
      return this.store.updateJob(job.id, {
        status: 'processing',
        apsStatus: status,
        durationSeconds,
        reportUrl: sanitizedUrl,
      });
    const { reportFile, sanitized } = await this.captureReport(job, result.reportUrl);
    const parsed = parseApsReport(status, sanitized);
    const hasReport = Boolean(reportFile);
    if (status !== 'success' && status !== 'failedUploadOptional')
      return this.finish(job, {
        status: 'failed',
        apsStatus: status,
        durationSeconds,
        reportUrl: sanitizedUrl,
        reportFile,
        hasReport,
        error: parsed.summary,
        failedInstruction: parsed.failedInstruction,
        suggestedAction: parsed.suggestedAction,
      });
    const dwg = job.outputs.dwg,
      dxf = job.outputs.dxf,
      pdf = job.outputs.pdf;
    if (!dwg || !dxf || !(await this.oss.exists(dwg)) || !(await this.oss.exists(dxf)))
      return this.finish(job, {
        status: 'failed',
        apsStatus: status,
        durationSeconds,
        reportUrl: sanitizedUrl,
        reportFile,
        hasReport,
        error: 'APS reported completion, but DWG or DXF output is missing from OSS.',
        failedInstruction: parsed.failedInstruction,
        suggestedAction:
          'Download the execution report to verify _.SAVEAS and _.DXFOUT wrote to DWGPREFIX.',
      });
    const pdfReady = pdf ? await this.oss.exists(pdf) : false;
    return this.finish(job, {
      status: pdfReady ? 'success' : 'partial',
      apsStatus: status,
      durationSeconds,
      reportUrl: sanitizedUrl,
      reportFile,
      hasReport,
      error: pdfReady
        ? null
        : this.env.APS_ENABLE_PDF_PLOT
          ? 'PDF output is missing; DWG and DXF are available.'
          : 'DWG and DXF generated. PDF plotting is isolated until verified.',
      failedInstruction: pdfReady ? null : parsed.failedInstruction,
      suggestedAction: pdfReady ? null : 'Download the verified DWG and DXF outputs.',
      outputs: { dwg, dxf, ...(pdfReady && pdf ? { pdf } : {}) },
    });
  }
}
