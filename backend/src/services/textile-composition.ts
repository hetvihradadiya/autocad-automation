import {
  validateTextile,
  type Composition,
  type CompositionLayer,
  type TextileDesign,
  type VectorShape,
} from '@ai-cad/shared';

export function seedFor(prompt: string): number {
  let hash = 2166136261;
  for (const char of prompt) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}
function baseLayer(
  id: string,
  operation: CompositionLayer['operation'],
  colors: number[],
): CompositionLayer {
  return {
    id,
    operation,
    colors,
    opacity: 1,
    x: 500,
    y: 500,
    width: 900,
    height: 900,
    rotation: 0,
  };
}
function shape(
  kind: VectorShape['kind'],
  values: Partial<VectorShape>,
  fill: number,
  stroke?: number,
): VectorShape {
  return { kind, ...values, fill, ...(stroke === undefined ? {} : { stroke, strokeWidth: 3 }) };
}
function figureLayers(colors: number[]): CompositionLayer[] {
  const [skin, fabric, hair, accent] = [
    colors[1] ?? 1,
    colors[2] ?? 2,
    colors[3] ?? 3,
    colors[4] ?? 4,
  ];
  const items: VectorShape[] = [
    shape('ellipse', { cx: 500, cy: 785, rx: 330, ry: 58 }, accent),
    shape(
      'path',
      {
        d: 'M335 850 C360 690 410 595 465 530 C510 485 585 510 650 625 C710 725 735 815 735 850 Z',
      },
      fabric,
      accent,
    ),
    shape(
      'path',
      {
        d: 'M460 515 C410 470 415 340 445 285 C480 245 560 250 590 300 C625 375 615 465 565 520 Z',
      },
      hair,
    ),
    shape('ellipse', { cx: 515, cy: 380, rx: 76, ry: 105 }, skin),
    shape(
      'path',
      {
        d: 'M440 370 C438 300 465 265 520 270 C573 272 594 308 590 375 C565 333 510 335 440 370 Z',
      },
      hair,
    ),
    shape(
      'path',
      { d: 'M455 535 C375 550 355 620 335 680 C325 713 345 736 375 716 L470 615 Z' },
      skin,
    ),
    shape(
      'path',
      { d: 'M570 535 C655 555 690 605 715 670 C724 697 705 715 680 703 L560 612 Z' },
      skin,
    ),
    shape('path', { d: 'M455 550 Q520 508 575 550 L660 760 Q540 815 370 760 Z' }, fabric, accent),
    shape(
      'path',
      { d: 'M530 538 C470 620 455 708 468 812 L522 828 C500 716 520 630 580 560 Z' },
      accent,
    ),
    shape('circle', { cx: 502, cy: 384, r: 5 }, hair),
    shape('circle', { cx: 548, cy: 384, r: 5 }, hair),
    shape('ellipse', { cx: 500, cy: 372, rx: 11, ry: 5 }, skin, hair),
    shape('ellipse', { cx: 550, cy: 372, rx: 11, ry: 5 }, skin, hair),
    shape('circle', { cx: 498, cy: 372, r: 3 }, hair),
    shape('circle', { cx: 548, cy: 372, r: 3 }, hair),
    shape('arc', { cx: 525, cy: 420, r: 22, startAngle: 20, endAngle: 160 }, accent),
    shape('circle', { cx: 525, cy: 350, r: 6 }, accent),
    shape('circle', { cx: 440, cy: 412, r: 11 }, accent),
    shape('circle', { cx: 590, cy: 412, r: 11 }, accent),
    shape('path', { d: 'M470 550 Q535 598 580 550 M470 730 Q530 752 628 719' }, accent),
  ];
  const flowers: [[number, number], [number, number], [number, number], [number, number]] = [
    [155, 245],
    [845, 250],
    [125, 625],
    [870, 650],
  ];
  return [
    { ...baseLayer('illustration', 'geometry', colors), shapes: items },
    ...flowers.map(([x, y], i) => ({
      ...baseLayer(`flower-${i + 1}`, 'radial', [fabric, accent]),
      x,
      y,
      width: 130,
      height: 130,
      rings: 2,
      petals: 8,
      opacity: 0.85,
    })),
  ];
}
export function compositionFor(prompt: string, palette: string[]): Composition | null {
  const text = prompt.toLowerCase();
  const colors = palette.map((_, i) => i);
  const seed = seedFor(prompt);
  if (/\b(?:mandala|radial|rosette|large flower|one large floral|concentric petals)\b/.test(text)) {
    const hybrid = /\b(?:background pattern|corner motifs?|hybrid composition)\b/.test(text);
    const corners = /\bcorner motifs?\b/.test(text);
    return {
      type: hybrid ? 'hybrid' : 'full_sheet',
      seed,
      layers: [
        {
          ...baseLayer('mandala', 'radial', colors.slice(1).length ? colors.slice(1) : colors),
          rings: /intricate|detailed/.test(text) ? 9 : 7,
          petals: 24,
          width: hybrid ? 700 : 940,
          height: hybrid ? 700 : 940,
        },
        { ...baseLayer('mandala-center', 'concentric', colors), count: 5, width: 95, height: 95 },
        ...(corners
          ? (
              [
                [125, 125],
                [875, 125],
                [125, 875],
                [875, 875],
              ] as const
            ).map(([x, y], i) => ({
              ...baseLayer(`corner-${i + 1}`, 'radial', colors.slice(1)),
              x,
              y,
              width: 160,
              height: 160,
              rings: 2,
              petals: 8,
            }))
          : []),
      ],
    };
  }
  const circles = text.match(/\b(\d{1,2})\s+concentric circles?\b/);
  if (circles)
    return {
      type: 'full_sheet',
      seed,
      layers: [
        {
          ...baseLayer('concentric-circles', 'concentric', colors),
          count: Number(circles[1]),
          width: 900,
          height: 900,
        },
      ],
    };
  if (/\b(?:checkerboard|square.grid|geometric grid|mosaic)\b/.test(text)) {
    const count = text.match(/\b(\d{1,2})\s*(?:×|x|by)\s*(\d{1,2})\s*(?:grid|squares?)\b/);
    const pattern = /mosaic/.test(text)
      ? 'mosaic'
      : /checkerboard/.test(text)
        ? 'checkerboard'
        : 'squares';
    return {
      type: 'full_sheet',
      seed,
      layers: [
        {
          ...baseLayer('geometric-grid', 'grid', colors),
          x: 500,
          y: 500,
          width: 1000,
          height: 1000,
          columns: count ? Number(count[1]) : 8,
          rows: count ? Number(count[2]) : 10,
          spacing: 3,
          pattern,
        },
      ],
    };
  }
  if (/\bpatchwork\b/.test(text))
    return {
      type: 'full_sheet',
      seed,
      layers: [
        {
          ...baseLayer('abstract-patchwork', 'patchwork', colors),
          x: 500,
          y: 500,
          width: 1000,
          height: 1000,
          columns: 4,
          rows: 5,
          spacing: 3,
          pattern: 'mixed',
        },
      ],
    };
  if (/\b(?:woman|human|person|figure)\b/.test(text))
    return { type: 'placement', seed, layers: figureLayers(colors) };
  if (/\b(?:landscape|tree|animal|bird|flower illustration)\b/.test(text)) {
    const items: VectorShape[] = /landscape|tree/.test(text)
      ? [
          shape(
            'path',
            { d: 'M0 770 Q180 620 380 740 T760 700 T1000 735 V1000 H0Z' },
            colors[1] ?? 0,
          ),
          shape(
            'path',
            { d: 'M500 715 V350 M500 480 Q360 390 430 300 M500 490 Q640 370 600 260' },
            colors[2] ?? 1,
          ),
          shape('ellipse', { cx: 430, cy: 300, rx: 90, ry: 115 }, colors[1] ?? 0),
          shape('ellipse', { cx: 600, cy: 260, rx: 95, ry: 120 }, colors[1] ?? 0),
        ]
      : [
          shape(
            'path',
            {
              d: 'M270 710 Q200 560 300 460 C360 350 610 360 690 485 Q740 565 650 690 Q500 800 270 710 Z',
            },
            colors[1] ?? 0,
          ),
          shape('circle', { cx: 470, cy: 490, r: 8 }, colors[2] ?? 1),
          shape('path', { d: 'M300 510 Q210 370 340 330 Q425 315 415 430' }, colors[1] ?? 0),
        ];
    return {
      type: 'placement',
      seed,
      layers: [{ ...baseLayer('illustration', 'geometry', colors), shapes: items }],
    };
  }
  return null;
}
export function addCompositions(design: TextileDesign, prompt: string): TextileDesign {
  const composition = compositionFor(prompt, design.palette);
  if (!composition || design.status !== 'ready') return design;
  const next = structuredClone(design);
  for (const product of next.products) {
    if (product.type === 'bedsheet' || product.type === 'duvet_cover') {
      product.composition = composition;
      product.layout =
        composition.type === 'placement'
          ? 'placement'
          : composition.type === 'hybrid'
            ? 'all_over'
            : 'panel';
      if (composition.type !== 'hybrid')
        product.repeat = {
          type: 'none',
          tileWidth: 0,
          tileHeight: 0,
          density: 'low',
          seamless: false,
        };
    } else {
      const source = composition.layers[0]!;
      product.composition = {
        type: 'placement',
        seed: composition.seed,
        layers: [
          source.operation === 'grid'
            ? { ...source, id: 'cushion-grid', columns: 5, rows: 5 }
            : source.operation === 'patchwork'
              ? { ...source, id: 'cushion-patchwork', columns: 3, rows: 3 }
              : source.operation === 'geometry'
                ? { ...source, id: 'cushion-illustration', width: 720, height: 720 }
                : {
                    ...baseLayer('cushion-medallion', 'radial', source.colors),
                    rings: 4,
                    petals: 16,
                    width: 800,
                    height: 800,
                  },
        ],
      };
      product.layout = 'center_motif';
    }
  }
  return validateTextile(next);
}
export function reviseTextile(
  previous: TextileDesign,
  prompt: string,
  colourNames: Record<string, string>,
  targetProduct?: TextileDesign['products'][number]['type'],
): TextileDesign {
  const text = prompt.toLowerCase();
  const next = structuredClone(previous);
  const cushionOnly =
    /\b(?:cushion|pillow)\b/.test(text) && !/\b(?:bedsheet|sheet|duvet)\b/.test(text);
  const bedOnly = /\b(?:bedsheet|sheet|duvet)\b/.test(text) && !/\b(?:cushion|pillow)\b/.test(text);
  const selected = (type: string) =>
    targetProduct
      ? type === targetProduct
      : cushionOnly
        ? /cushion|pillow/.test(type)
        : bedOnly
          ? /bedsheet|duvet/.test(type)
          : true;
  if (
    /\b(?:create|add|make)\b.*\b(?:matching|coordinated)\b.*\b(?:cushion|pillow)/.test(text) &&
    !next.products.some((p) => /cushion|pillow/.test(p.type))
  ) {
    const source = next.products.find((p) => /bedsheet|duvet/.test(p.type));
    if (source) {
      const cushion = structuredClone(source);
      cushion.type = /pillow/.test(text) ? 'pillow_cover' : 'cushion';
      cushion.width = 16;
      cushion.height = 16;
      cushion.quantity = /\b(?:two|2)\b/.test(text) ? 2 : 1;
      cushion.layout = 'center_motif';
      cushion.repeat = {
        type: 'none',
        tileWidth: 0,
        tileHeight: 0,
        density: 'low',
        seamless: false,
      };
      cushion.border.width = Math.min(0.75, cushion.border.width);
      if (source.composition) {
        const first = source.composition.layers[0]!;
        cushion.composition = {
          type: 'placement',
          seed: source.composition.seed,
          layers: [
            first.operation === 'geometry'
              ? { ...first, id: 'cushion-art' }
              : {
                  ...baseLayer('cushion-medallion', 'radial', first.colors),
                  rings: 4,
                  petals: 16,
                  width: 800,
                  height: 800,
                },
          ],
        };
      }
      next.products.push(cushion);
    }
  }
  const targets = next.products.filter((p) => selected(p.type));
  const named = Object.entries(colourNames)
    .sort(([a], [b]) => b.length - a.length)
    .find(([name]) => new RegExp(`\\b${name}\\b`).test(text));
  if (named) {
    let index = next.palette.indexOf(named[1]);
    if (index < 0 && next.palette.length < 8) {
      index = next.palette.length;
      next.palette.push(named[1]);
    }
    if (index < 0) index = 2;
    if (/background/.test(text)) for (const p of targets) p.background = index;
    else if (/border/.test(text)) for (const p of targets) p.border.color = index;
    else
      for (const p of targets) {
        if (p.composition) {
          for (const layer of p.composition.layers)
            if (!/flower/.test(text) || layer.operation === 'radial') layer.colors[0] = index;
        } else if (p.motifIds.length) {
          const clones = new Map<string, string>();
          for (const id of p.motifIds) {
            const motif = next.motifs.find((m) => m.id === id);
            if (
              motif &&
              next.motifs.length < 24 &&
              (!/flower/.test(text) ||
                ['flower', 'rose', 'lotus', 'daisy', 'tulip'].includes(motif.type))
            ) {
              const cloneId = `${id}-color-${next.motifs.length}`;
              next.motifs.push({
                ...motif,
                id: cloneId,
                colors: [index, ...motif.colors.slice(1)],
              });
              clones.set(id, cloneId);
            }
          }
          p.motifIds = p.motifIds.map((id) => clones.get(id) ?? id);
        }
      }
  }
  const scale = /larger|bigger/.test(text) ? 1.25 : /smaller/.test(text) ? 0.8 : 1;
  if (scale !== 1)
    for (const p of targets) {
      if (p.composition) {
        for (const layer of p.composition.layers)
          if (!/flower/.test(text) || layer.operation === 'radial') {
            layer.width = Math.min(1200, layer.width * scale);
            layer.height = Math.min(1200, layer.height * scale);
          }
      } else {
        const clones = new Map<string, string>();
        for (const id of p.motifIds) {
          const motif = next.motifs.find((m) => m.id === id);
          if (
            motif &&
            next.motifs.length < 24 &&
            (!/flower/.test(text) ||
              ['flower', 'rose', 'lotus', 'daisy', 'tulip'].includes(motif.type))
          ) {
            const cloneId = `${id}-scale-${next.motifs.length}`;
            next.motifs.push({
              ...motif,
              id: cloneId,
              size: Math.round(motif.size * scale * 4) / 4,
            });
            clones.set(id, cloneId);
          }
        }
        p.motifIds = p.motifIds.map((id) => clones.get(id) ?? id);
      }
    }
  const density = text.match(/\b(low|medium|high) density\b/);
  if (density)
    for (const p of targets)
      if (p.repeat.type !== 'none') p.repeat.density = density[1] as 'low' | 'medium' | 'high';
  const repeat = text.match(/half.drop|straight|brick|mirror/);
  if (repeat)
    for (const p of targets)
      if (p.repeat.type !== 'none')
        p.repeat.type = repeat[0].replace(/[- ]/g, '_') as typeof p.repeat.type;
  return validateTextile(next);
}
export function scopeTextileRevision(
  previous: TextileDesign,
  candidate: TextileDesign,
  target: TextileDesign['products'][number]['type'],
  prompt: string,
): TextileDesign {
  if (candidate.status !== 'ready') return candidate;
  if (previous.palette.some((hex, i) => candidate.palette[i] !== hex))
    throw new Error('A targeted revision changed existing palette colours.');
  const existing = new Map(previous.motifs.map((m) => [m.id, m]));
  for (const motif of candidate.motifs) {
    const original = existing.get(motif.id);
    if (original && JSON.stringify(original) !== JSON.stringify(motif))
      throw new Error('A targeted revision changed a shared motif.');
  }
  const added = /\b(?:create|add|make)\b.*\b(?:matching|coordinated)\b.*\b(?:cushion|pillow)/i.test(
    prompt,
  );
  const products = previous.products.map((product) =>
    added
      ? product
      : product.type === target
        ? (candidate.products.find((next) => next.type === target) ?? product)
        : product,
  );
  for (const product of candidate.products)
    if (!previous.products.some((old) => old.type === product.type)) products.push(product);
  return validateTextile({
    ...candidate,
    motifs: [...previous.motifs, ...candidate.motifs.filter((m) => !existing.has(m.id))],
    products,
  });
}
