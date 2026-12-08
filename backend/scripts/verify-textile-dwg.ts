import { readFile, writeFile } from 'node:fs/promises';
import { readEnv } from '../src/config/env.js';
import { TextileDwg } from '../src/services/textile-dwg.js';

const input = process.argv[2];
if (!input) throw new Error('Pass a previously validated textile DXF path.');
const env = readEnv();
const cad = new TextileDwg(env);
const jobId = await cad.submit(await readFile(input), true);
console.log(`Submitted textile DWG job ${jobId}`);
let status = 'pending';
for (let i = 0; i < 90; i++) {
  await new Promise((resolve) => setTimeout(resolve, 2000));
  status = await cad.status(jobId);
  if (status === 'success' || status.startsWith('failed')) break;
}
if (status !== 'success') throw new Error(`APS conversion finished with ${status}`);
const dwg = await cad.download(jobId);
const output = input.replace(/\.dxf$/i, '.dwg');
await writeFile(output, dwg);
console.log(`Verified native DWG ${output}: ${dwg.length} bytes`);
