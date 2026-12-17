import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// base './' so the same build works from any folder: GitHub Pages, a Telegram Mini App URL, or a phone's home screen.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Sakeenah — domla darslari',
        short_name: 'Sakeenah',
        description: "Abdulloh domla ma'ruzalari asosidagi kurslar: tinglash, o'zini tekshirish va amal.",
        lang: 'uz',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#F3F6F4',
        theme_color: '#0E7C66',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      workbox: {
        // course content (content/<course>/*.json, written by the pipeline's publish) is small and precached too:
        // after the first visit the app starts offline with the published lessons, not the bundled fallback
        // tekshir/ is the author's offline review page (public/tekshir, not part of the app): precached with it, so
        // it opens offline after one visit; its own manifest and icons too
        globPatterns: ['**/*.{js,css,html,svg,woff2}', 'content/**/*.json', 'tekshir/*.{webmanifest,png}'],
        // lesson audio is cached when the user downloads a lesson (see lib/offline.ts), not on install, and never here
        navigateFallback: 'index.html',
        // ...but never for tekshir/: offline it is its own precached index.html, not the app's
        navigateFallbackDenylist: [/\/tekshir(\/|$)/],
        // content files the precache does not hold (none in a normal build): from the cache at once, refreshed in the
        // background. Precached content is updated with the service worker, i.e. on the start after a deploy
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/content\/[^/]+\/[^/]+\.json$/.test(url.pathname),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'sakeenah-content-v1', cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 400 } },
          },
        ],
      },
    }),
  ],
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
})
