import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import { parseEnv } from '../../config/env.js';
import { CadStore } from '../../services/cad/store.js';
const folders: string[] = [];
afterEach(async () => {
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});
describe('mock CAD API', () => {
  it('analyzes, edits, validates, persists and downloads only genuine fixture output', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'ai-cad-test-'));
    folders.push(folder);
    const app = createApp(parseEnv({}), new CadStore(join(folder, 'state.json')));
    const prompt =
      'Create a rectangular mechanical plate of width 200 mm and height 100 mm with four mounting holes of diameter 10 mm. Place each hole centre 15 mm from its nearest two edges. Add a central hole of diameter 40 mm.';
    const analyzed = await request(app).post('/api/designs/analyze').send({ prompt }).expect(201);
    expect(analyzed.body.data.analysis.status).toBe('ready');
    const id = analyzed.body.data.id as string;
    const geometry = await request(app).get(`/api/designs/${id}/geometry`).expect(200);
    expect(
      geometry.body.data.geometry.entities.filter(
        (e: { kind: string; layer: string }) => e.kind === 'circle' && e.layer === 'HOLES',
      ),
    ).toHaveLength(5);
    const invalid = await request(app)
      .patch(`/api/designs/${id}/parameters`)
      .send({ parameters: { centralHoleDiameter: 190 } })
      .expect(422);
    expect(invalid.body.error.code).toBe('INVALID_GEOMETRY');
    const edited = await request(app)
      .patch(`/api/designs/${id}/parameters`)
      .send({ parameters: { width: 250, centralHoleDiameter: null } })
      .expect(200);
    expect(edited.body.data.version).toBe(2);
    expect(
      (await request(app).get(`/api/designs/${id}`).expect(200)).body.data.analysis.parameters
        .width,
    ).toBe(250);
    const job = await request(app)
      .post(`/api/designs/${id}/generate`)
      .send({ version: 2 })
      .expect(201);
    expect(job.body.data.job.status).toBe('mock_complete');
    expect((await request(app).get(`/api/designs/${id}/download/dxf`).expect(200)).text).toContain(
      'LWPOLYLINE',
    );
    await request(app).get(`/api/designs/${id}/download/dwg`).expect(404);
    await request(app).get(`/api/designs/${id}/download/pdf`).expect(404);
    expect((await request(app).get('/api/usage').expect(200)).body.data.liveJobsSubmitted).toBe(0);
  });
});

describe('live execution guard', () => {
  it('refuses an unapproved WorkItem before any APS request', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'ai-cad-guard-'));
    folders.push(folder);
    const app = createApp(
      parseEnv({ CAD_MODE: 'live', APS_ALLOW_LIVE_GENERATION: 'false' }),
      new CadStore(join(folder, 'state.json')),
    );
    const prompt =
      'plate width 200 mm height 100 mm mounting holes of diameter 10 mm hole offset 15 mm';
    const result = await request(app).post('/api/designs/analyze').send({ prompt }).expect(201);
    const response = await request(app)
      .post(`/api/designs/${result.body.data.id}/generate`)
      .send({ version: 1, confirmLive: true })
      .expect(403);
    expect(response.body.error.code).toBe('LIVE_CONFIRMATION_REQUIRED');
    expect((await request(app).get('/api/usage').expect(200)).body.data.liveJobsSubmitted).toBe(0);
  });

  it('returns public job failure details without signed URLs and serves a sanitized report', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'ai-cad-report-'));
    folders.push(folder);
    const store = new CadStore(join(folder, 'state.json'));
    const design = await store.create(
      'plate width 200 mm height 100 mm mounting holes of diameter 10 mm hole offset 15 mm',
      {
        status: 'ready',
        designType: 'rectangular_plate',
        units: 'mm',
        parameters: {
          width: 200,
          height: 100,
          holeDiameter: 10,
          edgeOffset: 15,
          centralHoleDiameter: null,
          outerDiameter: null,
          innerDiameter: null,
          boltCircleDiameter: null,
          boltHoleCount: null,
          boltHoleDiameter: null,
          length: null,
          wallThickness: null,
          doorWidth: null,
          doorPosition: null,
          windowWidth: null,
          windowPosition: null,
        },
        missingFields: [],
        clarificationQuestion: null,
        warnings: [],
        requestedFormats: ['dwg', 'dxf'],
      },
      { mode: 'mock', inputTokens: 0, outputTokens: 0 },
    );
    const job = await store.createJob(design, 'live', 5);
    await store.saveReport(
      job.id,
      '[12/01/2026 12:50:57] Command: (setq x (vlax-get-acad-object))\n[12/01/2026 12:50:57] ; error: bad argument type: VLA-OBJECT nil\nhttps://dasprod-store.s3.us-east-1.amazonaws.com/x?X-Amz-Signature=SECRET',
    );
    await store.updateJob(job.id, {
      status: 'failed',
      workItemId: 'wi-test-1',
      reportUrl: 'https://dasprod-store.s3.us-east-1.amazonaws.com/x?X-Amz-Signature=SECRET',
      error: 'APS WorkItem status: failedInstructions',
    });

    const app = createApp(parseEnv({}), store);
    const jobRes = await request(app).get(`/api/jobs/${job.id}`).expect(200);
    expect(jobRes.body.data.apsStatus).toBe('failedInstructions');
    expect(jobRes.body.data.failedInstruction).toContain('vlax-get-acad-object');
    expect(jobRes.body.data.hasReport).toBe(true);
    expect(jobRes.body.data.reportUrl).toBeUndefined();

    const reportRes = await request(app).get(`/api/jobs/${job.id}/report`).expect(200);
    expect(reportRes.text).toContain('?[REDACTED]');
    expect(reportRes.text).not.toContain('X-Amz-Signature=SECRET');
  });
});
