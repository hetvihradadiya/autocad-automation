import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { textileSchema, validateTextile, motifTypes, type TextileDesign } from '@ai-cad/shared';
import type { AppEnv } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { addCompositions, reviseTextile, scopeTextileRevision } from './textile-composition.js';

const colours: Record<string, string> = {
  ivory: '#F6F1E7',
  cream: '#F7F0DE',
  white: '#FFFFFF',
  sage: '#829578',
  'sage green': '#829578',
  'dusty pink': '#C98D9E',
  pink: '#D9A0AA',
  gold: '#C6A56B',
  golden: '#C6A56B',
  blue: '#7799AE',
  'pastel blue': '#A8C8E8',
  navy: '#273C55',
  teal: '#579B97',
  green: '#70956F',
  red: '#B95758',
  lavender: '#A796C2',
  purple: '#9B83B5',
  yellow: '#E0C35C',
  peach: '#E8AF94',
  black: '#252A2C',
  beige: '#D8C5A6',
};
const defaultPalette = ['#F6F1E7', '#829578', '#C98D9E', '#C6A56B', '#506A58'];
const providerSchemaKeys = new Set([
  '$id',
  '$defs',
  '$ref',
  '$anchor',
  'type',
  'format',
  'title',
  'description',
  'enum',
  'items',
  'prefixItems',
  'minItems',
  'maxItems',
  'minimum',
  'maximum',
  'anyOf',
  'oneOf',
  'properties',
  'additionalProperties',
  'required',
]);
function providerSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(providerSchema);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => providerSchemaKeys.has(key))
        .map(([key, item]) => [
          key,
          key === 'properties' || key === '$defs'
            ? Object.fromEntries(
                Object.entries(item as Record<string, unknown>).map(([name, schema]) => [
                  name,
                  providerSchema(schema),
                ]),
              )
            : providerSchema(item),
        ]),
    );
  return value;
}
function productSize(prompt: string, type: string, fallback: [number, number]): [number, number] {
  const before = new RegExp(
    `(\\d+(?:\\.\\d+)?)\\s*(?:×|x|by)\\s*(\\d+(?:\\.\\d+)?)\\s*(?:-|\\s)*(?:inches?|in|cm|mm)?\\s*${type}`,
    'i',
  );
  const after = new RegExp(
    `${type}[^.]{0,48}?(\\d+(?:\\.\\d+)?)\\s*(?:×|x|by)\\s*(\\d+(?:\\.\\d+)?)`,
    'i',
  );
  const match = prompt.match(before) ?? prompt.match(after);
  return match ? [Number(match[1]), Number(match[2])] : fallback;
}
function mockTextile(prompt: string, previous?: TextileDesign): TextileDesign {
  const text = prompt.toLowerCase();
  if (
    /\b(?:photo(?:realistic)?|3d render|embroider(?:ed|y)|logo|watermark|autolisp|svf)\b/.test(text)
  )
    return {
      status: 'unsupported',
      theme: '',
      style: '',
      units: 'in',
      palette: defaultPalette,
      motifs: [],
      products: [],
      message: 'This design capability is unavailable.',
    };
  if (previous && /\b(?:change|make|replace|remove|increase|decrease|add|revise)\b/.test(text)) {
    const next = structuredClone(previous);
    const named = Object.entries(colours)
      .sort(([a], [b]) => b.length - a.length)
      .find(([name]) => new RegExp(`\\b${name}\\b`).test(text));
    if (named) {
      const hex = named[1];
      let index = next.palette.indexOf(hex);
      if (index < 0 && next.palette.length < 8) {
        index = next.palette.length;
        next.palette.push(hex);
      }
      if (index < 0) index = /background/.test(text) ? 0 : 2;
      if (index < next.palette.length && next.palette[index] !== hex) next.palette[index] = hex;
      if (/background/.test(text)) for (const p of next.products) p.background = index;
      else if (/border/.test(text)) for (const p of next.products) p.border.color = index;
      else if (/leaves|leaf|foliage/.test(text))
        for (const m of next.motifs)
          if (['leaf', 'vine', 'branch'].includes(m.type)) m.colors[0] = index;
          else
            for (const m of next.motifs)
              if (['flower', 'rose', 'lotus', 'tulip', 'daisy'].includes(m.type))
                m.colors[0] = index;
    }
    const scale = /larger|bigger|increase (?:the )?(?:flower|motif) size/.test(text)
      ? 1.25
      : /smaller|decrease (?:the )?(?:flower|motif) size/.test(text)
        ? 0.8
        : 1;
    if (scale !== 1)
      for (const m of next.motifs)
        if (!/flower/.test(text) || ['flower', 'rose', 'lotus', 'tulip', 'daisy'].includes(m.type))
          m.size = Math.round(m.size * scale * 4) / 4;
    const repeat = text.match(/half.drop|straight|brick|mirror|radial/);
    if (repeat)
      for (const p of next.products)
        if (p.repeat.type !== 'none')
          p.repeat.type = repeat[0]
            .replace('.', '_')
            .replace('half-drop', 'half_drop') as typeof p.repeat.type;
    const density = text.match(/\b(?:low|medium|high) density\b/);
    if (density)
      for (const p of next.products)
        if (p.repeat.type !== 'none')
          p.repeat.density = density[0].split(' ')[0] as 'low' | 'medium' | 'high';
    return validateTextile(next);
  }
  const wantsBed = /bed(?:sheet|ding)|duvet/.test(text);
  const wantsCushion = /cushion|pillow/.test(text);
  if (!wantsBed && !wantsCushion)
    return {
      status: 'clarification_required',
      theme: '',
      style: '',
      units: 'in',
      palette: defaultPalette,
      motifs: [],
      products: [],
      message: 'Which product would you like: a bedsheet, cushion, pillow cover, or duvet cover?',
    };
  const units = /\bmm\b/.test(text) ? 'mm' : /\bcm\b/.test(text) ? 'cm' : 'in';
  const found = Object.entries(colours).filter(
    ([name]) =>
      new RegExp(`\\b${name}\\b`).test(text) &&
      !Object.keys(colours).some(
        (other) =>
          other.length > name.length &&
          other.includes(name) &&
          new RegExp(`\\b${other}\\b`).test(text),
      ),
  );
  const neutrals = found.find(([name]) => /ivory|cream|white|beige/.test(name));
  const requestedPalette = [
    ...new Set([
      ...(neutrals ? [neutrals[1]] : [defaultPalette[0]!]),
      ...found.map(([, hex]) => hex),
    ]),
  ];
  const palette = (
    /\b(?:woman|human|person|figure)\b/.test(text) && found.length === 0
      ? ['#F6F1E7', '#C88B6C', '#2D7887', '#303638', '#D5A147']
      : found.length >= 2
        ? requestedPalette
        : [...new Set([...requestedPalette, ...defaultPalette.slice(1)])]
  ).slice(0, 8);
  const botanical = /floral|flower|rose|botanical|leaf|vine|tulip|daisy/.test(text);
  const traditional = /paisley|mandala|ethnic|traditional|damask/.test(text);
  const geometric = /geometric|abstract|stripe|chevron|circle|grid/.test(text);
  const candidates = botanical
    ? ['rose', 'leaf', 'vine']
    : traditional
      ? ['paisley', 'mandala', 'leaf']
      : geometric
        ? ['diamond', 'stripe', 'circle']
        : /kids?|child/.test(text)
          ? ['star', 'cloud', 'moon']
          : ['flower', 'leaf', 'vine'];
  const requested = motifTypes.filter((motif) => new RegExp(`\\b${motif}\\b`).test(text));
  const types = [...new Set([...requested, ...candidates])].slice(0, 4);
  const accent = Math.min(3, palette.length - 1);
  const motifs = types.map((type, i) => ({
    id: `m${i + 1}`,
    type,
    size: i === 0 ? 3 : i === 1 ? 2 : 5,
    colors: [
      Math.min(i === 1 ? 1 : i === 2 ? 1 : 2, palette.length - 1),
      ...(i === 0 ? [accent] : []),
    ],
    rotation: i === 1 ? 35 : 0,
    detail: (i === 0 ? 'detailed' : 'medium') as 'detailed' | 'medium',
  }));
  const repeatType = /half.drop/.test(text)
    ? 'half_drop'
    : /\bbrick\b/.test(text)
      ? 'brick'
      : /\bmirror\b/.test(text)
        ? 'mirror'
        : 'straight';
  const border = /border/.test(text);
  const products: TextileDesign['products'] = [];
  if (wantsBed) {
    const type = /duvet/.test(text) ? 'duvet_cover' : 'bedsheet';
    const [width, height] = productSize(
      text,
      type === 'bedsheet' ? 'bedsheets?' : 'duvet(?: cover)?',
      [90, 108],
    );
    products.push({
      type,
      width,
      height,
      quantity: 1,
      background: 0,
      layout: 'all_over',
      repeat: {
        type: repeatType,
        tileWidth: 12,
        tileHeight: 12,
        density: 'medium',
        seamless: true,
      },
      motifIds: motifs.map((m) => m.id),
      border: {
        enabled: border,
        width: border ? 3 : 0,
        style: border ? 'floral vine with fine accent lines' : 'none',
        color: accent,
      },
    });
  }
  if (wantsCushion) {
    const type = /pillow/.test(text) && !/cushion/.test(text) ? 'pillow_cover' : 'cushion';
    const [width, height] = productSize(
      text,
      type === 'cushion' ? 'cushions?' : 'pillow(?: covers?)?',
      [16, 16],
    );
    const quantity = /\btwo\b|\b2\s*(?:matching\s*)?(?:cushions?|pillows?)/.test(text) ? 2 : 1;
    products.push({
      type,
      width,
      height,
      quantity,
      background: 0,
      layout: 'center_motif',
      repeat: { type: 'none', tileWidth: 0, tileHeight: 0, density: 'low', seamless: false },
      motifIds: motifs.map((m) => m.id),
      border: {
        enabled: border,
        width: border ? 0.75 : 0,
        style: border ? 'floral vine with fine accent lines' : 'none',
        color: accent,
      },
    });
  }
  const design: TextileDesign = {
    status: 'ready',
    theme: botanical
      ? 'floral botanical'
      : traditional
        ? 'traditional'
        : geometric
          ? 'geometric'
          : 'decorative',
    style: /luxury|premium|elegant/.test(text) ? 'premium' : 'contemporary',
    units,
    palette,
    motifs,
    products,
    message: '',
  };
  return validateTextile(design);
}

