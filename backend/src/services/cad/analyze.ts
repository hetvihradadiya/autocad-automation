import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import {
  analysisSchema,
  emptyParameters,
  requiredFields,
  type Analysis,
  type Parameters,
} from '@ai-cad/shared';
import type { AppEnv } from '../../config/env.js';
import { AppError, isTimeout, upstreamStatus } from '../../utils/errors.js';

export type Usage = { inputTokens: number; outputTokens: number; mode: 'mock' | 'live' };
function measure(prompt: string, expressions: string[]): number | null {
  for (const expression of expressions) {
    const match = prompt.match(
      new RegExp(`(?:${expression})\\s*(?:of|=|:)?\\s*(\\d+(?:\\.\\d+)?)\\s*(mm|cm|m)?\\b`, 'i'),
    );
    if (match) {
      const v = Number(match[1]);
      return (
        v * (match[2]?.toLowerCase() === 'm' ? 1000 : match[2]?.toLowerCase() === 'cm' ? 10 : 1)
      );
    }
  }
  return null;
}
export function mockAnalysis(prompt: string): Analysis {
  const text = prompt.toLowerCase();
  const complex =
    /\b(?:turbine|engine|assembly|multi[- ]storey|structural|manufacturing-ready|construction-ready)\b/.test(
      text,
    );
  const type = complex
    ? null
    : text.includes('plate')
      ? 'rectangular_plate'
      : text.includes('flange')
        ? 'circular_flange'
        : text.includes('room')
          ? 'architectural_room'
          : null;
  const p: Parameters = { ...emptyParameters };
  if (type === 'rectangular_plate') {
    p.width = measure(text, ['width']);
    p.height = measure(text, ['height']);
    p.holeDiameter = measure(text, ['(?:mounting )?holes? (?:of )?diameter', 'hole diameter']);
    p.edgeOffset = measure(text, ['edge offset', 'hole offset']);
    if (p.edgeOffset === null) {
      const m = text.match(/(?:hole centre|hole center)\s*(\d+(?:\.\d+)?)\s*(mm|cm|m)?\s*from/);
      if (m) p.edgeOffset = Number(m[1]) * (m[2] === 'm' ? 1000 : m[2] === 'cm' ? 10 : 1);
    }
    p.centralHoleDiameter = measure(text, [
      'central hole (?:of )?diameter',
      'central hole diameter',
    ]);
    if (/(?:remove|without|no) (?:the )?central hole/.test(text)) p.centralHoleDiameter = null;
  } else if (type === 'circular_flange') {
    p.outerDiameter = measure(text, ['outer diameter']);
    p.innerDiameter = measure(text, ['inner diameter']);
    p.boltCircleDiameter = measure(text, ['bolt circle diameter', 'bcd']);
    p.boltHoleDiameter = measure(text, ['bolt hole diameter', 'bolt holes? (?:of )?diameter']);
    const count = text.match(/(?:bolt hole count|with)\s*(\d+)\s*(?:bolt )?holes?/);
    p.boltHoleCount = count ? Number(count[1]) : null;
  } else if (type === 'architectural_room') {
    p.width = measure(text, ['width']);
    p.length = measure(text, ['length']);
    p.wallThickness = measure(text, ['wall thickness']);
    p.doorWidth = measure(text, ['door width']);
    p.doorPosition = measure(text, ['door position']);
    p.windowWidth = measure(text, ['window width']);
    p.windowPosition = measure(text, ['window position']);
  }
  const missing = type ? requiredFields[type].filter((k) => p[k] === null) : [];
  return analysisSchema.parse({
    status: !type ? 'unsupported' : missing.length ? 'clarification_required' : 'ready',
    designType: type,
    units: 'mm',
    parameters: p,
    missingFields: missing,
    clarificationQuestion: missing.length ? `Specify ${missing.join(', ')} in millimetres.` : null,
    warnings: type
      ? ['Mock extraction uses a small set of prompt patterns; review all parameters.']
      : ['Only rectangular plates, circular flanges, and simple rooms are supported.'],
    requestedFormats: ['dwg', 'dxf', 'pdf'],
  });
}
export class CadAnalyzer {
  constructor(private readonly env: AppEnv) {}
  async analyze(
    prompt: string,
    previous?: Analysis,
  ): Promise<{ analysis: Analysis; usage: Usage }> {
    if (prompt.length < 8 || prompt.length > 2000)
      throw new AppError(400, 'INVALID_PROMPT', 'Prompt must contain 8 to 2000 characters.');
    if (this.env.GEMINI_MODE === 'mock') {
      const prefix = previous?.designType?.replaceAll('_', ' ') ?? '';
      return {
        analysis: mockAnalysis(`${prefix} ${prompt}`.trim()),
        usage: { inputTokens: 0, outputTokens: 0, mode: 'mock' },
      };
    }
    if (!this.env.GEMINI_API_KEY)
      throw new AppError(422, 'GEMINI_NOT_CONFIGURED', 'Set GEMINI_API_KEY in backend/.env.');
    const ai = new GoogleGenAI({
      apiKey: this.env.GEMINI_API_KEY,
      httpOptions: { timeout: 15000 },
    });
    const schema = z.toJSONSchema(analysisSchema);
    try {
      const result = await ai.models.generateContent({
        model: this.env.GEMINI_MODEL,
        contents: [
          'Extract only supported CAD dimensions. Convert all values to millimetres. Never infer missing critical dimensions. Return clarification_required when required fields are missing. Return unsupported for other design families. Never generate code. Door is on south wall and window is on north wall. All parameter keys must appear; use null for unknown or optional values. Keep warnings short.',
          ...(previous ? [`Previous analysis JSON: ${JSON.stringify(previous)}`] : []),
          `User request: ${prompt}`,
        ].join('\n'),
        config: {
          responseMimeType: 'application/json',
          responseJsonSchema: schema,
          maxOutputTokens: 1000,
          abortSignal: AbortSignal.timeout(15000),
        },
      });
      if (!result.text || result.text.length > 12000)
        throw new AppError(
          502,
          'GEMINI_BAD_RESPONSE',
          'Gemini returned an empty or oversized response.',
        );
      let parsed: unknown;
      try {
        parsed = JSON.parse(result.text);
      } catch {
        throw new AppError(502, 'GEMINI_BAD_RESPONSE', 'Gemini returned invalid JSON.');
      }
      const validated = analysisSchema.safeParse(parsed);
      if (!validated.success)
        throw new AppError(
          502,
          'GEMINI_BAD_RESPONSE',
          'Gemini response does not match the CAD schema.',
        );
      const a = validated.data;
      if (a.designType) {
        const missing = requiredFields[a.designType].filter((k) => a.parameters[k] === null);
        if (missing.length) {
          a.status = 'clarification_required';
          a.missingFields = missing;
          a.clarificationQuestion = a.clarificationQuestion || `Specify ${missing.join(', ')}.`;
        }
      }
      return {
        analysis: a,
        usage: {
          inputTokens: result.usageMetadata?.promptTokenCount ?? 0,
          outputTokens: result.usageMetadata?.candidatesTokenCount ?? 0,
          mode: 'live',
        },
      };
    } catch (error) {
      if (error instanceof AppError) throw error;
      const status = upstreamStatus(error);
      if (status === 429)
        throw new AppError(429, 'GEMINI_RATE_LIMITED', 'Gemini quota or rate limit was reached.');
      if (status === 401 || status === 403)
        throw new AppError(502, 'GEMINI_AUTH_ERROR', 'Gemini rejected the configured credentials.');
      if (status === 404 || status === 400)
        throw new AppError(
          422,
          'GEMINI_MODEL_UNAVAILABLE',
          'The configured Gemini model is unavailable; test the connection for free-tier options.',
        );
      if (isTimeout(error)) throw new AppError(504, 'GEMINI_TIMEOUT', 'Gemini analysis timed out.');
      throw new AppError(502, 'GEMINI_UNAVAILABLE', 'Gemini analysis failed.');
    }
  }
}
