import { GoogleGenAI } from '@google/genai';
import type { ConnectionStatus } from '@ai-cad/shared';
import type { AppEnv } from '../config/env.js';
import { AppError, isTimeout, upstreamStatus } from '../utils/errors.js';

// These model IDs have documented free-tier input and output pricing. Availability
// still depends on the user's project and must be checked with the provider.
export const FREE_TIER_CANDIDATES = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];

export class GeminiService {
  constructor(private readonly env: AppEnv) {}

  getStatus(): ConnectionStatus {
    const configured = Boolean(this.env.GEMINI_API_KEY);
    return {
      provider: 'gemini',
      mode: this.env.GEMINI_MODE,
      status: this.env.GEMINI_MODE === 'mock' ? 'mock' : configured ? 'ready' : 'unconfigured',
      configured,
      model: this.env.GEMINI_MODEL,
      message:
        this.env.GEMINI_MODE === 'mock'
          ? 'Mock mode; no Gemini request has been made.'
          : configured
            ? 'Credentials are configured but have not been tested.'
            : 'Set GEMINI_API_KEY in backend/.env.',
    };
  }

  async testConnection(): Promise<{ connection: ConnectionStatus; reply: string }> {
    if (this.env.GEMINI_MODE !== 'live') {
      throw new AppError(409, 'MOCK_MODE', 'Set GEMINI_MODE=live to request a live Gemini test.');
    }
    if (!this.env.GEMINI_API_KEY) {
      throw new AppError(422, 'GEMINI_NOT_CONFIGURED', 'Set GEMINI_API_KEY in backend/.env.');
    }

    const ai = new GoogleGenAI({
      apiKey: this.env.GEMINI_API_KEY,
      httpOptions: { timeout: 10000 },
    });

    try {
      const result = await ai.models.generateContent({
        model: this.env.GEMINI_MODEL,
        contents: 'Reply with exactly OK.',
        config: {
          maxOutputTokens: 8,
          abortSignal: AbortSignal.timeout(10000),
        },
      });
      return {
        connection: {
          ...this.getStatus(),
          status: 'connected',
          message: 'The configured model responded to an explicit test request.',
        },
        reply: result.text?.trim() ?? '',
      };
    } catch (error) {
      const status = upstreamStatus(error);
      if (status === 404 || (status === 400 && this.mentionsModel(error))) {
        const availability = await this.getAvailableFreeOptions(ai);
        throw new AppError(
          422,
          'GEMINI_MODEL_UNAVAILABLE',
          'The configured Gemini model is unavailable for this project.',
          {
            configuredModel: this.env.GEMINI_MODEL,
            availableFreeTierOptions: availability.options,
            availabilityChecked: availability.checked,
            documentedFreeTierCandidates: FREE_TIER_CANDIDATES,
          },
        );
      }
      if (
        status === 401 ||
        status === 403 ||
        (status === 400 &&
          error instanceof Error &&
          /api key|credential|permission/i.test(error.message))
      ) {
        throw new AppError(
          502,
          'GEMINI_AUTH_ERROR',
          'Gemini rejected the configured API key or project permissions.',
        );
      }
      if (status === 429) {
        throw new AppError(429, 'GEMINI_RATE_LIMITED', 'Gemini quota or rate limit was reached.');
      }
      if (isTimeout(error) || status === 408 || status === 504) {
        throw new AppError(504, 'GEMINI_TIMEOUT', 'The Gemini connection test timed out.');
      }
      throw new AppError(502, 'GEMINI_UNAVAILABLE', 'The Gemini connection test failed.');
    }
  }

  private mentionsModel(error: unknown): boolean {
    return error instanceof Error && /model|not found|unsupported/i.test(error.message);
  }

  private async getAvailableFreeOptions(
    ai: GoogleGenAI,
  ): Promise<{ options: string[]; checked: boolean }> {
    try {
      const options: string[] = [];
      const models = await ai.models.list();
      for await (const model of models) {
        const name = model.name?.replace(/^models\//, '');
        if (name && FREE_TIER_CANDIDATES.includes(name)) options.push(name);
      }
      return { options, checked: true };
    } catch {
      return { options: [], checked: false };
    }
  }
}
