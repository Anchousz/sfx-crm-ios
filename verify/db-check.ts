// Проверка слоя данных и импорта прайса кодом iOS-версии.
// Запуск: node verify/db-check.ts

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openDatabase } from '../src/lib/sqlite.ts'
import * as db from '../src/lib/db.ts'
import { importPrices } from '../src/lib/excelIO.ts'
import { fmtAmount, fmtMoney, fmtQty, parseNum } from '../src/theme.ts'
import { parseDate, formatDMY, guessUnit } from '../src/lib/dates.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')
const OUT = join(HERE, 'out')

let failures = 0
function check(label: string, actual: unknown, expected: unknown): void {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a === e) return
  failures += 1
  console.log(`  ✗ ${label}: получили ${a}, ждали ${e}`)
}

// --- форматирование ---
console.log('форматирование')
check('fmtMoney целое', fmtMoney(1234567), '1 234 567 ₽'.replace(/ /g, ' '))
check('fmtMoney ноль', fmtMoney(0), '0 ₽')
check('fmtMoney отрицательное', fmtMoney(-4500), '-4 500 ₽')
check('fmtAmount половина к чётному', [fmtAmount(2.5), fmtAmount(3.5)], ['2', '4'])
check('fmtQty дробное', fmtQty(3.5), '3.5')
check('fmtQty целое', fmtQty(240), '240')
check('fmtQty большое', fmtQty(1000000), '1000000')
check('parseNum запятая и пробелы', parseNum('1 200,5'), 1200.5)
check('parseNum мусор', parseNum('абв'), null)
check('parseNum пусто', parseNum(''), null)

// --- даты ---
console.log('даты')
check('parseDate ДД.ММ.ГГГГ', formatDMY(parseDate('01.03.2026')!), '01.03.2026')
check('parseDate ДД.ММ.ГГ', formatDMY(parseDate('01.03.26')!), '01.03.2026')
check('parseDate ISO', formatDMY(parseDate('2026-03-01')!), '01.03.2026')
check('parseDate текст', parseDate('освоение'), null)
check('parseDate 31 февраля', parseDate('31.02.2026'), null)
check('guessUnit жидкость', guessUnit('Жидкость для дыма'), 'л')
check('guessUnit километраж', guessUnit('Километраж'), 'км')
check('guessUnit по умолчанию', guessUnit('Дым-машина'), 'шт')

