import { readFile, writeFile } from 'node:fs/promises';
import { textileDwg } from '../src/services/textile-dwg.js';
import { fixturePath } from './fixture-path.js';

const input = process.argv[2];
if (!input) throw new Error('Pass a previously validated textile DXF path.');
const fixture = await fixturePath(input, '.dxf');
const dwg = await textileDwg(await readFile(fixture));
const output = fixture.slice(0, -4) + '.dwg';
await writeFile(output, dwg);
console.log(`Verified LibreDWG output ${output}: ${dwg.length} bytes`);
