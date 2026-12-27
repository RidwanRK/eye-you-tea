// Where each file the game loads ends up. In the build, Vite copies them into assets/ with a fingerprint of their contents
// in the name (assets/data/campus-3f9a1c2b.json), so a browser can keep them for good and still never use an old copy.
// In development they are served from where they are.
// (collision.json is for the game server only, so it stays out of the game)
const urls = import.meta.glob(['../data/*.json', '!../data/collision.json', '../data/*.png', '../data/*.webp', '../models/*.glb', '../models/*.bin', '../models/*.webp', '../tex/*/*.webp'], { eager: true, query: '?url', import: 'default' });

// path: as in the repository, e.g. 'data/campus.json' or 'tex/1k/brick_c.webp'
export function asset(path) {
  const url = urls['../' + path];
  if (url) return url;
  console.warn(`not among the game's files: ${path}`);
  return './' + path; // fails like any missing file, and the loaders put a stand-in in its place
}
