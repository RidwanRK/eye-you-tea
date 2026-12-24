// Writes data/collision.json: what stops people on campus (walls, trunks, posts, raised floors), for the game server,
// which cannot build the campus itself (Phase 3 of docs/ROADMAP.md). It builds the campus exactly as the game does,
// through src/world.js, loaded by Vite as the game is.
//   npm run export:collision      after changing the world (npm test fails until you do)
import { createServer } from 'vite';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
export const OUT = fileURLToPath(new URL('../data/collision.json', import.meta.url));

// The builders draw signs and boards on canvases as they go. What they draw does not change what stops people, so a
// canvas that draws nothing stands in for the browser's.
function standInBrowser() {
  const nothing = () => new Proxy(function () {}, {
    get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'width' || k === 'height' ? 256 : k === 'data' ? new Uint8ClampedArray(256 * 256 * 4) : nothing()),
    apply: () => nothing(),
    set: () => true,
  });
  const canvas = () => ({ width: 256, height: 256, style: {}, getContext: () => nothing(), toDataURL: () => '' });
  globalThis.document ??= { createElement: () => canvas(), getElementById: () => null };
  globalThis.OffscreenCanvas ??= class { constructor(w, h) { Object.assign(this, canvas(), { width: w, height: h }); } };
}

// The collision world as data (see CollisionData in shared/collision.js).
export async function buildCollision() {
  standInBrowser();
  const warn = console.warn; console.warn = (...a) => { if (!String(a[0]).includes('already non-indexed')) warn(...a); }; // harmless, and printed hundreds of times
  const vite = await createServer({ root, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const THREE = await vite.ssrLoadModule('three');
    const { buildWorld } = await vite.ssrLoadModule('/src/world.js');
    const { Collision } = await vite.ssrLoadModule('/shared/collision.js');
    const data = JSON.parse(await readFile(new URL('../data/campus.json', import.meta.url), 'utf8'));
    const M = new Proxy({}, { get: (m, k) => (m[k] ??= new THREE.MeshStandardMaterial()) }); // looks do not matter here
    const col = new Collision();
    await buildWorld(data, col, M, { draw: false });
    return col.toJSON();
  } finally {
    console.warn = warn;
    await vite.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const t0 = Date.now(), d = await buildCollision(), text = JSON.stringify(d);
  await writeFile(OUT, text + '\n');
  console.log(`data/collision.json: ${d.walls.length} walls, ${d.circles.length} circles, ${d.floors.length} floors, ${d.flats.length} flats, ${d.seats.length} seats, ${(text.length / 1024).toFixed(0)} KB (${Date.now() - t0} ms)`);
}
