// Собирает проверки с JSX в обычный ES-модуль: Node умеет срезать типы,
// но не умеет JSX, а отдельный сборщик ставить незачем — берём Vite.
import { build } from 'vite'
import react from '@vitejs/plugin-react'

await build({
  configFile: false,
  logLevel: 'warn',
  plugins: [react()],
  build: {
    ssr: 'verify/render-check.ts',
    outDir: 'verify/.out',
    emptyOutDir: true,
    minify: false,
    target: 'node22',
  },
})
console.log('проверки собраны в verify/.out')
