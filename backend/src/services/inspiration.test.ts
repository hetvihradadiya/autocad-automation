import { validateTextile } from '@ai-cad/shared';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { parseEnv } from '../config/env.js';
import { referenceImage, variations } from './inspiration.js';
import { generateTextile } from './textile.js';
const env = parseEnv({ GEMINI_MODE: 'mock', NODE_ENV: 'test' });
describe('inspiration', () => {
  it('rejects mislabeled files before conversion', async () => {
    await expect(
      referenceImage(Buffer.from('not a drawing').toString('base64'), 'dwg'),
    ).rejects.toMatchObject({ code: 'INVALID_FILE' });
  });
  it('never presents mock mode as image analysis', async () => {
    const response = await request(createApp(env))
      .post('/api/inspiration/generate')
      .send({ kind: 'png', data: 'a'.repeat(20), count: 12 });
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('LIVE_ANALYSIS_REQUIRED');
  });
  it('rejects counts outside the requested range', async () => {
    const response = await request(createApp(env))
      .post('/api/inspiration/generate')
      .send({ kind: 'png', data: 'a'.repeat(20), count: 16 });
    expect(response.status).toBe(400);
  });
  it('returns distinct validated designs without mutating the source', async () => {
    const { design } = await generateTextile(
      env,
      'floral bedsheet with pink flowers and sage leaves',
    );
    const before = JSON.stringify(design);
    const results = variations(validateTextile(design), 15);
    expect(results).toHaveLength(15);
    expect(new Set(results.map((d) => JSON.stringify(d))).size).toBe(15);
    expect(JSON.stringify(design)).toBe(before);
  });
});
