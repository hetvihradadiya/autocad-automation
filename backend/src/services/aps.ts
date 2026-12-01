import type { ConnectionStatus } from '@ai-cad/shared';
import { z } from 'zod';
import type { AppEnv } from '../config/env.js';
import { AppError, isTimeout } from '../utils/errors.js';

const tokenSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive(),
});

const engineItemSchema = z.union([
  z.string().min(1),
  z.object({ id: z.string().min(1) }),
  z.object({ name: z.string().min(1) }),
]);
const enginePageSchema = z.union([
  z.object({ data: z.array(engineItemSchema), paginationToken: z.string().nullish() }),
  z.array(engineItemSchema),
]);
function safeResponseShape(value: unknown): Record<string, unknown> {
  if (Array.isArray(value)) return { kind: 'array', firstItemKind: typeof value[0] };
  if (typeof value !== 'object' || value === null) return { kind: typeof value };
  const record = value as Record<string, unknown>;
  const data = record.data;
  return {
    kind: 'object',
    keys: Object.keys(record).slice(0, 12),
    dataKind: Array.isArray(data) ? 'array' : typeof data,
    firstItemKind: Array.isArray(data) ? typeof data[0] : undefined,
    firstItemKeys:
      Array.isArray(data) && typeof data[0] === 'object' && data[0] !== null
        ? Object.keys(data[0] as Record<string, unknown>).slice(0, 12)
        : undefined,
  };
}

type Token = { value: string; expiresAt: number };

export class ApsService {
  private token?: Token;
  private pendingToken: Promise<Token> | undefined;

  constructor(private readonly env: AppEnv) {}

  getStatus(): ConnectionStatus {
    const configured = Boolean(this.env.APS_CLIENT_ID && this.env.APS_CLIENT_SECRET);
    return {
      provider: 'aps',
      mode: this.env.CAD_MODE,
      status: this.env.CAD_MODE === 'mock' ? 'mock' : configured ? 'ready' : 'unconfigured',
      configured,
      message:
        this.env.CAD_MODE === 'mock'
          ? 'Mock mode; no APS request has been made.'
          : configured
            ? 'Credentials are configured but have not been tested.'
            : 'Set APS_CLIENT_ID and APS_CLIENT_SECRET in backend/.env.',
    };
  }

  private requireLive(): void {
    if (this.env.CAD_MODE !== 'live') {
      throw new AppError(409, 'MOCK_MODE', 'Set CAD_MODE=live to request a live APS test.');
    }
    if (!this.env.APS_CLIENT_ID || !this.env.APS_CLIENT_SECRET) {
      throw new AppError(
        422,
        'APS_NOT_CONFIGURED',
        'Set APS_CLIENT_ID and APS_CLIENT_SECRET in backend/.env.',
      );
    }
  }

  async testConnection(): Promise<ConnectionStatus> {
    this.requireLive();
    await this.getAccessToken();
    return {
      ...this.getStatus(),
      status: 'connected',
      message: 'APS OAuth issued a token for the required code:all scope.',
    };
  }

  async listEngines(): Promise<{
    mode: 'mock' | 'live';
    engines: string[];
    autoCadEngines: string[];
  }> {
    if (this.env.CAD_MODE === 'mock') {
      return { mode: 'mock', engines: [], autoCadEngines: [] };
    }
    this.requireLive();
    const accessToken = await this.getAccessToken();
    const engines: string[] = [];
    let page = '';

    for (let count = 0; count < 20; count += 1) {
      const url = new URL(
        `https://developer.api.autodesk.com/da/${this.env.APS_REGION}/v3/engines`,
      );
      if (page) url.searchParams.set('page', page);

      let response: globalThis.Response;
      try {
        response = await fetch(url, {
          headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(10000),
        });
      } catch (error) {
        throw this.mapError(error, 'engines');
      }
      if (!response.ok) throw this.mapResponse(response.status, 'engines');
      const raw = await this.readJson(response, 'engines');
      const parsed = enginePageSchema.safeParse(raw);
      if (!parsed.success) {
        throw new AppError(
          502,
          'APS_BAD_RESPONSE',
          'APS returned an unsupported engines response shape.',
          safeResponseShape(raw),
        );
      }
      const items = Array.isArray(parsed.data) ? parsed.data : parsed.data.data;
      engines.push(
        ...items.map((item) =>
          typeof item === 'string' ? item : 'id' in item ? item.id : item.name,
        ),
      );
      page = Array.isArray(parsed.data) ? '' : (parsed.data.paginationToken ?? '');
      if (!page) {
        return {
          mode: 'live',
          engines,
          autoCadEngines: engines.filter((engine) => /^Autodesk\.AutoCAD\+/i.test(engine)),
        };
      }
    }
    throw new AppError(
      502,
      'APS_PAGINATION_LIMIT',
      'APS engines response exceeded the page limit.',
    );
  }

  async getAccessToken(): Promise<string> {
    this.requireLive();
    if (this.token && this.token.expiresAt > Date.now()) return this.token.value;
    if (!this.pendingToken) {
      this.pendingToken = this.fetchToken().finally(() => {
        this.pendingToken = undefined;
      });
    }
    this.token = await this.pendingToken;
    return this.token.value;
  }

  private async fetchToken(): Promise<Token> {
    const authorization = Buffer.from(
      `${this.env.APS_CLIENT_ID}:${this.env.APS_CLIENT_SECRET}`,
    ).toString('base64');
    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      scope: 'code:all data:read data:write data:create bucket:create bucket:read',
    });

    let response: globalThis.Response;
    try {
      response = await fetch('https://developer.api.autodesk.com/authentication/v2/token', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authorization}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body,
        signal: AbortSignal.timeout(10000),
      });
    } catch (error) {
      throw this.mapError(error, 'authentication');
    }

    if (!response.ok) throw this.mapResponse(response.status, 'authentication');
    const parsed = tokenSchema.safeParse(await this.readJson(response, 'authentication'));
    if (!parsed.success) {
      throw new AppError(502, 'APS_BAD_RESPONSE', 'APS returned an invalid token response.');
    }
    return {
      value: parsed.data.access_token,
      expiresAt: Date.now() + Math.max(0, parsed.data.expires_in - 60) * 1000,
    };
  }

  private async readJson(response: globalThis.Response, operation: string): Promise<unknown> {
    try {
      return await response.json();
    } catch (error) {
      if (isTimeout(error)) throw this.mapError(error, operation);
      throw new AppError(502, 'APS_BAD_RESPONSE', `APS returned invalid JSON for ${operation}.`);
    }
  }

  private mapError(error: unknown, operation: string): AppError {
    if (isTimeout(error)) return new AppError(504, 'APS_TIMEOUT', `APS ${operation} timed out.`);
    return new AppError(502, 'APS_UNAVAILABLE', `APS ${operation} could not be reached.`);
  }

  private mapResponse(status: number, operation: string): AppError {
    if (status === 401 || status === 403) {
      return new AppError(
        502,
        'APS_AUTH_ERROR',
        `APS rejected the ${operation} request or its credentials.`,
      );
    }
    if (status === 429) return new AppError(429, 'APS_RATE_LIMITED', 'APS rate limit was reached.');
    if (status === 408 || status === 504)
      return new AppError(504, 'APS_TIMEOUT', `APS ${operation} timed out.`);
    return new AppError(502, 'APS_UPSTREAM_ERROR', `APS ${operation} failed.`);
  }
}