// --- база ---
console.log('база данных')
await openDatabase(join(ROOT, 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'))
db.initDb()

const equipment = db.findOrCreateCategory('Оборудование')
check('повтор категории не создаёт вторую', db.findOrCreateCategory('оборудование'), equipment)
check('категорий', db.listCategories().length, 1)

const fog = db.addItem(equipment, 'Дым-машина', 4500, 'шт', 3)
db.addItem(equipment, 'Хейзер', 3800, 'шт', null)
check('дубль по имени виден', db.itemExists(equipment, 'дым-машина'), true)
check('дубль с исключением себя', db.itemExists(equipment, 'Дым-машина', fog), false)
check('склад только у отслеживаемых', [...db.stockMap().keys()], ['Дым-машина'])

const personnel = db.findOrCreateCategory('Персонал')
db.addItem(personnel, 'Постановщик SFX', 12000, 'смена', null)

const days: db.Day[] = [
  {
    label: '01.03.2026',
    note: 'смена 1',
    lines: [
      { name: 'Дым-машина', price: 4500, qty: 2, unit: 'шт' },
      { name: 'Постановщик SFX', price: 1000, qty: 4, ot: true },
    ],
  },
  { label: 'освоение', lines: [{ name: 'Хейзер', price: 3800, qty: 1, unit: 'шт' }] },
]
const projectId = db.saveProject('Проект А', 'ВТБ', days, 'финальная', 7)
check('проект сохранён', db.listProjects().length, 1)

const totals = db.projectTotals(days, 7)
check('итоги', totals, {
  positions: 12800, overtime: 4000, before_tax: 16800,
  tax_amount: 1176, final: 17976,
})

const loaded = db.loadProject(projectId)!
check('дни пережили сохранение', loaded.days.length, 2)
check('признак переработки сохранён', loaded.days[0].lines[1].ot, true)

// склад: второй проект в тот же день занимает те же машины
db.saveProject('Проект Б', '', [
  { label: '01.03.2026', lines: [{ name: 'Дым-машина', price: 4500, qty: 2, unit: 'шт' }] },
], 'предварительная', 0)
const usage = db.usageByDate(projectId).get('2026-03-01') ?? []
check('занятость чужим проектом', usage, [['Дым-машина', 2, 'Проект Б']])
check('своя занятость исключена', db.usageByDate().get('2026-03-01')?.length, 2)

const presetId = db.savePreset('Дождь стандарт', [
  { name: 'Дым-машина', price: 4500, qty: 2, unit: 'шт' },
])
const presets = db.listPresets()
check('комплект сохранён', [presets.length, presets[0].total], [1, 9000])
db.deletePreset(presetId)
check('комплект удалён', db.listPresets().length, 0)

db.setSetting('company_name', 'SFX Studio')
check('настройка читается', db.getSettings().company_name, 'SFX Studio')
check('настройки по умолчанию на месте', db.getSettings().company_phone, '')

db.deleteCategory(equipment)
check('каскадное удаление позиций', db.listCatalog().length, 1)

// --- импорт прайса ---
// Прайс собираем здесь же, чтобы проверка не зависела от питоновских скриптов.
// Ожидаемый разбор — то, что выдаёт import_prices из Mac-версии на этом файле
// (сверено отдельно скриптами make-price.py + compare.py).
console.log('импорт прайса')
mkdirSync(OUT, { recursive: true })
const priceRows: Array<[string | null, number | null]> = [
  ['Наименование', null],
  [null, null],
  ['Оборудование', null],
  ['Дым-машина Antari Z-3000', 4500],
  ['Хейзер', 3800.5],
  ['Жидкость для дыма', 1200],
  [null, null],
  ['Персонал', null],
  ['Постановщик SFX', 12000],
  ['Ассистент пиротехника', 7000],
  [null, null],
  ['Логистика', null],
  ['Километраж', 35],
  ['Погрузка оборудования', 800],
  ['Разгрузка оборудования', 800],
  [null, null],
  ['Категория без позиций', null],
  [null, null],
  ['Прочее', null],
  ['Расходник без цены', null],
  ['Площадь укрытия, кв.м', 250],
]

const ExcelJS = (await import('exceljs')).default ?? (await import('exceljs'))
const priceBook = new ExcelJS.Workbook()
const priceSheet = priceBook.addWorksheet('Прайс')
for (const [name, price] of priceRows) priceSheet.addRow([name, price])
const priceBytes = await priceBook.xlsx.writeBuffer()
writeFileSync(join(OUT, 'price-generated.xlsx'), Buffer.from(priceBytes))

const priceFile = new File([new Uint8Array(priceBytes)], 'price.xlsx')
const imported = await importPrices(priceFile)
writeFileSync(join(OUT, 'ios-import.json'), JSON.stringify(imported, null, 1), 'utf8')

check('категорий разобрано', imported.length, 4)
check('пустая категория пропущена', imported.map((c) => c.name), [
  'Оборудование', 'Персонал', 'Логистика', 'Прочее',
])
check('позиции «Оборудования»', imported[0].items, [
  { name: 'Дым-машина Antari Z-3000', price: 4500, unit: 'шт' },
  { name: 'Хейзер', price: 3800.5, unit: 'шт' },
  { name: 'Жидкость для дыма', price: 1200, unit: 'л' },
])
check('единицы «Логистики» угаданы', imported[2].items.map((i) => i.unit), ['км', 'ч', 'ч'])
check('позиция без цены', imported[3].items[0], {
  name: 'Расходник без цены', price: 0, unit: 'шт',
})
check('кв.м из названия', imported[3].items[1].unit, 'кв.м')

console.log(failures ? `\nПРОВАЛЕНО ПРОВЕРОК: ${failures}` : '\nвсе проверки пройдены')
process.exit(failures ? 1 : 0)