export async function generateTextile(
  env: AppEnv,
  prompt: string,
  previous?: TextileDesign,
  referenceImage?: string,
  targetProduct?: TextileDesign['products'][number]['type'],
) {
  if (env.GEMINI_MODE === 'mock')
    return {
      design: referenceImage
        ? {
            status: 'unsupported',
            theme: '',
            style: '',
            units: 'in' as const,
            palette: defaultPalette,
            motifs: [],
            products: [],
            message: 'Reference image analysis requires live Gemini mode.',
          }
        : previous
          ? reviseTextile(previous, prompt, colours, targetProduct)
          : addCompositions(mockTextile(prompt), prompt),
      mode: 'mock' as const,
    };
  if (!env.GEMINI_API_KEY)
    throw new AppError(422, 'GEMINI_NOT_CONFIGURED', 'Set GEMINI_API_KEY in backend/.env.');
  const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY, httpOptions: { timeout: 20000 } });
  try {
    const image = referenceImage?.match(
      /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/,
    );
    if (referenceImage && !image)
      throw new AppError(400, 'INVALID_IMAGE', 'Reference image must be PNG, JPEG or WebP.');
    const result = await ai.models.generateContent({
      model: env.GEMINI_MODEL,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `You are a professional textile surface designer. Convert short prompts into complete, original textile compositions using supported geometry, vector paths, layers and procedural operations. Support full-sheet artwork, mandalas, concentric designs, geometric grids, abstract patchwork, custom illustrations and seamless patterns. Do not force repetition or restrict artwork to predefined motifs. Use normalized 0-1000 coordinates for all layer and shape geometry. Choose suitable aesthetic defaults. For revisions change only the requested product and preserve other products. Revision target: ${targetProduct ?? 'all products'}. For a reference image, analyze colours, shapes and pattern structure and create original artwork rather than copying the photograph. Supported motifs: ${motifTypes.join(', ')}. Previous design: ${previous ? JSON.stringify(previous) : 'none'}. User request: ${prompt}`,
            },
            ...(image ? [{ inlineData: { mimeType: image[1]!, data: image[2]! } }] : []),
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseJsonSchema: providerSchema(z.toJSONSchema(textileSchema)),
        maxOutputTokens: 4000,
        automaticContinuation: false,
        abortSignal: AbortSignal.timeout(20000),
      },
    });
    if (!result.text || result.text.length > 24000) throw new Error('Empty or oversized response.');
    const generated = validateTextile(JSON.parse(result.text));
    return {
      design:
        previous && targetProduct
          ? scopeTextileRevision(previous, generated, targetProduct, prompt)
          : generated,
      mode: 'live' as const,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(502, 'GEMINI_BAD_RESPONSE', 'Could not generate a valid textile design.');
  }
}
