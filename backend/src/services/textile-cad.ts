import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TextileDesign } from '@ai-cad/shared';
import { AppError } from '../utils/errors.js';

const script = fileURLToPath(new URL('../../scripts/svg_to_dxf.py', import.meta.url));
const python =
  process.env.TEXTILE_PYTHON ||
  fileURLToPath(new URL('../../../.venv/bin/python', import.meta.url));

export async function textileDxf(
  design: TextileDesign,
  productIndex: number,
  svg: string,
): Promise<Buffer> {
  const product = design.products[productIndex];
  if (!product || design.status !== 'ready')
    throw new AppError(400, 'INVALID_PRODUCT', 'Choose a ready textile product.');
  if (svg.length < 100 || svg.length > 3_000_000)
    throw new AppError(400, 'INVALID_SVG', 'Vector artwork is missing or too large.');
  const dir = await mkdtemp(join(tmpdir(), 'textile-cad-'));
  try {
    const input = join(dir, 'artwork.svg');
    const output = join(dir, 'artwork.dxf');
    await writeFile(input, svg, 'utf8');
    const result = await new Promise<{ code: number | null; stderr: string }>((resolve, reject) => {
      const child = spawn(
        python,
        [
          script,
          input,
          output,
          '--width',
          String(product.width),
          '--height',
          String(product.height),
          '--unit',
          design.units,
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] },
      );
      let stderr = '';
      const timer = setTimeout(() => child.kill('SIGKILL'), 90000);
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString().slice(0, 2000);
      });
      child.on('error', reject);
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve({ code, stderr });
      });
    });
    if (result.code !== 0)
      throw new AppError(
        422,
        'DXF_CONVERSION_FAILED',
        result.stderr.trim() || 'Vector artwork could not be converted.',
      );
    const file = await readFile(output);
    if (file.length < 1024 || !file.toString('ascii', 0, 100).includes('SECTION'))
      throw new AppError(422, 'DXF_INVALID', 'DXF writer produced an invalid or empty file.');
    return file;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
