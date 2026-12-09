import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { parseEnv } from '../config/env.js';
import { generateTextile } from './textile.js';
import { textileDxf } from './textile-cad.js';
import { executable, textileDwg } from './textile-dwg.js';

const execFileAsync = promisify(execFile);
const tempDirs: string[] = [];

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

const sampleSvg = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 430">',
  '<rect width="360" height="430" fill="#F6F1E7" />',
  '<circle cx="180" cy="215" r="90" fill="#C98D9E" stroke="#829578" stroke-width="3" />',
  '<rect x="12" y="12" width="336" height="406" fill="none" stroke="#C6A56B" stroke-width="6" />',
  '</svg>',
].join('');

describe('textile CAD DXF & DWG export', () => {
  it('resolves LibreDWG executables even when ~/.local/bin is not on PATH', () => {
    const prevPath = process.env.PATH;
    const prevDir = process.env.LIBREDWG_BIN_DIR;
    try {
      delete process.env.LIBREDWG_BIN_DIR;
      process.env.PATH = '/usr/bin:/bin';
      const dxf2dwgPath = executable('dxf2dwg');
      const dwg2dxfPath = executable('dwg2dxf');
      expect(existsSync(dxf2dwgPath)).toBe(true);
      expect(existsSync(dwg2dxfPath)).toBe(true);
    } finally {
      process.env.PATH = prevPath;
      if (prevDir !== undefined) process.env.LIBREDWG_BIN_DIR = prevDir;
    }
  });

  it('writes DXF and R2018 DWG with exact units, limits, extents, viewport, and colors', async () => {
    const env = parseEnv({ NODE_ENV: 'test', GEMINI_MODE: 'mock' } as NodeJS.ProcessEnv);
    const { design } = await generateTextile(
      env,
      'Create a floral bedsheet measuring 90 x 108 inches with ivory background, dusty pink flowers, sage green leaves and golden border.',
    );

    const dxf = await textileDxf(design, 0, sampleSvg);
    const dwg = await textileDwg(dxf);
    expect(dwg.toString('ascii', 0, 6)).toBe('AC1032');

    const dir = await mkdtemp(join(tmpdir(), 'textile-cad-test-'));
    tempDirs.push(dir);
    const dxfPath = join(dir, 'out.dxf');
    const dwgPath = join(dir, 'out.dwg');
    const rtPath = join(dir, 'roundtrip.dxf');
    await writeFile(dxfPath, dxf);
    await writeFile(dwgPath, dwg);
    await execFileAsync(executable('dwg2dxf'), ['-y', '-o', rtPath, dwgPath]);

    const python = process.env.TEXTILE_PYTHON || join(process.cwd(), '..', '.venv/bin/python');
    const pyBin = existsSync(python) ? python : join(process.cwd(), '.venv/bin/python');
    const checkScript = `
import json, sys, ezdxf
d1 = ezdxf.readfile(sys.argv[1])
d2 = ezdxf.readfile(sys.argv[2])
def stats(doc):
    vp = doc.viewports.get('*Active')[0]
    aci = sorted({e.dxf.color for e in doc.modelspace() if e.dxftype() in ('HATCH', 'LWPOLYLINE')})
    tc = sorted({f'#{e.dxf.true_color:06x}' for e in doc.modelspace() if e.dxf.hasattr('true_color')})
    return {
        'insunits': doc.header.get('$INSUNITS'),
        'measurement': doc.header.get('$MEASUREMENT'),
        'fillmode': doc.header.get('$FILLMODE'),
        'lwdisplay': doc.header.get('$LWDISPLAY'),
        'limmax': [round(x, 2) for x in doc.header.get('$LIMMAX')],
        'extmin': [round(x, 2) for x in doc.header.get('$EXTMIN')],
        'extmax': [round(x, 2) for x in doc.header.get('$EXTMAX')],
        'vp_center': [round(vp.dxf.center.x, 2), round(vp.dxf.center.y, 2)],
        'aci': aci,
        'tc': tc,
    }
print(json.dumps({'dxf': stats(d1), 'dwg': stats(d2)}))
`;
    const { stdout } = await execFileAsync(pyBin, ['-c', checkScript, dxfPath, rtPath]);
    const parsed = JSON.parse(stdout) as {
      dxf: {
        insunits: number;
        measurement: number;
        fillmode: number;
        lwdisplay: number;
        limmax: number[];
        extmin: number[];
        extmax: number[];
        vp_center: number[];
        aci: number[];
        tc: string[];
      };
      dwg: {
        insunits: number;
        measurement: number;
        fillmode: number;
        lwdisplay: number;
        limmax: number[];
        extmin: number[];
        extmax: number[];
        vp_center: number[];
        aci: number[];
        tc: string[];
      };
    };

    for (const side of [parsed.dxf, parsed.dwg]) {
      expect(side.insunits).toBe(4);
      expect(side.measurement).toBe(1);
      expect(side.fillmode).toBe(1);
      expect(side.lwdisplay).toBe(1);
      expect(side.limmax).toEqual([2286, 2743.2]);
      expect(side.extmin).toEqual([0, 0, 0]);
      expect(side.extmax).toEqual([2286, 2743.2, 0]);
      expect(side.vp_center).toEqual([1143, 1371.6]);
      expect(side.aci.every((c) => c >= 1 && c <= 255 && c !== 7)).toBe(true);
      expect(side.tc).toEqual(['#829578', '#c6a56b', '#c98d9e', '#f6f1e7']);
    }
  }, 30000);

  it('serves validated DXF and DWG downloads over HTTP', async () => {
    const app = createApp(parseEnv({ NODE_ENV: 'test', GEMINI_MODE: 'mock' } as NodeJS.ProcessEnv));
    const gen = await request(app)
      .post('/api/textiles/generate')
      .send({ prompt: 'Create a floral bedsheet measuring 90 x 108 inches.' })
      .expect(200);
    const design = gen.body.data.design;

    const dxfRes = await request(app)
      .post('/api/textiles/export/dxf')
      .send({ design, productIndex: 0, svg: sampleSvg })
      .expect(200);
    expect(dxfRes.headers['content-type']).toContain('application/dxf');
    expect(dxfRes.text).toContain('SECTION');

    const dwgRes = await request(app)
      .post('/api/textiles/export/dwg')
      .send({ design, productIndex: 0, svg: sampleSvg })
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(dwgRes.headers['content-type']).toContain('application/acad');
    expect((dwgRes.body as Buffer).toString('ascii', 0, 4)).toBe('AC10');
  }, 30000);
});
