import { randomUUID } from 'node:crypto';
import type { AppEnv } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { ApsService } from './aps.js';
import { ApsClient } from './cad/aps-client.js';
import { OssStorage } from './cad/oss.js';

type Job = { workItemId: string; outputKey: string; status: string; created: number };
const jobs = new Map<string, Job>();
const script = '_FILEDIA\n0\n_CMDDIA\n0\n_ZOOM\n_E\n_SAVEAS\n2018\ntextile.dwg\n';

export class TextileDwg {
  private aps: ApsService;
  private client: ApsClient;
  private oss: OssStorage;
  constructor(private env: AppEnv) {
    this.aps = new ApsService(env);
    this.client = new ApsClient(env, this.aps);
    this.oss = new OssStorage(env, this.client);
  }
  private async activity(): Promise<string> {
    const full = this.env.APS_TEXTILE_ACTIVITY_ID.trim();
    if (!full) return this.createActivity();
    if (!/^[A-Za-z0-9_]+\.[A-Za-z0-9_]+\+prod$/.test(full))
      throw new AppError(
        422,
        'APS_TEXTILE_ACTIVITY_INVALID',
        'APS_TEXTILE_ACTIVITY_ID must end in +prod.',
      );
    const existing = await this.client.request(
      'GET',
      this.client.da(`/activities/${encodeURIComponent(full)}`),
    );
    const item = existing as {
      parameters?: Record<string, { verb?: string; localName?: string }>;
      commandLine?: string[];
    };
    if (
      !item.parameters ||
      item.parameters.InputDxf?.verb !== 'get' ||
      item.parameters.OutputDwg?.verb !== 'put' ||
      item.parameters.OutputDwg.localName !== 'textile.dwg' ||
      !item.commandLine?.some(
        (v) => v.includes('$(args[InputDxf].path)') && v.includes('$(args[Script].path)'),
      )
    )
      throw new AppError(
        422,
        'APS_ACTIVITY_MISMATCH',
        'The configured Activity must open InputDxf and write textile.dwg using Script.',
      );
    return full;
  }
  private async createActivity(): Promise<string> {
    const raw = await this.client.request('GET', this.client.da('/forgeapps/me'));
    const owner = typeof raw === 'string' ? raw : (raw as { nickname?: string }).nickname;
    if (!owner || !/^[A-Za-z0-9_]{1,64}$/.test(owner))
      throw new AppError(502, 'APS_BAD_RESPONSE', 'APS returned an invalid app owner.');
    const name = 'TextileDxfToDwg';
    const full = `${owner}.${name}+prod`;
    const existing = await this.client.request(
      'GET',
      this.client.da(`/activities/${encodeURIComponent(full)}`),
      undefined,
      true,
    );
    if (existing) {
      const item = existing as {
        parameters?: Record<string, { verb?: string; localName?: string }>;
        commandLine?: string[];
      };
      if (
        item.parameters?.InputDxf?.verb !== 'get' ||
        item.parameters?.OutputDwg?.localName !== 'textile.dwg' ||
        !item.commandLine?.some((v) => v.includes('$(args[InputDxf].path)'))
      )
        throw new AppError(
          409,
          'APS_ACTIVITY_MISMATCH',
          'Existing TextileDxfToDwg Activity is incompatible.',
        );
      return full;
    }
    const available = await this.aps.listEngines();
    const engine = this.env.APS_ENGINE_ID || available.autoCadEngines.sort().at(-1);
    if (!engine || !available.autoCadEngines.includes(engine))
      throw new AppError(422, 'APS_ENGINE_UNAVAILABLE', 'No AutoCAD engine is available.');
    const created = (await this.client.request('POST', this.client.da('/activities'), {
      id: name,
      engine,
      appbundles: [],
      description: 'Convert validated textile DXF into native DWG',
      commandLine: [
        '$(engine.path)\\accoreconsole.exe /i "$(args[InputDxf].path)" /s "$(args[Script].path)"',
      ],
      parameters: {
        InputDxf: { verb: 'get', localName: 'textile.dxf', required: true },
        Script: { verb: 'get', localName: 'convert.scr', required: true },
        OutputDwg: { verb: 'put', localName: 'textile.dwg', required: true },
      },
    })) as { version?: number };
    if (!created.version)
      throw new AppError(502, 'APS_BAD_RESPONSE', 'APS did not return the Activity version.');
    await this.client.request('POST', this.client.da(`/activities/${name}/aliases`), {
      id: 'prod',
      version: created.version,
    });
    return full;
  }
  async submit(dxf: Buffer, approved: boolean): Promise<string> {
    if (!approved)
      throw new AppError(
        403,
        'APPROVAL_REQUIRED',
        'Confirm the live Autodesk conversion before submitting.',
      );
    if (this.env.CAD_MODE !== 'live' || !this.env.APS_ALLOW_LIVE_GENERATION)
      throw new AppError(
        403,
        'LIVE_DISABLED',
        'Enable CAD_MODE=live and APS_ALLOW_LIVE_GENERATION to download native DWG.',
      );
    if (!this.env.APS_BUCKET_KEY)
      throw new AppError(422, 'APS_BUCKET_REQUIRED', 'Configure APS_BUCKET_KEY.');
    const activityId = await this.activity();
    await this.oss.ensureBucket();
    const inputKey = this.oss.key('dxf');
    const scriptKey = this.oss.key('scr');
    const outputKey = this.oss.key('dwg');
    await this.oss.upload(inputKey, dxf);
    await this.oss.upload(scriptKey, Buffer.from(script));
    const token = await this.aps.getAccessToken();
    const input = (key: string) => ({
      url: this.oss.urn(key),
      headers: { Authorization: `Bearer ${token}` },
    });
    const result = (await this.client.request('POST', this.client.da('/workitems'), {
      activityId,
      arguments: {
        InputDxf: input(inputKey),
        Script: input(scriptKey),
        OutputDwg: {
          url: this.oss.urn(outputKey),
          verb: 'put',
          headers: { Authorization: `Bearer ${token}` },
        },
      },
    })) as { id?: string; status?: string };
    if (!result.id)
      throw new AppError(502, 'APS_BAD_RESPONSE', 'APS did not return a WorkItem ID.');
    const id = randomUUID();
    jobs.set(id, {
      workItemId: result.id,
      outputKey,
      status: result.status ?? 'pending',
      created: Date.now(),
    });
    return id;
  }
  private job(id: string): Job {
    const job = jobs.get(id);
    if (!job || Date.now() - job.created > 3_600_000)
      throw new AppError(404, 'JOB_NOT_FOUND', 'DWG conversion job was not found.');
    return job;
  }
  async status(id: string): Promise<string> {
    const job = this.job(id);
    if (job.status === 'success' || job.status.startsWith('failed')) return job.status;
    const result = (await this.client.request(
      'GET',
      this.client.da(`/workitems/${encodeURIComponent(job.workItemId)}`),
    )) as { status?: string };
    job.status = result.status ?? 'pending';
    return job.status;
  }
  async download(id: string): Promise<Buffer> {
    if ((await this.status(id)) !== 'success')
      throw new AppError(
        409,
        'DWG_NOT_READY',
        'Autodesk conversion has not completed successfully.',
      );
    const data = await this.oss.download(this.job(id).outputKey);
    if (data.length < 1024 || data.toString('ascii', 0, 4) !== 'AC10')
      throw new AppError(502, 'DWG_INVALID', 'Autodesk returned an empty or invalid DWG.');
    return data;
  }
}
