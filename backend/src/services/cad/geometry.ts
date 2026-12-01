import {
  requiredFields,
  type Analysis,
  type Entity,
  type Geometry,
  type Parameters,
  type Point,
} from '@ai-cad/shared';
import { AppError } from '../../utils/errors.js';

const limit = 100000;
function invalid(message: string): never {
  throw new AppError(422, 'INVALID_GEOMETRY', message);
}
function number(p: Parameters, key: keyof Parameters): number {
  const value = p[key];
  if (value === null || !Number.isFinite(value) || value <= 0 || value > limit)
    invalid(`${key} must be between 0 and ${limit} mm.`);
  return value;
}
function line(layer: Entity['layer'], x1: number, y1: number, x2: number, y2: number): Entity {
  return { kind: 'line', layer, start: { x: x1, y: y1 }, end: { x: x2, y: y2 } };
}
function circle(layer: Entity['layer'], x: number, y: number, r: number): Entity {
  return { kind: 'circle', layer, center: { x, y }, radius: r };
}
function dimension(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  offset: number,
  label: string,
): Entity {
  return {
    kind: 'dimension',
    layer: 'DIMENSIONS',
    start: { x: x1, y: y1 },
    end: { x: x2, y: y2 },
    offset,
    label,
  };
}
function center(x: number, y: number, r: number): Entity[] {
  const d = Math.max(r * 1.3, 4);
  return [line('CENTER', x - d, y, x + d, y), line('CENTER', x, y - d, x, y + d)];
}
function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
export function buildGeometry(analysis: Analysis): Geometry {
  if (analysis.status !== 'ready' || !analysis.designType)
    invalid('Complete the design before building geometry.');
  const type = analysis.designType;
  for (const key of requiredFields[type])
    if (analysis.parameters[key] === null) invalid(`Missing ${key}.`);
  const p = analysis.parameters;
  const e: Entity[] = [];
  let maxX: number, maxY: number;
  if (type === 'rectangular_plate') {
    const w = number(p, 'width'),
      h = number(p, 'height'),
      hd = number(p, 'holeDiameter'),
      o = number(p, 'edgeOffset');
    const cr = p.centralHoleDiameter === null ? 0 : number(p, 'centralHoleDiameter') / 2,
      hr = hd / 2;
    if (o <= hr || o + hr >= Math.min(w, h) / 2)
      invalid('Mounting holes must fit inside separate plate corners.');
    const holes = [
      { x: o, y: o },
      { x: w - o, y: o },
      { x: o, y: h - o },
      { x: w - o, y: h - o },
    ];
    if (
      cr > 0 &&
      (cr >= Math.min(w, h) / 2 || holes.some((q) => dist(q, { x: w / 2, y: h / 2 }) <= cr + hr))
    )
      invalid('Central hole overlaps mounting holes or crosses the boundary.');
    e.push({
      kind: 'polyline',
      layer: 'OUTLINE',
      points: [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: w, y: h },
        { x: 0, y: h },
      ],
      closed: true,
    });
    for (const q of holes) e.push(circle('HOLES', q.x, q.y, hr), ...center(q.x, q.y, hr));
    if (cr) e.push(circle('HOLES', w / 2, h / 2, cr), ...center(w / 2, h / 2, cr));
    e.push(
      dimension(0, 0, w, 0, -Math.max(15, h * 0.12), `${w} mm`),
      dimension(w, 0, w, h, Math.max(15, w * 0.12), `${h} mm`),
    );
    maxX = w;
    maxY = h;
  } else if (type === 'circular_flange') {
    const od = number(p, 'outerDiameter'),
      id = number(p, 'innerDiameter'),
      bcd = number(p, 'boltCircleDiameter'),
      count = number(p, 'boltHoleCount'),
      hd = number(p, 'boltHoleDiameter');
    if (!Number.isInteger(count) || count < 3 || count > 64)
      invalid('Bolt hole count must be an integer from 3 to 64.');
    if (!(id < od && bcd - hd > id && bcd + hd < od))
      invalid('Flange ring or bolt circle does not fit.');
    if (2 * (bcd / 2) * Math.sin(Math.PI / count) <= hd) invalid('Bolt holes overlap.');
    const r = od / 2;
    e.push(
      circle('OUTLINE', r, r, r),
      circle('HOLES', r, r, id / 2),
      circle('CENTER', r, r, bcd / 2),
      ...center(r, r, r),
    );
    for (let i = 0; i < count; i++) {
      const a = (2 * Math.PI * i) / count;
      const x = r + (bcd / 2) * Math.cos(a),
        y = r + (bcd / 2) * Math.sin(a);
      e.push(circle('HOLES', x, y, hd / 2), ...center(x, y, hd / 2));
    }
    e.push(dimension(0, 0, od, 0, -Math.max(15, od * 0.12), `Ø${od} mm`));
    maxX = od;
    maxY = od;
  } else {
    const w = number(p, 'width'),
      h = number(p, 'length'),
      t = number(p, 'wallThickness');
    const dw = number(p, 'doorWidth'),
      dp = number(p, 'doorPosition'),
      ww = number(p, 'windowWidth'),
      wp = number(p, 'windowPosition');
    if (t >= Math.min(w, h) / 4) invalid('Wall thickness is too large for this room.');
    if (dp < t || dp + dw > w - t || wp < t || wp + ww > w - t)
      invalid('Door or window opening crosses a corner.');
    if (dw >= w - 2 * t || ww >= w - 2 * t) invalid('Openings are too wide.');
    // Door lies on the south wall; window lies on the north wall.
    for (const y of [0, t]) {
      e.push(line('WALLS', 0, y, dp, y), line('WALLS', dp + dw, y, w, y));
    }
    for (const y of [h, h - t]) {
      e.push(line('WALLS', 0, y, wp, y), line('WALLS', wp + ww, y, w, y));
    }
    for (const x of [0, t, w - t, w]) e.push(line('WALLS', x, 0, x, h));
    e.push(
      line('WALLS', 0, 0, t, 0),
      line('WALLS', w - t, 0, w, 0),
      line('WALLS', 0, h, t, h),
      line('WALLS', w - t, h, w, h),
    );
    e.push(line('DOORS', dp, t, dp, t + dw), {
      kind: 'arc',
      layer: 'DOORS',
      center: { x: dp, y: t },
      radius: dw,
      startAngle: 0,
      endAngle: 90,
    });
    e.push(
      line('WINDOWS', wp, h - t / 2, wp + ww, h - t / 2),
      line('WINDOWS', wp, h, wp, h - t),
      line('WINDOWS', wp + ww, h, wp + ww, h - t),
    );
    e.push({
      kind: 'text',
      layer: 'LABELS',
      position: { x: w / 2, y: h / 2 },
      height: Math.min(w, h) / 25,
      value: 'ROOM',
    });
    e.push(
      dimension(0, 0, w, 0, -Math.max(15, h * 0.12), `${w} mm`),
      dimension(w, 0, w, h, Math.max(15, w * 0.12), `${h} mm`),
    );
    maxX = w;
    maxY = h;
  }
  if (e.length > 500) invalid('Entity count exceeds 500.');
  return {
    units: 'mm',
    designType: type,
    bounds: { minX: 0, minY: 0, maxX, maxY },
    layers: [...new Set(e.map((x) => x.layer))],
    entities: e,
  };
}
