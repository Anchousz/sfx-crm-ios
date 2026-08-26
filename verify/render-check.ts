// Дымовая проверка экранов: каждый вид рендерится с настоящей базой.
// Ловит битые импорты, ошибки хуков и падения на этапе отрисовки.
// Запуск: node verify/render-check.ts

import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { join } from 'node:path'
import { openDatabase } from '../src/lib/sqlite.ts'
import * as db from '../src/lib/db.ts'
import { UiProvider } from '../src/components/ui.tsx'
import { TabBar } from '../src/components/TabBar.tsx'
import { EstimateView } from '../src/views/EstimateView.tsx'
import { ProjectsView } from '../src/views/ProjectsView.tsx'
import { CalendarView } from '../src/views/CalendarView.tsx'
import { CatalogView } from '../src/views/CatalogView.tsx'
import { SettingsView } from '../src/views/SettingsView.tsx'
import { useEstimate } from '../src/useEstimate.ts'

// запускается из корня проекта — так путь верен и для собранной версии
const ROOT = process.cwd()

await openDatabase(join(ROOT, 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'))
db.initDb()

// немного данных, чтобы экраны рисовали не только пустые состояния
const category = db.findOrCreateCategory('Оборудование')
db.addItem(category, 'Дым-машина Antari Z-3000', 4500, 'шт', 3)
db.addItem(category, 'Хейзер', 3800, 'шт', null)
db.savePreset('Дождь стандарт', [{ name: 'Дым-машина Antari Z-3000', price: 4500, qty: 2, unit: 'шт' }])
db.saveProject('Реклама банка', 'ВТБ', [
  { label: '01.03.2026', note: 'Мосфильм', lines: [{ name: 'Дым-машина Antari Z-3000', price: 4500, qty: 2, unit: 'шт' }] },
], 'финальная', 7)
db.setSetting('company_name', 'SFX Studio')

let failures = 0

function Harness({ view }: { view: string }) {
  const estimate = useEstimate()
  const child = {
    estimate: () => createElement(EstimateView, { estimate }),
    projects: () => createElement(ProjectsView, { active: true, onOpen: () => {} }),
    calendar: () => createElement(CalendarView, { active: true, onOpen: () => {} }),
    catalog: () => createElement(CatalogView, { active: true }),
    settings: () => createElement(SettingsView, { active: true, onRestored: () => {} }),
    tabbar: () => createElement(TabBar, { active: 'estimate' as const, onSelect: () => {} }),
  }[view]!
  return createElement(UiProvider, null, child())
}

function smoke(view: string, expected: string[]): void {
  try {
    const html = renderToString(createElement(Harness, { view }))
    const missing = expected.filter((text) => !html.includes(text))
    if (missing.length) {
      failures += 1
      console.log(`  ✗ ${view}: в разметке нет ${JSON.stringify(missing)}`)
    } else {
      console.log(`  ✓ ${view} (${html.length} символов)`)
    }
  } catch (error) {
    failures += 1
    console.log(`  ✗ ${view}: ${error instanceof Error ? error.stack : String(error)}`)
  }
}

console.log('рендер экранов')
smoke('estimate', ['Название проекта', '+ день', '+ позиция', 'Итого:'])
// список наполняется в эффекте, при серверном рендере видно пустое состояние
smoke('projects', ['Проекты', 'Пока нет сохранённых проектов'])
smoke('calendar', ['Календарь', 'Пн', 'Вс', 'сегодня'])
smoke('catalog', ['Каталог и цены', 'ОБОРУДОВАНИЕ', 'Дым-машина', '+ Позиция'])
smoke('settings', ['Настройки', 'SFX Studio', 'Резервная копия', 'Логотип'])
smoke('tabbar', ['Смета', 'Проекты', 'Календарь', 'Каталог', 'Настройки'])

console.log(failures ? `\nПРОВАЛЕНО: ${failures}` : '\nвсе экраны рендерятся')
process.exit(failures ? 1 : 0)
