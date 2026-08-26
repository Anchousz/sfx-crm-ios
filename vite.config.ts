import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// На GitHub Pages приложение живёт в подпапке /sfx-crm-ios/, в dev — в корне.
// Пути к wasm и шрифтам берутся из import.meta.env.BASE_URL, так что работает и там и там.
const PROD_BASE = '/sfx-crm-ios/'

export default defineConfig(({ command }) => {
  const base = command === 'build' ? PROD_BASE : '/'
  return {
    base,
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['sql-wasm.wasm', 'fonts/*.ttf', 'icons/*.png'],
        manifest: {
          name: 'SFX CRM — сметы на спецэффекты',
          short_name: 'SFX CRM',
          description:
            'Сметы на спецэффекты: каталог, комплекты, проекты, календарь. ' +
            'Работает офлайн, данные хранятся только в телефоне.',
          lang: 'ru',
          dir: 'ltr',
          start_url: PROD_BASE,
          scope: PROD_BASE,
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#0f1014',
          theme_color: '#0f1014',
          icons: [
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            {
              src: 'icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,wasm,ttf,png,svg,ico}'],
          // html2canvas и dompurify тянет jsPDF ради doc.html(), которым мы не
          // пользуемся: ~230 КБ, которые незачем скачивать при установке.
          globIgnores: ['**/html2canvas-*.js', '**/purify.es-*.js'],
          // sql-wasm.wasm ~640 КБ — дефолтный лимит Workbox в 2 МБ выбросил бы
          // часть файлов из precache, и офлайн-запуск сломался бы молча.
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          navigateFallback: `${PROD_BASE}index.html`,
        },
      }),
    ],
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 1200,
    },
  }
})
