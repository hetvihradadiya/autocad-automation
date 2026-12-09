import { readFile, writeFile } from 'node:fs/promises';
import { textileDwg } from '../src/services/textile-dwg.js';

const input = process.argv[2];
if (!input) throw new Error('Pass a previously validated textile DXF path.');
const dwg = await textileDwg(await readFile(input));
const output = input.replace(/\.dxf$/i, '.dwg');
await writeFile(output, dwg);
console.log(`Verified LibreDWG output ${output}: ${dwg.length} bytes`);
