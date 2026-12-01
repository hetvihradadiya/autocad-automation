import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseEnv } from '../config/env.js';
import { ApsService } from './aps.js';

afterEach(() => vi.unstubAllGlobals());

describe('APS connection service', () => {
  it('uses OAuth v2 with code:all, caches the token, and lists AutoCAD engines', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fakeFetch = vi.fn(async (url: string | URL, init: RequestInit = {}) => {
      calls.push({ url: String(url), init });
      if (String(url).includes('/authentication/v2/token')) {
        return Response.json({ access_token: 'test-token', expires_in: 3600 });
      }
      return Response.json({
        data: ['Autodesk.AutoCAD+99', 'Autodesk.Revit+99'],
        paginationToken: '',
      });
    });
    vi.stubGlobal('fetch', fakeFetch);

    const service = new ApsService(
      parseEnv({ CAD_MODE: 'live', APS_CLIENT_ID: 'id', APS_CLIENT_SECRET: 'secret' }),
    );
    const status = await service.testConnection();
    const engines = await service.listEngines();

    expect(status.status).toBe('connected');
    expect(engines.autoCadEngines).toEqual(['Autodesk.AutoCAD+99']);
    expect(calls).toHaveLength(2);
    expect(calls[0]?.url).toBe('https://developer.api.autodesk.com/authentication/v2/token');
    expect(String(calls[0]?.init.body)).toContain('scope=code%3Aall');
    expect(calls[1]?.url).toBe('https://developer.api.autodesk.com/da/us-east/v3/engines');
  });

  it('does not call APS in mock mode', async () => {
    const fakeFetch = vi.fn();
    vi.stubGlobal('fetch', fakeFetch);
    const service = new ApsService(parseEnv({}));
    expect(await service.listEngines()).toEqual({
      mode: 'mock',
      engines: [],
      autoCadEngines: [],
    });
    expect(fakeFetch).not.toHaveBeenCalled();
  });
});
