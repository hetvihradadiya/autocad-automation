import type { Entity, Geometry, Point } from '@ai-cad/shared';
import { AppError } from '../../utils/errors.js';
const n = (v: number): string => {
  if (!Number.isFinite(v)) throw new AppError(422, 'INVALID_GEOMETRY', 'Non-finite coordinate.');
  return Number(v.toFixed(6)).toString();
};
const pt = (p: Point): string => `(list ${n(p.x)} ${n(p.y)} 0.0)`;
const str = (s: string): string =>
  `"${s
    .replaceAll('\\', '\\\\')
    .replaceAll('"', '\\"')
    .replaceAll('\n', ' ')
    .replaceAll('\r', ' ')}"`;
function entity(e: Entity): string {
  const l = str(e.layer);
  switch (e.kind) {
    case 'line':
      return `(entmake (list '(0 . "LINE") (cons 8 ${l}) (cons 10 ${pt(e.start)}) (cons 11 ${pt(e.end)})))`;
    case 'circle':
      return `(entmake (list '(0 . "CIRCLE") (cons 8 ${l}) (cons 10 ${pt(e.center)}) (cons 40 ${n(e.radius)})))`;
    case 'arc':
      return `(entmake (list '(0 . "ARC") (cons 8 ${l}) (cons 10 ${pt(e.center)}) (cons 40 ${n(e.radius)}) (cons 50 ${n(e.startAngle)}) (cons 51 ${n(e.endAngle)})))`;
    case 'polyline':
      return `(entmake (append (list '(0 . "LWPOLYLINE") (cons 8 ${l}) (cons 90 ${e.points.length}) (cons 70 ${e.closed ? 1 : 0})) (list ${e.points.map((p) => `(cons 10 (list ${n(p.x)} ${n(p.y)}))`).join(' ')})))`;
    case 'text':
      return `(entmake (list '(0 . "TEXT") (cons 8 ${l}) (cons 10 ${pt(e.position)}) (cons 40 ${n(e.height)}) (cons 1 ${str(e.value)})))`;
    case 'dimension': {
      const dx = e.end.x - e.start.x,
        dy = e.end.y - e.start.y;
      const vertical = Math.abs(dy) > Math.abs(dx);
      const d = vertical
        ? { x: e.end.x + e.offset, y: (e.start.y + e.end.y) / 2 }
        : { x: (e.start.x + e.end.x) / 2, y: e.end.y + e.offset };
      return `(command "_.DIMLINEAR" "_non" ${pt(e.start)} "_non" ${pt(e.end)} "_non" ${pt(d)})`;
    }
    default:
      throw new AppError(422, 'UNSUPPORTED_OPERATION', 'Unsupported CAD entity.');
  }
}
export function compileAutoLisp(g: Geometry): string {
  if (g.entities.length > 500) throw new AppError(422, 'ENTITY_LIMIT', 'Entity count exceeds 500.');
  const lines = [
    '; AI CAD Studio deterministic geometry',
    '; Coordinates and dimensions are millimetres',
    '(setvar "CMDECHO" 0)',
    '(setvar "INSUNITS" 4)',
    '(setvar "MEASUREMENT" 1)',
  ];
  for (const layer of g.layers)
    lines.push(
      `(if (not (tblsearch "LAYER" ${str(layer)})) (entmake (list '(0 . "LAYER") (cons 2 ${str(layer)}) '(70 . 0) '(62 . 7) '(6 . "Continuous"))))`,
    );
  for (const e of g.entities) lines.push(entity(e));
  lines.push('(princ (strcat "AI_CAD_ENTITIES=" (itoa (sslength (ssget "_X")))))', '(princ)');
  return lines.join('\n') + '\n';
}
// A fixed script command sequence. Output paths are local Activity argument names
// prefixed with DWGPREFIX so Core Console writes directly into the WorkItem job folder.
export type ScriptOptions = {
  enablePdfPlot?: boolean;
};

export function compileScript(options: ScriptOptions = {}): string {
  // AutoCAD Core Console (accoreconsole.exe) runs headless without ActiveX/COM
  // (vlax-get-acad-object returns nil). Use native AutoCAD commands only.
  // PDF plotting is isolated behind enablePdfPlot until DWG/DXF generation and
  // seed page setup / PC3 behavior are verified on the target engine.
  const lines = [
    '(setvar "FILEDIA" 0)',
    '(setvar "CMDDIA" 0)',
    '(setvar "BACKGROUNDPLOT" 0)',
    '(setvar "EXPERT" 2)',
    '(setvar "TILEMODE" 1)',
    '(load "design.lsp")',
    '(command "_.ZOOM" "_E")',
    '(command "_.SAVEAS" "2018" (strcat (getvar "DWGPREFIX") "design.dwg"))',
    '(command "_.DXFOUT" (strcat (getvar "DWGPREFIX") "design.dxf") "_Version" "2018" 16)',
  ];
  if (options.enablePdfPlot) {
    lines.push(
      '(command "_.-PLOT" "_Y" "Model" "DWG To PDF.pc3" "ISO full bleed A3 (420.00 x 297.00 MM)" "Millimeters" "_Landscape" "_No" "_Extents" "_Fit" "_Center" "_No" "_Yes" "_No" "_No" (strcat (getvar "DWGPREFIX") "design.pdf") "_No" "_Yes")',
    );
  }
  lines.push('(princ "AI_CAD_SCRIPT_DONE")', '(princ)', '');
  return lines.join('\n');
}

