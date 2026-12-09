import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateTextile, type TextileDesign } from '@ai-cad/shared';
import { executable } from './textile-dwg.js';
import { AppError } from '../utils/errors.js';
const run = promisify(execFile);
export async function referenceImage(data: string, kind: 'png' | 'jpeg' | 'dwg') {
  const bytes = Buffer.from(data, 'base64');
  const valid =
    kind === 'png'
      ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : kind === 'jpeg'
        ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
        : /^AC10\d\d/.test(bytes.toString('ascii', 0, 6));
  if (!valid)
    throw new AppError(400, 'INVALID_FILE', 'File contents do not match the selected format.');
  if (kind !== 'dwg') return `data:image/${kind};base64,${data}`;
  const dir = await mkdtemp(join(tmpdir(), 'inspiration-'));
  try {
    await writeFile(join(dir, 'input.dwg'), bytes);
    await run(executable('dwg2dxf'), ['-o', join(dir, 'input.dxf'), join(dir, 'input.dwg')], {
      timeout: 30000,
      maxBuffer: 100000,
    });
    await run(
      process.env.TEXTILE_PYTHON ||
        fileURLToPath(new URL('../../../.venv/bin/python', import.meta.url)),
      [
        fileURLToPath(new URL('../../scripts/inspiration-preview.py', import.meta.url)),
        join(dir, 'input.dxf'),
        join(dir, 'preview.png'),
      ],
      { timeout: 30000, maxBuffer: 100000 },
    );
    const png = await readFile(join(dir, 'preview.png'));
    return `data:image/png;base64,${png.toString('base64')}`;
  } catch {
    throw new AppError(
      422,
      'DWG_PREVIEW_FAILED',
      'DWG preview failed. Install LibreDWG and the textile Python development requirements, or upload a PNG/JPG export.',
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
export function variations(source: TextileDesign, count: number): TextileDesign[] {
  return Array.from({ length: count }, (_, i) => {
    const design = structuredClone(source);
    design.palette = source.palette.map((hex) => {
      const rgb = [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16));
      const angle = ((i + 1) * 2 * Math.PI) / (count + 1);
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const [r, g, b] = rgb as [number, number, number];
      const values = [
        (0.299 + 0.701 * c + 0.168 * s) * r +
          (0.587 - 0.587 * c + 0.33 * s) * g +
          (0.114 - 0.114 * c - 0.497 * s) * b,
        (0.299 - 0.299 * c - 0.328 * s) * r +
          (0.587 + 0.413 * c + 0.035 * s) * g +
          (0.114 - 0.114 * c + 0.292 * s) * b,
        (0.299 - 0.3 * c + 1.25 * s) * r +
          (0.587 - 0.588 * c - 1.05 * s) * g +
          (0.114 + 0.886 * c - 0.203 * s) * b,
      ];
      return (
        '#' +
        values
          .map((v) =>
            Math.max(0, Math.min(255, Math.round(v)))
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')
      );
    });
    design.motifs.forEach((m) => {
      m.rotation = (m.rotation + i * 13) % 360;
    });
    design.products.forEach((p) => {
      p.repeat.density = (['low', 'medium', 'high'] as const)[i % 3]!;
    });
    return validateTextile(design);
  });
}
