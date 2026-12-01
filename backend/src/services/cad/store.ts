import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import type { Analysis } from '@ai-cad/shared';
import type { Usage } from './analyze.js';
import { sanitizeApsReport } from './report.js';
import { AppError } from '../../utils/errors.js';
export type DesignRecord = {
  id: string;
  version: number;
  prompt: string;
  analysis: Analysis;
  original: Analysis;
  usage: Usage;
  createdAt: string;
  updatedAt: string;
  lastJobId: string | null;
};
export type JobRecord = {
  id: string;
  designId: string;
  designVersion: number;
  mode: 'mock' | 'live';
  status:
    | 'mock_complete'
    | 'pending_submission'
    | 'submitted'
    | 'processing'
    | 'success'
    | 'partial'
    | 'failed'
    | 'ambiguous';
  workItemId: string | null;
  apsStatus?: string | null;
  submittedAt: string;
  updatedAt: string;
  durationSeconds: number | null;
  reportUrl: string | null;
  reportFile?: string | null;
  hasReport?: boolean;
  error: string | null;
  failedInstruction?: string | null;
  suggestedAction?: string | null;
  outputs: Partial<Record<'dwg' | 'dxf' | 'pdf', string>>;
  inputs: string[];
};
export type PublicJobRecord = Omit<JobRecord, 'reportUrl' | 'reportFile' | 'inputs'> & {
  apsStatus: string | null;
  hasReport: boolean;
  failedInstruction: string | null;
  suggestedAction: string | null;
};
type Data = {
  designs: Record<string, DesignRecord>;
  jobs: Record<string, JobRecord>;
  liveSubmissions: number;
};
export class CadStore {
  private data: Data = { designs: {}, jobs: {}, liveSubmissions: 0 };
  private queue: Promise<unknown> = Promise.resolve();
  private loaded = false;
  constructor(
    private readonly path = fileURLToPath(new URL('../../../data/state.json', import.meta.url)),
  ) {}
  private async load() {
    if (this.loaded) return;
    try {
      this.data = JSON.parse(await readFile(this.path, 'utf8')) as Data;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    this.loaded = true;
  }
  private async save() {
    await mkdir(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.${randomUUID()}.tmp`;
    await writeFile(tmp, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    await rename(tmp, this.path);
  }
  private async transact<T>(fn: () => T | Promise<T>): Promise<T> {
    const operation = this.queue.then(async () => {
      await this.load();
      const result = await fn();
      await this.save();
      return result;
    });
    this.queue = operation.catch(() => {});
    return operation;
  }
  async create(prompt: string, analysis: Analysis, usage: Usage): Promise<DesignRecord> {
    return this.transact(() => {
      const now = new Date().toISOString();
      const d: DesignRecord = {
        id: randomUUID(),
        version: 1,
        prompt,
        analysis,
        original: structuredClone(analysis),
        usage,
        createdAt: now,
        updatedAt: now,
        lastJobId: null,
      };
      this.data.designs[d.id] = d;
      return d;
    });
  }
  async getDesign(id: string): Promise<DesignRecord> {
    await this.load();
    const d = this.data.designs[id];
    if (!d) throw new AppError(404, 'DESIGN_NOT_FOUND', 'Design not found.');
    return structuredClone(d);
  }
  async updateDesign(
    id: string,
    analysis: Analysis,
    prompt?: string,
    usage?: Usage,
  ): Promise<DesignRecord> {
    return this.transact(() => {
      const d = this.data.designs[id];
      if (!d) throw new AppError(404, 'DESIGN_NOT_FOUND', 'Design not found.');
      d.analysis = analysis;
      d.version++;
      d.updatedAt = new Date().toISOString();
      d.lastJobId = null;
      if (prompt !== undefined) d.prompt = prompt;
      if (usage)
        d.usage = {
          mode: usage.mode,
          inputTokens: d.usage.inputTokens + usage.inputTokens,
          outputTokens: d.usage.outputTokens + usage.outputTokens,
        };
      return structuredClone(d);
    });
  }
  async createJob(
    design: DesignRecord,
    mode: 'mock' | 'live',
    maxLive: number,
  ): Promise<JobRecord> {
    return this.transact(() => {
      const current = Object.values(this.data.jobs).find(
        (j) =>
          j.designId === design.id && j.designVersion === design.version && j.status !== 'failed',
      );
      if (current)
        throw new AppError(409, 'DUPLICATE_JOB', 'A job already exists for this design version.', {
          jobId: current.id,
        });
      if (mode === 'live' && this.data.liveSubmissions >= maxLive)
        throw new AppError(429, 'LIVE_JOB_LIMIT', 'Persistent live WorkItem limit reached.');
      const now = new Date().toISOString();
      const job: JobRecord = {
        id: randomUUID(),
        designId: design.id,
        designVersion: design.version,
        mode,
        status: mode === 'mock' ? 'mock_complete' : 'pending_submission',
        workItemId: null,
        apsStatus: null,
        submittedAt: now,
        updatedAt: now,
        durationSeconds: null,
        reportUrl: null,
        reportFile: null,
        hasReport: false,
        error: null,
        failedInstruction: null,
        suggestedAction: null,
        outputs: {},
        inputs: [],
      };
      this.data.jobs[job.id] = job;
      this.data.designs[design.id]!.lastJobId = job.id;
      if (mode === 'live') this.data.liveSubmissions++;
      return structuredClone(job);
    });
  }
  async updateJob(id: string, patch: Partial<JobRecord>): Promise<JobRecord> {
    return this.transact(() => {
      const j = this.data.jobs[id];
      if (!j) throw new AppError(404, 'JOB_NOT_FOUND', 'Job not found.');
      Object.assign(j, patch, { updatedAt: new Date().toISOString() });
      return structuredClone(j);
    });
  }
  async getJob(id: string): Promise<JobRecord> {
    await this.load();
    const j = this.data.jobs[id];
    if (!j) throw new AppError(404, 'JOB_NOT_FOUND', 'Job not found.');
    return structuredClone(j);
  }
  private reportsDir(): string {
    return join(dirname(this.path), 'reports');
  }
  private safeReportName(value: string): string {
    const clean = value.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!clean) throw new AppError(400, 'INVALID_ID', 'Invalid report identifier.');
    return `${clean}.log`;
  }
  async saveReport(jobId: string, rawOrSanitized: string): Promise<string> {
    const file = this.safeReportName(jobId);
    const dir = this.reportsDir();
    await mkdir(dir, { recursive: true });
    const tmp = join(dir, `${file}.${randomUUID()}.tmp`);
    await writeFile(tmp, sanitizeApsReport(rawOrSanitized), { mode: 0o600 });
    await rename(tmp, join(dir, file));
    return file;
  }
  async readReport(job: JobRecord): Promise<string | null> {
    const candidates = [
      job.reportFile,
      this.safeReportName(job.id),
      job.workItemId ? this.safeReportName(job.workItemId) : null,
    ].filter((v): v is string => Boolean(v));
    for (const file of candidates) {
      if (!/^[a-zA-Z0-9_-]+\.log$/.test(file)) continue;
      try {
        return sanitizeApsReport(await readFile(join(this.reportsDir(), file), 'utf8'));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
    }
    return null;
  }
  toPublicJob(job: JobRecord): PublicJobRecord {
    const rest = { ...job };
    delete (rest as Partial<JobRecord>).reportUrl;
    delete (rest as Partial<JobRecord>).reportFile;
    delete (rest as Partial<JobRecord>).inputs;
    return {
      ...rest,
      apsStatus: job.apsStatus ?? null,
      hasReport: Boolean(job.hasReport || job.reportFile || job.reportUrl),
      failedInstruction: job.failedInstruction ?? null,
      suggestedAction: job.suggestedAction ?? null,
    };
  }
  async usage(): Promise<{
    liveJobsSubmitted: number;
    geminiInputTokens: number;
    geminiOutputTokens: number;
    freeMonthlyMinutes: number | null;
    processingSecondsReported: number;
  }> {
    await this.load();
    const designs = Object.values(this.data.designs);
    return {
      liveJobsSubmitted: this.data.liveSubmissions,
      geminiInputTokens: designs.reduce((n, d) => n + d.usage.inputTokens, 0),
      geminiOutputTokens: designs.reduce((n, d) => n + d.usage.outputTokens, 0),
      freeMonthlyMinutes: null,
      processingSecondsReported: Object.values(this.data.jobs).reduce(
        (n, j) => n + (j.durationSeconds ?? 0),
        0,
      ),
    };
  }
}
