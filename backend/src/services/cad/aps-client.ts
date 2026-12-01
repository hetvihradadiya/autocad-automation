import { z } from 'zod';
import type { AppEnv } from '../../config/env.js';
import { ApsService } from '../aps.js';
import { AppError, isTimeout } from '../../utils/errors.js';
export class ApsClient {
  constructor(
    private readonly env: AppEnv,
    private readonly aps: ApsService,
  ) {}
  da(path: string): string {
    return `https://developer.api.autodesk.com/da/${this.env.APS_REGION}/v3${path}`;
  }
  oss(path: string): string {
    return `https://developer.api.autodesk.com/oss/v2${path}`;
  }
  async request(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    url: string,
    body?: unknown,
    allow404 = false,
  ): Promise<unknown> {
    if (!url.startsWith(this.da('/')) && !url.startsWith(this.oss('/')))
      throw new AppError(500, 'UNSAFE_URL', 'Unsupported APS URL.');
    const token = await this.aps.getAccessToken();
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      throw new AppError(
        isTimeout(error) ? 504 : 502,
        'APS_UNAVAILABLE',
        'APS request failed or timed out.',
      );
    }
    if (allow404 && response.status === 404) return null;
    if (!response.ok)
      throw new AppError(
        response.status === 429 ? 429 : 502,
        response.status === 429 ? 'APS_RATE_LIMITED' : 'APS_UPSTREAM_ERROR',
        `APS ${method} request returned HTTP ${response.status}.`,
      );
    if (
      method === 'DELETE' ||
      response.status === 204 ||
      response.headers.get('content-length') === '0'
    )
      return null;
    try {
      return await response.json();
    } catch {
      throw new AppError(502, 'APS_BAD_RESPONSE', 'APS returned invalid JSON.');
    }
  }
  async parse<T>(
    schema: z.ZodType<T>,
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    url: string,
    body?: unknown,
  ): Promise<T> {
    const value = await this.request(method, url, body);
    const result = schema.safeParse(value);
    if (!result.success)
      throw new AppError(502, 'APS_BAD_RESPONSE', 'APS response failed validation.');
    return result.data;
  }
}
