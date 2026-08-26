// Проверка собранного dist/ перед публикацией.
//
// Ловит поломки, которых не видно ни в типах, ни в тестах логики: приложение
// собирается, страница открывается — и падает уже на телефоне, потому что
// wasm или шрифты ищутся не по тому адресу. Ровно так однажды и случилось:
// import.meta.env.BASE_URL был вынесен в переменную, Vite перестал подставлять
// значение, и база не открывалась вовсе.
//
// Запуск: node verify/build-check.mjs (входит в npm run build)

import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const DIST = 'dist'
const problems = []

function fail(message) {
  problems.push(message)
}

// базовый путь берём из самого конфига, чтобы проверка не разъехалась с ним
const config = readFileSync('vite.config.ts', 'utf8')
const baseMatch = config.match(/const PROD_BASE = '([^']+)'/)
if (!baseMatch) {
  console.error('не нашёл PROD_BASE в vite.config.ts')
  process.exit(1)
}
const BASE = baseMatch[1]
console.log(`базовый путь: ${BASE}`)

// --- файлы на месте ---
const required = [
  ['sql-wasm.wasm', 500_000],
  ['fonts/Arimo-Regular.ttf', 10_000],
  ['fonts/Arimo-Bold.ttf', 10_000],
  ['index.html', 500],
  ['sw.js', 500],
  ['manifest.webmanifest', 100],
  ['icons/apple-touch-icon.png', 1000],
  ['icons/icon-192.png', 1000],
  ['icons/icon-512.png', 1000],
  ['icons/icon-maskable-512.png', 1000],
]
for (const [path, minSize] of required) {
  const full = join(DIST, path)
  if (!existsSync(full)) {
    fail(`нет файла ${path}`)
  } else if (statSync(full).size < minSize) {
    fail(`${path} подозрительно маленький (${statSync(full).size} Б)`)
  }
}

// --- базовый путь реально подставлен ---
const html = existsSync(join(DIST, 'index.html'))
  ? readFileSync(join(DIST, 'index.html'), 'utf8')
  : ''
if (!html.includes(`${BASE}assets/`)) {
  fail(`index.html не ссылается на ${BASE}assets/ — база подставлена неверно`)
}

const chunks = existsSync(join(DIST, 'assets'))
  ? readdirSync(join(DIST, 'assets')).filter((name) => name.endsWith('.js'))
  : []
const code = chunks.map((name) => readFileSync(join(DIST, 'assets', name), 'utf8')).join('\n')

if (!code.includes(BASE)) {
  fail(`в коде нет строки ${BASE} — база не подставилась вообще`)
}
// Главный признак: при удачной подстановке Vite заменяет import.meta.env.BASE_URL
// на строковый литерал, и само имя BASE_URL из кода исчезает. Если оно осталось —
// значит, обращение записано так, что шаблон подстановки не совпал, и в рантайме
// там будет undefined. Проверять просто наличие BASE в бандле бесполезно: эту же
// строку кладут туда служебные куски Vite и регистрация service worker.
if (code.includes('BASE_URL')) {
  fail(
    'в бандле осталось имя BASE_URL: import.meta.env.BASE_URL не подставился, ' +
    'wasm и шрифты будут запрашиваться из корня домена',
  )
}

// --- всё нужное для офлайна попало в precache ---
const sw = existsSync(join(DIST, 'sw.js')) ? readFileSync(join(DIST, 'sw.js'), 'utf8') : ''
const manifestFiles = [...sw.matchAll(/"url":\s*"([^"]+)"/g)].map((m) => m[1])
const precached = manifestFiles.length
  ? manifestFiles
  : [...sw.matchAll(/url:\s*"([^"]+)"/g)].map((m) => m[1])

for (const needed of ['sql-wasm.wasm', 'Arimo-Regular.ttf', 'Arimo-Bold.ttf', 'index.html']) {
  if (!precached.some((url) => url.includes(needed))) {
    fail(`${needed} не попал в precache service worker — офлайн работать не будет`)
  }
}

// --- итог ---
if (problems.length) {
  console.error(`\nсборка непригодна для публикации, проблем: ${problems.length}`)
  for (const problem of problems) console.error(' •', problem)
  process.exit(1)
}
console.log(`файлов в precache: ${precached.length}`)
console.log('сборка проверена: пути на месте, офлайн-набор полный')
