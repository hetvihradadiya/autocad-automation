import { spawn } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { AppError } from '../utils/errors.js';

const validator = fileURLToPath(new URL('../../scripts/validate_textile_dwg.py', import.meta.url));
const python =
  process.env.TEXTILE_PYTHON ||
  fileURLToPath(new URL('../../../.venv/bin/python', import.meta.url));

async function run(command: string, args: string[], description: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), 90_000);
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString().slice(0, 1500);
    });
    child.on('error', (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      reject(
        new AppError(
          503,
          'LIBREDWG_UNAVAILABLE',
          `${description} is unavailable: ${error.code === 'ENOENT' ? 'install LibreDWG tools or set LIBREDWG_BIN_DIR.' : error.message}`,
        ),
      );
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else
        reject(
          new AppError(
            422,
            'LIBREDWG_CONVERSION_FAILED',
            `${description} failed${code === null ? ' or timed out' : ` (exit ${code})`}: ${stderr.trim().slice(0, 500)}`,
          ),
        );
    });
  });
}

function isExecutable(filePath: string): boolean {
  try {
    accessSync(filePath, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function executable(name: string): string {
  const dir = process.env.LIBREDWG_BIN_DIR;
  if (dir) return join(dir, name);
  const candidates = [
    ...(process.env.PATH?.split(delimiter).filter(Boolean) ?? []),
    join(homedir(), '.local', 'bin'),
    '/usr/local/bin',
    '/usr/bin',
    '/opt/libredwg/bin',
  ];
  for (const candidateDir of candidates) {
    const full = join(candidateDir, name);
    if (isExecutable(full)) return full;
  }
  return name;
}

/** Local, free DXF-to-DWG conversion. Never invokes APS or Gemini. */
export async function textileDwg(dxf: Buffer): Promise<Buffer> {
  if (dxf.length < 1024 || !dxf.toString('ascii', 0, 100).includes('SECTION'))
    throw new AppError(422, 'DXF_INVALID', 'Cannot convert an empty or invalid textile DXF.');
  const dir = await mkdtemp(join(tmpdir(), 'textile-dwg-'));
  try {
    const source = join(dir, 'source.dxf');
    const output = join(dir, 'artwork.dwg');
    const roundtrip = join(dir, 'roundtrip.dxf');
    await writeFile(source, dxf);
    await run(executable('dxf2dwg'), ['--as', 'r2018', '-o', output, source], 'LibreDWG dxf2dwg');
    const dwg = await readFile(output).catch(() => Buffer.alloc(0));
    if (dwg.length < 1024 || dwg.toString('ascii', 0, 4) !== 'AC10')
      throw new AppError(422, 'DWG_INVALID', 'LibreDWG produced an empty or invalid DWG.');
    await run(executable('dwg2dxf'), ['-o', roundtrip, output], 'LibreDWG dwg2dxf');
    await run(python, [validator, source, roundtrip], 'DWG round-trip validation');
    return dwg;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
