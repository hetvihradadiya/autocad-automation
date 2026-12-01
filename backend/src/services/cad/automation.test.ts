import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseEnv } from '../../config/env.js';
import { ApsService } from '../aps.js';
import { mockAnalysis } from './analyze.js';
import { ApsClient } from './aps-client.js';
import { CadAutomation, chooseAutoCadEngine } from './automation.js';
import { OssStorage } from './oss.js';
import { CadStore } from './store.js';

const tempDirs: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const dir of tempDirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

describe('APS setup engine selection', () => {
  it('selects the newest discovered AutoCAD engine without a hardcoded version', () => {
    expect(
      chooseAutoCadEngine([
        'Autodesk.AutoCAD+24_3',
        'Autodesk.Revit+2026',
        'Autodesk.AutoCAD+26_0',
        'Autodesk.AutoCAD+25_1',
      ]),
    ).toBe('Autodesk.AutoCAD+26_0');
  });
  it('reports no engine when APS offers no AutoCAD engine', () => {
    expect(chooseAutoCadEngine(['Autodesk.Revit+2026'])).toBeNull();
  });
});

it('provisions identifiers when the bucket, engine, activity and seed are initially blank', async () => {
  const env = parseEnv({ CAD_MODE: 'live', APS_CLIENT_ID: 'test_client' });
  const aps = new ApsService(env);
  vi.spyOn(aps, 'testConnection').mockResolvedValue(
    {} as Awaited<ReturnType<ApsService['testConnection']>>,
  );
  vi.spyOn(aps, 'listEngines').mockResolvedValue({
    mode: 'live',
    engines: ['Autodesk.AutoCAD+26_0'],
    autoCadEngines: ['Autodesk.AutoCAD+26_0'],
  });
  const ensureBucket = vi.spyOn(OssStorage.prototype, 'ensureBucket').mockResolvedValue();
  vi.spyOn(ApsClient.prototype, 'request').mockImplementation(async (method, url) => {
    if (url.endsWith('/forgeapps/me')) return 'owner';
    if (url.endsWith('/activities/owner.AiCadStudio%2Bprod')) return null;
    if (method === 'POST' && url.endsWith('/activities'))
      return { id: 'owner.AiCadStudio', version: 1, engine: 'Autodesk.AutoCAD+26_0' };
    if (url.endsWith('/activities/AiCadStudio/aliases/prod')) return null;
    if (method === 'POST' && url.endsWith('/activities/AiCadStudio/aliases')) return {};
    throw new Error(`Unexpected APS request: ${method} ${url}`);
  });

  const result = await new CadAutomation(env, aps, new CadStore()).setup();
  expect(result).toMatchObject({
    engine: 'Autodesk.AutoCAD+26_0',
    activityId: 'owner.AiCadStudio+prod',
    engineSelection: 'discovered',
  });
  expect(result.bucket).toMatch(/^aicad-[0-9a-f-]{36}$/);
  expect(ensureBucket).toHaveBeenCalledOnce();
});

it('submits Core Console script without PDF/adskDebug by default and saves sanitized failure reports', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ai-cad-auto-'));
  tempDirs.push(dir);
  const seedPath = join(dir, 'seed.dwg');
  await writeFile(seedPath, Buffer.concat([Buffer.from('AC1018'), Buffer.alloc(1024)]));

  const env = parseEnv({
    CAD_MODE: 'live',
    APS_ALLOW_LIVE_GENERATION: 'true',
    APS_CLIENT_ID: 'test_client',
    APS_CLIENT_SECRET: 'test_secret',
    APS_ACTIVITY_ID: 'owner.AiCadStudio+prod',
    APS_BUCKET_KEY: 'test-bucket',
    APS_INPUT_TEMPLATE_PATH: seedPath,
  });
  const store = new CadStore(join(dir, 'state.json'));
  const design = await store.create(
    'plate width 200 mm height 100 mm mounting holes of diameter 10 mm hole offset 15 mm',
    mockAnalysis(
      'plate width 200 mm height 100 mm mounting holes of diameter 10 mm hole offset 15 mm',
    ),
    { mode: 'mock', inputTokens: 0, outputTokens: 0 },
  );

  const aps = new ApsService(env);
  vi.spyOn(aps, 'getAccessToken').mockResolvedValue('mock-token');
  const uploaded: Array<{ key: string; body: string }> = [];
  vi.spyOn(OssStorage.prototype, 'upload').mockImplementation(async (key, buf) => {
    uploaded.push({ key, body: buf.toString('utf8') });
  });
  vi.spyOn(OssStorage.prototype, 'remove').mockResolvedValue();

  let submittedPayload: Record<string, unknown> | undefined;
  vi.spyOn(ApsClient.prototype, 'request').mockImplementation(async (method, url, body) => {
    if (method === 'POST' && url.endsWith('/workitems')) {
      submittedPayload = body as Record<string, unknown>;
      return { id: 'wi-123', status: 'pending' };
    }
    if (method === 'GET' && url.endsWith('/workitems/wi-123')) {
      return {
        id: 'wi-123',
        status: 'failedInstructions',
        reportUrl:
          'https://dasprod-store.s3.us-east-1.amazonaws.com/wi-123/report?X-Amz-Signature=SECRET',
        stats: {
          timeInstructionsStarted: '2026-12-01T12:00:00.000Z',
          timeInstructionsEnded: '2026-12-01T12:00:02.500Z',
        },
      };
    }
    throw new Error(`Unexpected APS request: ${method} ${url}`);
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(
          [
            '[12/01/2026 12:00:01] Command: (command "_.SAVEAS" "2018" "design.dwg")',
            '[12/01/2026 12:00:01] Unknown command "BADCMD".',
            '"reportUrl": "https://dasprod-store.s3.us-east-1.amazonaws.com/wi-123/report?X-Amz-Signature=SECRET"',
          ].join('\n'),
          { status: 200 },
        ),
    ),
  );

  const automation = new CadAutomation(env, aps, store);
  const submitted = await automation.submit(design);
  const args = submittedPayload?.arguments as Record<string, unknown>;
  expect(args.OutputPdf).toBeUndefined();
  expect(args.adskDebug).toBeUndefined();
  const scrUpload = uploaded.find((u) => u.key.endsWith('.scr'));
  expect(scrUpload?.body).toContain('_.SAVEAS');
  expect(scrUpload?.body).not.toContain('vlax-get-acad-object');

  const polled = await automation.poll(submitted);
  expect(polled.status).toBe('failed');
  expect(polled.apsStatus).toBe('failedInstructions');
  expect(polled.durationSeconds).toBe(2.5);
  expect(polled.failedInstruction).toContain('Unknown command');
  expect(polled.hasReport).toBe(true);
  const publicJob = store.toPublicJob(polled);
  expect('reportUrl' in publicJob).toBe(false);
  const report = await automation.getReport(polled);
  expect(report).not.toContain('X-Amz-Signature=SECRET');
  expect(report).toContain('?[REDACTED]');
});
