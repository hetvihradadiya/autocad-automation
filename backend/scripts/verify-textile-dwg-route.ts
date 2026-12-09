import { readFile } from 'node:fs/promises';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { fixturePath } from './fixture-path.js';

const fixture = process.argv[2];
if (!fixture) throw new Error('Pass a textile CAD request fixture JSON path.');
const payload = JSON.parse(await readFile(await fixturePath(fixture, '.json'), 'utf8'));
const response = await request(createApp(parseEnv({ GEMINI_MODE: 'mock', CAD_MODE: 'mock' })))
  .post('/api/textiles/export/dwg')
  .send(payload)
  .buffer(true)
  .parse((res, callback) => {
    const chunks: Buffer[] = [];
    res.on('data', (chunk: Buffer) => chunks.push(chunk));
    res.on('end', () => callback(null, Buffer.concat(chunks)));
  });
if (
  response.status !== 200 ||
  !Buffer.isBuffer(response.body) ||
  response.body.length < 1024 ||
  response.body.toString('ascii', 0, 4) !== 'AC10'
)
  throw new Error(
    `DWG HTTP download failed: HTTP ${response.status} ${String(response.text ?? '').slice(0, 200)}`,
  );
console.log(`DWG HTTP download verified: ${response.body.length} bytes`);
