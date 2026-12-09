import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it } from 'vitest';
import { fixturePath } from './fixture-path.js';

const directories: string[] = [];

afterEach(async () => {
  for (const directory of directories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

it('accepts temporary fixtures and rejects paths that escape through a symlink', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'textile-fixture-test-'));
  directories.push(directory);
  const fixture = join(directory, 'request.json');
  await writeFile(fixture, '{}');
  await expect(fixturePath(fixture, '.json')).resolves.toBe(fixture);

  const outside = fileURLToPath(new URL('../../package.json', import.meta.url));
  await expect(fixturePath(outside, '.json')).rejects.toThrow('temporary directory');
  const linked = join(directory, 'linked.json');
  await symlink(outside, linked);
  await expect(fixturePath(linked, '.json')).rejects.toThrow('temporary directory');
});
