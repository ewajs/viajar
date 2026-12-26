import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/** Served from https://ezequielwajs.com/viajar/ (ADR 0005), so every asset lives under it. */
const base = '/viajar/';
/** The argento theme's page color in src/ui/styles.css: the splash screen and the browser's bars. */
const background = '#eef4fa';

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

// Every one of the owner's apps shares this origin, so cache names start with "viajar-".
export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: { chunkSizeWarningLimit: 1200 }, // MapLibre, in its own chunk
  plugins: [
    // Installable and offline (ADR 0004). The precache is the app; data, terrain and photos
    // are cached as they're used, so new places don't count as an app update.
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        id: base,
        name: 'Viajar',
        short_name: 'Viajar',
        description:
          'Armá tu viaje en auto por la Argentina. Plan your road trip through Argentina.',
        lang: 'es-AR',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: background,
        theme_color: background,
        categories: ['travel', 'navigation'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        clientsClaim: true,
        cacheId: 'viajar',
        maximumFileSizeToCacheInBytes: 4_000_000,
        globPatterns: ['**/*.{js,mjs,css,html,svg,webmanifest}', '**/*-latin-wght-normal-*.woff2'],
        globIgnores: ['data/**', 'photos/**', 'terrain/**'],
        runtimeCaching: [
          // Fresh when there's signal; the last copy at once in any case.
          {
            urlPattern: /\/viajar\/data\/.+\.json$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'viajar-data' },
          },
          // Terrain never changes under the same name.
          {
            urlPattern: /\/viajar\/terrain\/.+/,
            handler: 'CacheFirst',
            options: { cacheName: 'viajar-terrain' },
          },
          {
            urlPattern: /\/viajar\/photos\/.+\.webp$/,
            handler: 'CacheFirst',
            options: { cacheName: 'viajar-photos', expiration: { maxEntries: 3000 } },
          },
        ],
      },
    }),
  ],
});
