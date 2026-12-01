import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import { parseEnv } from '../../config/env.js';

const app = createApp(parseEnv({ NODE_ENV: 'test' }));

describe('API foundation', () => {
  it('returns a healthy response with a request ID', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.headers['x-request-id']).toBe(response.body.requestId);
    expect(response.body).toMatchObject({
      success: true,
      data: { service: 'ai-cad-backend', status: 'ok', environment: 'test' },
    });
  });

  it('reports mock connections without contacting providers', async () => {
    const gemini = await request(app).get('/api/connections/gemini');
    const aps = await request(app).get('/api/connections/aps');
    const engines = await request(app).get('/api/aps/engines');
    expect(gemini.body.data.status).toBe('mock');
    expect(gemini.body.data.configured).toBe(false);
    expect(aps.body.data.status).toBe('mock');
    expect(aps.body.data.configured).toBe(false);
    expect(engines.body.data).toEqual({ mode: 'mock', engines: [], autoCadEngines: [] });
  });

  it('rejects oversized JSON bodies with a consistent error response', async () => {
    const response = await request(app)
      .post('/api/connections/gemini/test')
      .send({ payload: 'x'.repeat(40_000) });
    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(response.body.requestId).toBe(response.headers['x-request-id']);
  });

  it('rejects live tests in mock mode and handles unknown routes', async () => {
    const liveTest = await request(app).post('/api/connections/gemini/test');
    const missing = await request(app).get('/api/missing');
    expect(liveTest.status).toBe(409);
    expect(liveTest.body.error.code).toBe('MOCK_MODE');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });
});
