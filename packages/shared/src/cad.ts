import { z } from 'zod';

export const designTypeSchema = z.enum([
  'rectangular_plate',
  'circular_flange',
  'architectural_room',
]);
export const formatSchema = z.enum(['dwg', 'dxf', 'pdf']);
export const parameterSchema = z.object({
  width: z.number().finite().nullable(),
  height: z.number().finite().nullable(),
  holeDiameter: z.number().finite().nullable(),
  edgeOffset: z.number().finite().nullable(),
  centralHoleDiameter: z.number().finite().nullable(),
  outerDiameter: z.number().finite().nullable(),
  innerDiameter: z.number().finite().nullable(),
  boltCircleDiameter: z.number().finite().nullable(),
  boltHoleCount: z.number().int().nullable(),
  boltHoleDiameter: z.number().finite().nullable(),
  length: z.number().finite().nullable(),
  wallThickness: z.number().finite().nullable(),
  doorWidth: z.number().finite().nullable(),
  doorPosition: z.number().finite().nullable(),
  windowWidth: z.number().finite().nullable(),
  windowPosition: z.number().finite().nullable(),
});
export type Parameters = z.infer<typeof parameterSchema>;
export type ParameterKey = keyof Parameters;
export const emptyParameters: Parameters = {
  width: null,
  height: null,
  holeDiameter: null,
  edgeOffset: null,
  centralHoleDiameter: null,
  outerDiameter: null,
  innerDiameter: null,
  boltCircleDiameter: null,
  boltHoleCount: null,
  boltHoleDiameter: null,
  length: null,
  wallThickness: null,
  doorWidth: null,
  doorPosition: null,
  windowWidth: null,
  windowPosition: null,
};
export const analysisSchema = z.object({
  status: z.enum(['ready', 'clarification_required', 'unsupported']),
  designType: designTypeSchema.nullable(),
  units: z.literal('mm'),
  parameters: parameterSchema,
  missingFields: z.array(z.string()),
  clarificationQuestion: z.string().nullable(),
  warnings: z.array(z.string()),
  requestedFormats: z.array(formatSchema),
});
export type Analysis = z.infer<typeof analysisSchema>;
export const requiredFields: Record<z.infer<typeof designTypeSchema>, ParameterKey[]> = {
  rectangular_plate: ['width', 'height', 'holeDiameter', 'edgeOffset'],
  circular_flange: [
    'outerDiameter',
    'innerDiameter',
    'boltCircleDiameter',
    'boltHoleCount',
    'boltHoleDiameter',
  ],
  architectural_room: [
    'width',
    'length',
    'wallThickness',
    'doorWidth',
    'doorPosition',
    'windowWidth',
    'windowPosition',
  ],
};
export type Point = { x: number; y: number };
export type Layer =
  'OUTLINE' | 'HOLES' | 'CENTER' | 'DIMENSIONS' | 'WALLS' | 'DOORS' | 'WINDOWS' | 'LABELS';
export type Entity =
  | { kind: 'line'; layer: Layer; start: Point; end: Point }
  | { kind: 'circle'; layer: Layer; center: Point; radius: number }
  | { kind: 'polyline'; layer: Layer; points: Point[]; closed: boolean }
  | {
      kind: 'arc';
      layer: Layer;
      center: Point;
      radius: number;
      startAngle: number;
      endAngle: number;
    }
  | { kind: 'text'; layer: Layer; position: Point; height: number; value: string }
  | { kind: 'dimension'; layer: Layer; start: Point; end: Point; offset: number; label: string };
export type Geometry = {
  units: 'mm';
  designType: z.infer<typeof designTypeSchema>;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  layers: Layer[];
  entities: Entity[];
};