function hasBalancedParens(source: string): boolean {
  let depth = 0;
  let inString = false;
  let escaped = false;
  let inComment = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]!;
    if (inComment) {
      if (ch === '\n') inComment = false;
      continue;
    }
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === ';') {
      inComment = true;
    } else if (ch === '"') {
      inString = true;
    } else if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
      if (depth < 0) return false;
    }
  }
  return !inString && depth === 0;
}

export function validateCadScripts(lisp: string, script: string): void {
  if (!lisp.trim() || !hasBalancedParens(lisp))
    throw new AppError(422, 'INVALID_AUTOLISP', 'Generated AutoLISP has unbalanced syntax.');
  if (!lisp.includes('AI_CAD_ENTITIES='))
    throw new AppError(422, 'INVALID_AUTOLISP', 'Generated AutoLISP is missing entity marker.');
  if (!script.trim() || !hasBalancedParens(script))
    throw new AppError(422, 'INVALID_SCRIPT', 'Generated bootstrap script has unbalanced syntax.');
  if (/\b(?:vlax-get-acad-object|vla-[A-Za-z-]+|vl-load-com)\b/i.test(`${lisp}\n${script}`))
    throw new AppError(
      422,
      'UNSUPPORTED_SCRIPT_API',
      'ActiveX/COM (vla-*/vlax-get-acad-object) is not supported in AutoCAD Core Console.',
    );
  for (const required of ['(setvar "FILEDIA" 0)', '(load "design.lsp")', '_.SAVEAS', '_.DXFOUT']) {
    if (!script.includes(required))
      throw new AppError(
        422,
        'INVALID_SCRIPT',
        `Bootstrap script is missing required instruction: ${required}`,
      );
  }
}

function pair(code: number, value: string | number): string {
  return `${code}\n${value}\n`;
}
function xy(p: Point): string {
  return pair(10, n(p.x)) + pair(20, n(p.y)) + pair(30, '0');
}
function dxfEntity(e: Entity): string {
  const base = (kind: string) => pair(0, kind) + pair(8, e.layer);
  switch (e.kind) {
    case 'line':
      return (
        base('LINE') + xy(e.start) + pair(11, n(e.end.x)) + pair(21, n(e.end.y)) + pair(31, '0')
      );
    case 'circle':
      return base('CIRCLE') + xy(e.center) + pair(40, n(e.radius));
    case 'arc':
      return (
        base('ARC') +
        xy(e.center) +
        pair(40, n(e.radius)) +
        pair(50, n(e.startAngle)) +
        pair(51, n(e.endAngle))
      );
    case 'polyline':
      return (
        base('LWPOLYLINE') +
        pair(90, e.points.length) +
        pair(70, e.closed ? 1 : 0) +
        e.points.map((p) => pair(10, n(p.x)) + pair(20, n(p.y))).join('')
      );
    case 'text':
      return (
        base('TEXT') +
        xy(e.position) +
        pair(40, n(e.height)) +
        pair(1, e.value.replace(/[\r\n]/g, ' '))
      );
    case 'dimension': {
      const vertical = Math.abs(e.end.y - e.start.y) > Math.abs(e.end.x - e.start.x);
      const a = vertical
        ? { x: e.start.x + e.offset, y: e.start.y }
        : { x: e.start.x, y: e.start.y + e.offset };
      const b = vertical
        ? { x: e.end.x + e.offset, y: e.end.y }
        : { x: e.end.x, y: e.end.y + e.offset };
      return (
        dxfEntity({ kind: 'line', layer: 'DIMENSIONS', start: e.start, end: a }) +
        dxfEntity({ kind: 'line', layer: 'DIMENSIONS', start: e.end, end: b }) +
        dxfEntity({ kind: 'line', layer: 'DIMENSIONS', start: a, end: b }) +
        dxfEntity({
          kind: 'text',
          layer: 'DIMENSIONS',
          position: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          height: Math.max(2, Math.hypot(b.x - a.x, b.y - a.y) / 25),
          value: e.label,
        })
      );
    }
    default:
      throw new AppError(422, 'UNSUPPORTED_OPERATION', 'Unsupported DXF entity.');
  }
}
export function compileMockDxf(g: Geometry): string {
  let out =
    pair(0, 'SECTION') +
    pair(2, 'HEADER') +
    pair(9, '$ACADVER') +
    pair(1, 'AC1027') +
    pair(9, '$INSUNITS') +
    pair(70, 4) +
    pair(0, 'ENDSEC');
  out +=
    pair(0, 'SECTION') +
    pair(2, 'TABLES') +
    pair(0, 'TABLE') +
    pair(2, 'LAYER') +
    pair(70, g.layers.length);
  for (const l of g.layers)
    out += pair(0, 'LAYER') + pair(2, l) + pair(70, 0) + pair(62, 7) + pair(6, 'CONTINUOUS');
  out += pair(0, 'ENDTAB') + pair(0, 'ENDSEC') + pair(0, 'SECTION') + pair(2, 'ENTITIES');
  for (const e of g.entities) out += dxfEntity(e);
  return out + pair(0, 'ENDSEC') + pair(0, 'EOF');
}
