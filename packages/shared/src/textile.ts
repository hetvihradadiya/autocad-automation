import { z } from 'zod';

export const SUPPORTED_MOTIFS = {
  botanical: ['flower', 'rose', 'lotus', 'leaf', 'vine', 'tulip', 'daisy', 'branch'],
  traditional: ['paisley', 'mandala', 'damask', 'medallion'],
  geometric: ['circle', 'diamond', 'triangle', 'hexagon', 'chevron', 'wave', 'grid', 'stripe'],
  decorative: ['star', 'moon', 'cloud', 'heart', 'butterfly', 'rainbow', 'sun', 'polka_dot'],
} as const;
export const motifTypes = Object.values(SUPPORTED_MOTIFS).flat();
export const repeatTypes = ['none', 'straight', 'half_drop', 'brick', 'mirror', 'radial'] as const;
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const point = z.tuple([z.number().finite(), z.number().finite()]);
export const vectorShapeSchema = z.object({
  kind: z.enum(['circle', 'ellipse', 'rect', 'polygon', 'arc', 'path']),
  x: z.number().finite().optional(),
  y: z.number().finite().optional(),
  cx: z.number().finite().optional(),
  cy: z.number().finite().optional(),
  r: z.number().finite().optional(),
  rx: z.number().finite().optional(),
  ry: z.number().finite().optional(),
  width: z.number().finite().optional(),
  height: z.number().finite().optional(),
  startAngle: z.number().finite().optional(),
  endAngle: z.number().finite().optional(),
  points: z.array(point).max(128).optional(),
  d: z.string().max(2000).optional(),
  fill: z.number().int().nonnegative().optional(),
  stroke: z.number().int().nonnegative().optional(),
  strokeWidth: z.number().finite().nonnegative().optional(),
  rotation: z.number().finite().optional(),
});
export const vectorGroupSchema = z.object({
  id: z.string().min(1).max(60),
  x: z.number().finite().default(0),
  y: z.number().finite().default(0),
  scaleX: z.number().finite().min(0.01).max(20).default(1),
  scaleY: z.number().finite().min(0.01).max(20).default(1),
  rotation: z.number().finite().default(0),
  shapes: z.array(vectorShapeSchema).min(1).max(160),
});
export const compositionLayerSchema = z.object({
  id: z.string().min(1).max(60),
  operation: z.enum(['geometry', 'radial', 'concentric', 'grid', 'patchwork', 'repeat']),
  colors: z.array(z.number().int().nonnegative()).min(1).max(8),
  opacity: z.number().min(0).max(1).default(1),
  x: z.number().finite().default(500),
  y: z.number().finite().default(500),
  width: z.number().finite().positive().default(800),
  height: z.number().finite().positive().default(800),
  rotation: z.number().finite().default(0),
  count: z.number().int().min(1).max(80).optional(),
  rings: z.number().int().min(1).max(30).optional(),
  petals: z.number().int().min(3).max(96).optional(),
  columns: z.number().int().min(1).max(50).optional(),
  rows: z.number().int().min(1).max(50).optional(),
  spacing: z.number().finite().nonnegative().max(300).optional(),
  pattern: z
    .enum([
      'checkerboard',
      'squares',
      'diamonds',
      'mosaic',
      'arcs',
      'circles',
      'waves',
      'stripes',
      'mixed',
    ])
    .optional(),
  repeat: z.enum(repeatTypes).optional(),
  shapes: z.array(vectorShapeSchema).max(160).optional(),
  groups: z.array(vectorGroupSchema).max(24).optional(),
});
export const compositionSchema = z.object({
  type: z.enum(['full_sheet', 'seamless', 'hybrid', 'placement']),
  seed: z.number().int().min(0).max(4294967295),
  layers: z.array(compositionLayerSchema).min(1).max(24),
});
export const textileSchema = z.object({
  status: z.enum(['ready', 'clarification_required', 'unsupported']),
  theme: z.string(),
  style: z.string(),
  units: z.enum(['mm', 'cm', 'in']),
  palette: z.array(color).min(2).max(8),
  motifs: z
    .array(
      z.object({
        id: z.string().min(1),
        type: z.enum(motifTypes as [string, ...string[]]),
        size: z.number().finite().positive(),
        colors: z.array(z.number().int().nonnegative()).min(1),
        rotation: z.number().finite(),
        detail: z.enum(['simple', 'medium', 'detailed']),
      }),
    )
    .max(24),
  products: z
    .array(
      z.object({
        type: z.enum(['bedsheet', 'cushion', 'pillow_cover', 'duvet_cover']),
        width: z.number().finite().positive(),
        height: z.number().finite().positive(),
        quantity: z.number().int().positive().max(100),
        background: z.number().int().nonnegative(),
        layout: z.enum([
          'all_over',
          'center_motif',
          'border',
          'corner_motif',
          'panel',
          'placement',
        ]),
        repeat: z.object({
          type: z.enum(repeatTypes),
          tileWidth: z.number().finite().nonnegative(),
          tileHeight: z.number().finite().nonnegative(),
          density: z.enum(['low', 'medium', 'high']),
          seamless: z.boolean(),
        }),
        motifIds: z.array(z.string()),
        border: z.object({
          enabled: z.boolean(),
          width: z.number().finite().nonnegative(),
          style: z.string(),
          color: z.number().int().nonnegative(),
        }),
        composition: compositionSchema.optional(),
      }),
    )
    .max(12),
  message: z.string(),
});
export type TextileDesign = z.infer<typeof textileSchema>;
export type Composition = z.infer<typeof compositionSchema>;
export type CompositionLayer = z.infer<typeof compositionLayerSchema>;
export type VectorShape = z.infer<typeof vectorShapeSchema>;
export type VectorGroup = z.infer<typeof vectorGroupSchema>;

