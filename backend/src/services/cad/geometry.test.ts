import { describe, expect, it } from 'vitest';
import { mockAnalysis } from './analyze.js';
import { buildGeometry } from './geometry.js';
import { compileAutoLisp, compileMockDxf, compileScript, validateCadScripts } from './compiler.js';
import { AppError } from '../../utils/errors.js';

describe('CAD geometry', () => {
  it('extracts the supplied plate example and computes exact hole centers', () => {
    const analysis = mockAnalysis(
      'Create a rectangular mechanical plate of width 200 mm and height 100 mm with four mounting holes of diameter 10 mm. Place each hole centre 15 mm from its nearest two edges. Add a central hole of diameter 40 mm.',
    );
    expect(analysis.status).toBe('ready');
    const g = buildGeometry(analysis);
    expect(
      g.entities
        .filter((e) => e.kind === 'circle' && e.layer === 'HOLES')
        .map((e) => (e.kind === 'circle' ? e.center : null)),
    ).toEqual([
      { x: 15, y: 15 },
      { x: 185, y: 15 },
      { x: 15, y: 85 },
      { x: 185, y: 85 },
      { x: 100, y: 50 },
    ]);
    expect(compileAutoLisp(g)).toContain('AI_CAD_ENTITIES');
    expect(compileMockDxf(g)).toContain('LWPOLYLINE');
  });
  it('rejects overlapping plate holes', () => {
    const a = mockAnalysis(
      'plate width 100 mm height 100 mm holes diameter 10 mm hole offset 15 mm',
    );
    a.parameters.centralHoleDiameter = 90;
    expect(() => buildGeometry(a)).toThrow(AppError);
  });
  it('calculates evenly spaced flange bolt holes', () => {
    const a = mockAnalysis(
      'flange outer diameter 200 mm inner diameter 60 mm bolt circle diameter 140 mm with 6 bolt holes of diameter 12 mm',
    );
    const g = buildGeometry(a);
    expect(g.entities.filter((e) => e.kind === 'circle' && e.layer === 'HOLES')).toHaveLength(7);
  });
  it('leaves wall openings for a room', () => {
    const a = mockAnalysis(
      'room width 5000 mm length 4000 mm wall thickness 200 mm door width 900 mm door position 1000 mm window width 1200 mm window position 2200 mm',
    );
    const g = buildGeometry(a);
    expect(g.entities.some((e) => e.kind === 'line' && e.layer === 'WINDOWS')).toBe(true);
    expect(g.entities.some((e) => e.kind === 'arc' && e.layer === 'DOORS')).toBe(true);
  });

  it('compiles Core Console scripts without ActiveX and validates all design types', () => {
    const script = compileScript();
    expect(script).toContain('_.SAVEAS');
    expect(script).toContain('_.DXFOUT');
    expect(script).not.toContain('vlax-get-acad-object');
    expect(script).not.toContain('vla-');
    expect(script).not.toContain('_.-PLOT');

    const prompts = [
      'Create a rectangular mechanical plate of width 200 mm and height 100 mm with four mounting holes of diameter 10 mm. Place each hole centre 15 mm from its nearest two edges. Add a central hole of diameter 40 mm.',
      'flange outer diameter 200 mm inner diameter 60 mm bolt circle diameter 140 mm with 6 bolt holes of diameter 12 mm',
      'room width 5000 mm length 4000 mm wall thickness 200 mm door width 900 mm door position 1000 mm window width 1200 mm window position 2200 mm',
    ];
    for (const prompt of prompts) {
      const g = buildGeometry(mockAnalysis(prompt));
      expect(() => validateCadScripts(compileAutoLisp(g), script)).not.toThrow();
    }
    expect(() => validateCadScripts('(princ "AI_CAD_ENTITIES=0")', '(vla-SaveAs doc)')).toThrow(
      AppError,
    );
    expect(() => validateCadScripts('(princ "AI_CAD_ENTITIES=0"', script)).toThrow(AppError);
  });
});
