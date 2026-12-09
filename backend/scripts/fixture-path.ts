import { realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, relative, resolve, sep } from 'node:path';

/** CLI verification fixtures must be real files inside the temporary directory. */
export async function fixturePath(input: string, extension: '.dxf' | '.json'): Promise<string> {
  const root = await realpath(tmpdir());
  const file = await realpath(resolve(input));
  const pathWithinRoot = relative(root, file);
  if (
    !pathWithinRoot ||
    pathWithinRoot === '..' ||
    pathWithinRoot.startsWith(`..${sep}`) ||
    extname(file).toLowerCase() !== extension
  ) {
    throw new Error(`Pass a ${extension} fixture inside the temporary directory.`);
  }
  return file;
}