const pathArity: Record<string, number> = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  T: 2,
  A: 7,
  Z: 0,
};
export function validateSvgPath(d: string): boolean {
  if (!d || d.length > 2000 || /[^MmLlHhVvCcSsQqTtAaZz0-9.,+\-\s]/.test(d)) return false;
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|[+-]?(?:\d+\.?\d*|\.\d+)/g) ?? [];
  if (tokens.join('').toLowerCase() !== d.replace(/[\s,]/g, '').toLowerCase()) return false;
  if (!/^[Mm]/.test(tokens[0] ?? '') || tokens.length > 600) return false;
  let i = 0;
  while (i < tokens.length) {
    const command = tokens[i++]!;
    const arity = pathArity[command.toUpperCase()];
    if (arity === undefined) return false;
    if (arity === 0) continue;
    let values = 0;
    while (i < tokens.length && !/[a-z]/i.test(tokens[i]!)) {
      const number = Number(tokens[i++]);
      if (!Number.isFinite(number) || Math.abs(number) > 10000) return false;
      if (
        command.toUpperCase() === 'A' &&
        values % 7 >= 3 &&
        values % 7 <= 4 &&
        number !== 0 &&
        number !== 1
      )
        return false;
      values++;
    }
    if (!values || values % arity !== 0) return false;
  }
  return true;
}

export function validateTextile(input: unknown): TextileDesign {
  const design = textileSchema.parse(input);
  if (design.status !== 'ready') return design;
  const ids = new Set(design.motifs.map((motif) => motif.id));
  if (ids.size !== design.motifs.length) throw new Error('Motif IDs must be unique.');
  for (const motif of design.motifs) {
    if (motif.colors.some((index) => index >= design.palette.length))
      throw new Error('A motif references an unavailable palette colour.');
  }
  for (const product of design.products) {
    if (
      product.background >= design.palette.length ||
      product.border.color >= design.palette.length
    )
      throw new Error('A product references an unavailable palette colour.');
    if (product.motifIds.some((id) => !ids.has(id))) throw new Error('Unknown motif ID.');
    if (
      product.border.enabled &&
      product.border.width * 2 >= Math.min(product.width, product.height)
    )
      throw new Error('Border exceeds the product size.');
    if (
      product.repeat.type !== 'none' &&
      (!product.repeat.tileWidth || !product.repeat.tileHeight || !product.repeat.seamless)
    )
      throw new Error('Repeating patterns need positive seamless tile dimensions.');
    if (product.composition) {
      const layerIds = new Set<string>();
      for (const layer of product.composition.layers) {
        if (layerIds.has(layer.id))
          throw new Error('Composition layer IDs must be unique per product.');
        layerIds.add(layer.id);
        if (layer.colors.some((index) => index >= design.palette.length))
          throw new Error('A layer references an unavailable palette colour.');
        if (layer.operation === 'geometry' && !layer.shapes?.length && !layer.groups?.length)
          throw new Error('Geometry layers need shapes or groups.');
        if (layer.operation === 'repeat' && (!layer.repeat || layer.repeat === 'none'))
          throw new Error('Repeat layers need a supported repeat operation.');
        if (layer.operation === 'repeat' && !layer.shapes?.length && !layer.groups?.length)
          throw new Error('Repeat layers need shapes or groups.');
        const groupIds = new Set<string>();
        for (const group of layer.groups ?? []) {
          if (groupIds.has(group.id)) throw new Error('Group IDs must be unique per layer.');
          groupIds.add(group.id);
        }
        for (const shape of [
          ...(layer.shapes ?? []),
          ...(layer.groups ?? []).flatMap((group) => group.shapes),
        ]) {
          if (
            (shape.fill !== undefined && shape.fill >= design.palette.length) ||
            (shape.stroke !== undefined && shape.stroke >= design.palette.length)
          )
            throw new Error('A shape references an unavailable palette colour.');
          const required: Record<VectorShape['kind'], (keyof VectorShape)[]> = {
            circle: ['cx', 'cy', 'r'],
            ellipse: ['cx', 'cy', 'rx', 'ry'],
            rect: ['x', 'y', 'width', 'height'],
            polygon: ['points'],
            arc: ['cx', 'cy', 'r', 'startAngle', 'endAngle'],
            path: ['d'],
          };
          if (required[shape.kind].some((key) => shape[key] === undefined))
            throw new Error('A vector shape is missing geometry.');
          if (shape.d && !validateSvgPath(shape.d)) throw new Error('Unsafe or invalid SVG path.');
          if (shape.points && shape.points.length < 3)
            throw new Error('A polygon needs at least three points.');
          if (
            ['r', 'rx', 'ry', 'width', 'height'].some(
              (key) =>
                typeof shape[key as keyof VectorShape] === 'number' &&
                (shape[key as keyof VectorShape] as number) <= 0,
            )
          )
            throw new Error('Vector dimensions must be positive.');
        }
      }
    }
  }
  return design;
}
