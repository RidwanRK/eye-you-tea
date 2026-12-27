// Vite plugin: writes sw.js into the build, with the list of the build's own files in it.
// The service worker keeps the game on the player's computer: a second visit starts without downloading anything, and
// with no connection at all the campus still opens (alone, as multiplayer needs the network).
// - Installing stores what the game needs to start: the page, its code, the campus data, the student and how people move,
//   and the 1k textures. The woman and the 2k set (High and Ultra) are stored the first time they are used.
// - Files in assets/ carry a fingerprint of their contents in their name, so a stored copy is always right.
// - The page itself is asked of the network first, and the stored copy is used only when that fails, so a new version
//   of the game is picked up on the next visit.
// - When a new version is installed, files of older versions are deleted.

const START = f => f === 'index.html' || /\.(js|css)$/.test(f) || f.startsWith('assets/data/') || /^assets\/models\/(student|motion|faces|outfits)-/.test(f) || f.startsWith('assets/tex/1k/');

export function serviceWorker() {
  return {
    name: 'eyeyoutea-service-worker',
    apply: 'build',
    enforce: 'post', // after Vite has added index.html to the build
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter(f => !f.endsWith('.map')).sort();
      const start = files.filter(START), all = files;
      const version = hash(all.join('\n'));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker(version, start, all) });
    },
  };
}

// A short checksum (FNV-1a): a new list of files is a new version.
function hash(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); }

function worker(version, start, all) {
  return `// Made by build/service-worker.js: change that file, not this one.
const VERSION = ${JSON.stringify(version)};
const START = ${JSON.stringify(start)};
const ALL = new Set(${JSON.stringify(all)});
const KEEP = 'eyeyoutea-' + VERSION;
const scope = new URL(self.registration.scope);
const own = url => url.origin === scope.origin && url.pathname.startsWith(scope.pathname);
const file = url => decodeURIComponent(url.pathname.slice(scope.pathname.length)) || 'index.html';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(KEEP).then(cache => cache.addAll(START.map(f => new URL(f, scope).href))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith('eyeyoutea-') && name !== KEEP) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || !own(url)) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match(new URL('index.html', scope).href)));
    return;
  }
  if (!ALL.has(file(url))) return; // not part of this version: leave it to the network
  event.respondWith((async () => {
    const cache = await caches.open(KEEP), hit = await cache.match(request);
    if (hit) return hit;
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  })());
});
`;
}
