import { writeFile } from 'node:fs/promises';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseEnv } from '../src/config/env.js';
import { generateTextile } from '../src/services/textile.js';
import { textileDxf } from '../src/services/textile-cad.js';
import { TextilePreview } from '../../frontend/components/textile-preview.js';

const prompts = [
  'Create one large floral mandala covering the entire bedsheet using concentric circles and progressively larger petals.',
  'Create 15 concentric circles with alternating colours on a bedsheet.',
  'Create a pastel blue, beige and cream square-grid checkerboard bedsheet.',
  'Create an abstract patchwork bedsheet with pink, purple, blue and cream blocks containing arcs, circles, waves and stripes.',
  'Create an artistic illustration of a traditional Indian woman surrounded by flowers on a bedsheet.',
  'Create a half-drop floral bedsheet with matching cushions and pillow covers.',
];
const env = parseEnv({ GEMINI_MODE: 'mock' });
for (let i = 0; i < prompts.length; i++) {
  const { design } = await generateTextile(env, prompts[i]!);
  if (design.status !== 'ready') throw new Error(`Prompt ${i + 1} was not ready`);
  for (let j = 0; j < design.products.length; j++) {
    const product = design.products[j]!;
    const svg = renderToStaticMarkup(
      <TextilePreview design={design} product={product} index={j} />,
    );
    const dxf = await textileDxf(design, j, svg);
    const prefix = `/tmp/textile-cad-${i + 1}-${j + 1}`;
    await writeFile(`${prefix}.svg`, svg);
    await writeFile(`${prefix}.json`, JSON.stringify({ design, productIndex: j, svg }));
    await writeFile(`${prefix}.dxf`, dxf);
    console.log(
      `${prefix}: ${dxf.length} bytes, ${product.width}x${product.height} ${design.units}`,
    );
  }
}
