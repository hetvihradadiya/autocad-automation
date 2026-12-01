const base = process.env.API_URL ?? 'http://localhost:5000/api';

async function get(path) {
  const response = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(3000) });
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}`);
  const body = await response.json();
  if (body.success !== true || typeof body.requestId !== 'string') {
    throw new Error(`${path} returned an invalid API envelope`);
  }
  return body.data;
}

try {
  const health = await get('/health');
  const gemini = await get('/connections/gemini');
  const aps = await get('/connections/aps');
  if (health.status !== 'ok') throw new Error('Backend is not healthy');
  console.log(JSON.stringify({ health: health.status, gemini: gemini.status, aps: aps.status }));
  console.log('Status routes respond; external credentials were not tested.');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Local smoke check failed');
  process.exitCode = 1;
}
