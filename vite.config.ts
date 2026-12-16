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
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        // lesson audio is cached when the user downloads a lesson (see lib/offline.ts), not on install
        navigateFallback: 'index.html',
      },
    }),
  ],
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
})
