import { describe, expect, it } from 'vitest';
import { parseEnv } from '../config/env.js';
import { generateTextile } from './textile.js';
import { validateSvgPath, validateTextile } from '@ai-cad/shared';
import { scopeTextileRevision } from './textile-composition.js';

const env = parseEnv({ NODE_ENV: 'test', GEMINI_MODE: 'mock' } as NodeJS.ProcessEnv);
const brief =
  'Create a premium floral bedsheet measuring 90 × 108 inches with two matching 16 × 16-inch cushions. Use an ivory background, sage green leaves, dusty pink flowers and subtle golden accents. Apply a seamless half-drop floral pattern with an elegant decorative border. Give the cushions a coordinated central floral motif.';
describe('textile generation', () => {
  it('preserves the requested collection sizes, count, colours and repeat', async () => {
    const { design, mode } = await generateTextile(env, brief);
    expect(mode).toBe('mock');
    expect(design.status).toBe('ready');
    expect(design.products.map(({ width, height, quantity }) => [width, height, quantity])).toEqual(
      [
        [90, 108, 1],
        [16, 16, 2],
      ],
    );
    expect(design.products[0]?.repeat).toMatchObject({ type: 'half_drop', seamless: true });
    expect(design.products[1]?.layout).toBe('center_motif');
    expect(design.palette.slice(0, 4)).toEqual(['#F6F1E7', '#829578', '#C98D9E', '#C6A56B']);
  });
  it('keeps unrelated details when changing repeat density', async () => {
    const original = (await generateTextile(env, brief)).design;
    const revised = (await generateTextile(env, 'Increase to high density', original)).design;
    expect(revised.products[0]?.repeat.density).toBe('high');
    expect(revised.palette).toEqual(original.palette);
    expect(revised.motifs).toEqual(original.motifs);
    expect(revised.products[1]).toEqual(original.products[1]);
  });
  it('changes only flower scale or border colour when requested', async () => {
    const original = (await generateTextile(env, brief)).design;
    const scaled = (await generateTextile(env, 'Make the flowers larger', original)).design;
    const scaledFlower = scaled.motifs.find((m) => m.id === scaled.products[0]?.motifIds[0]);
    expect(scaledFlower!.size).toBeGreaterThan(original.motifs[0]!.size);
    expect(scaled.motifs[1]).toEqual(original.motifs[1]);
    expect(scaled.products.map((p) => [p.width, p.height, p.quantity])).toEqual(
      original.products.map((p) => [p.width, p.height, p.quantity]),
    );
    const recoloured = (await generateTextile(env, 'Change the border to blue', original)).design;
    expect(recoloured.products[0]!.border.color).not.toBe(original.products[0]!.border.color);
    expect(recoloured.palette[recoloured.products[0]!.border.color]).toBe('#7799AE');
    expect(recoloured.motifs).toEqual(original.motifs);
  });
  it.each([
    [
      'Create one large floral mandala covering the entire bedsheet using concentric circles and progressively larger petals.',
      'radial',
    ],
    ['Create 15 concentric circles with alternating colours on a bedsheet.', 'concentric'],
    ['Create a pastel blue, beige and cream square-grid bedsheet.', 'grid'],
    [
      'Create an abstract patchwork bedsheet with pink, purple, blue and cream blocks containing arcs, circles, waves and stripes.',
      'patchwork',
    ],
    [
      'Create a bedsheet with an artistic illustration of a traditional Indian woman surrounded by flowers.',
      'geometry',
    ],
  ])('creates %s as %s artwork', async (prompt, operation) => {
    const { design } = await generateTextile(env, prompt);
    expect(design.status).toBe('ready');
    expect(design.products[0]?.composition?.type).not.toBe('seamless');
    expect(design.products[0]?.repeat.type).toBe('none');
    expect(
      design.products[0]?.composition?.layers.some((layer) => layer.operation === operation),
    ).toBe(true);
  });
  it('uses only the requested grid and patchwork palettes', async () => {
    const grid = (
      await generateTextile(env, 'Create a pastel blue, beige and cream square-grid bedsheet.')
    ).design;
    expect(grid.palette).toEqual(['#F7F0DE', '#A8C8E8', '#D8C5A6']);
    const patchwork = (
      await generateTextile(
        env,
        'Create an abstract patchwork bedsheet with pink, purple, blue and cream blocks.',
      )
    ).design;
    expect(patchwork.palette).toHaveLength(4);
    expect(patchwork.palette).toContain('#9B83B5');
  });
  it('reproduces the same procedural design from the same prompt', async () => {
    const prompt = 'Create a multicoloured mosaic bedsheet.';
    expect((await generateTextile(env, prompt)).design).toEqual(
      (await generateTextile(env, prompt)).design,
    );
  });
  it('combines a central mandala, corner motifs, border and seamless background', async () => {
    const { design } = await generateTextile(
      env,
      'Create a bedsheet with a central mandala, corner motifs, decorative border and half-drop background pattern.',
    );
    expect(design.products[0]?.composition?.type).toBe('hybrid');
    expect(
      design.products[0]?.composition?.layers.filter((layer) => layer.id.startsWith('corner')),
    ).toHaveLength(4);
    expect(design.products[0]?.repeat.type).toBe('half_drop');
    expect(design.products[0]?.border.enabled).toBe(true);
  });
  it('keeps bedsheet artwork unchanged in cushion-only edits and adds matching cushions', async () => {
    const original = (await generateTextile(env, 'Create a teal mandala bedsheet.')).design;
    const coordinated = (
      await generateTextile(env, 'Create two matching cushions for this bedsheet.', original)
    ).design;
    expect(coordinated.products).toHaveLength(2);
    expect(coordinated.products[0]).toEqual(original.products[0]);
    const revised = (
      await generateTextile(
        env,
        'Change the cushion background to pink.',
        coordinated,
        undefined,
        'cushion',
      )
    ).design;
    expect(revised.products[0]).toEqual(original.products[0]);
    expect(revised.products[1]?.background).not.toBe(coordinated.products[1]?.background);
  });
  it('enforces product scope on a candidate provider revision', async () => {
    const previous = (await generateTextile(env, brief)).design;
    const candidate = structuredClone(previous);
    candidate.products[0]!.width = 120;
    candidate.products[1]!.background = 1;
    const scoped = scopeTextileRevision(
      previous,
      candidate,
      'cushion',
      'Change the cushion background',
    );
    expect(scoped.products[0]).toEqual(previous.products[0]);
    expect(scoped.products[1]?.background).toBe(1);
  });
  it('rejects unsafe or malformed custom paths', async () => {
    expect(validateSvgPath('M10 10 C20 20 30 30 40 40 Z')).toBe(true);
    expect(validateSvgPath('M0 0 L10 10 onload=alert(1)')).toBe(false);
    expect(validateSvgPath('M0 0 C10 10 20')).toBe(false);
    const design = (await generateTextile(env, 'Create a bedsheet illustration of a woman.'))
      .design;
    const invalid = structuredClone(design);
    invalid.products[0]!.composition!.layers[0]!.shapes!.push({
      kind: 'path',
      d: 'M0 0 <script>',
      fill: 0,
    });
    expect(() => validateTextile(invalid)).toThrow();
  });
});
