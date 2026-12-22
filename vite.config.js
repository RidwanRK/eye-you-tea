import { defineConfig } from 'vite';
import { serviceWorker } from './build/service-worker.js';

export default defineConfig({
  // relative links, so the built site works from any folder (Cloudflare Pages, GitHub Pages, a USB stick behind a server)
  base: './',
  build: {
    assetsInlineLimit: 0, // every file stays a file: the service worker and the browser cache deal in files
    chunkSizeWarningLimit: 1200, // three.js alone is about 700 KB before compression
    rolldownOptions: {
      output: {
        // keep each file's folder, so the 1k and 2k textures (same names) stay apart: assets/tex/2k/brick_c-<hash>.webp
        assetFileNames: info => {
          const from = (info.originalFileNames?.[0] || '').replace(/\\/g, '/');
          const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/') + 1) : '';
          return `assets/${dir}[name]-[hash][extname]`;
        },
        // three.js in a file of its own: it changes far less often than the game, so returning players keep it
        manualChunks: id => (id.includes('node_modules/three/') ? 'three' : undefined),
      },
    },
  },
  plugins: [serviceWorker()],
});
