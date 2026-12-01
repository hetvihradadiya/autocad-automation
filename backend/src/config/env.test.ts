import { describe, expect, it } from 'vitest';
import { parseEnv } from './env.js';

describe('environment configuration', () => {
  it('starts in mock mode with safe defaults', () => {
    const env = parseEnv({});
    expect(env.PORT).toBe(5000);
    expect(env.GEMINI_MODE).toBe('mock');
    expect(env.CAD_MODE).toBe('mock');
    expect(env.APS_ALLOW_LIVE_GENERATION).toBe(false);
  });

  it('rejects invalid ports and modes', () => {
    expect(() => parseEnv({ PORT: '70000' })).toThrow();
    expect(() => parseEnv({ GEMINI_MODE: 'automatic' })).toThrow();
  });

  it('parses explicit numeric and boolean settings', () => {
    const env = parseEnv({ APS_MAX_LIVE_JOBS: '2', APS_ALLOW_LIVE_GENERATION: 'true' });
    expect(env.APS_MAX_LIVE_JOBS).toBe(2);
    expect(env.APS_ALLOW_LIVE_GENERATION).toBe(true);
  });
});
