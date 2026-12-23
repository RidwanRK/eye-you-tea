// Draws data/oic-flags.webp: the flags of the 57 OIC member states on one sheet, in the order of src/oic.js.
// The flags are the public-domain drawings from Wikimedia Commons, as served by flagcdn.com, rasterised here.
//   node scripts/make-flags.js
// It needs sharp, which comes with wrangler (a dev dependency); run it again only when the list changes.
import sharp from 'sharp';
import { OIC, FLAG_COLS, FLAG_ROWS, FLAG_W, FLAG_H } from '../src/oic.js';

const out = new URL('../data/oic-flags.webp', import.meta.url);
if (OIC.length !== 57 || OIC.length > FLAG_COLS * FLAG_ROWS) throw new Error(`expected 57 flags, have ${OIC.length}`);

const cells = await Promise.all(OIC.map(async ([code, name], i) => {
  const res = await fetch(`https://flagcdn.com/${code}.svg`);
  if (!res.ok) throw new Error(`${name} (${code}): ${res.status}`);
  const svg = Buffer.from(await res.arrayBuffer());
  // stretched to 3:2 like the made-to-measure flags on a row of poles
  const input = await sharp(svg, { density: 300 }).resize(FLAG_W, FLAG_H, { fit: 'fill' }).flatten({ background: '#ffffff' }).png().toBuffer();
  return { input, left: (i % FLAG_COLS) * FLAG_W, top: Math.floor(i / FLAG_COLS) * FLAG_H };
}));

await sharp({ create: { width: FLAG_COLS * FLAG_W, height: FLAG_ROWS * FLAG_H, channels: 3, background: '#ffffff' } })
  .composite(cells).webp({ quality: 90 }).toFile(out.pathname.replace(/^\/([A-Za-z]:)/, '$1'));
console.log(`wrote ${OIC.length} flags to data/oic-flags.webp`);
