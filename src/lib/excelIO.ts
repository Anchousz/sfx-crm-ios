// Импорт прайса и выгрузка сметы в .xlsx — порт excel_io.py.
// openpyxl заменён на ExcelJS: он умеет то же самое (стили, формулы, картинки).
// Библиотека тяжёлая, поэтому подгружается только в момент экспорта/импорта.

import type { Day, Settings } from './db.ts'
import { projectTotals } from './db.ts'
import { parseDate, guessUnit } from './dates.ts'
import { getLogo, logoExtension } from './logo.ts'

type ExcelJSModule = typeof import('exceljs')

async function loadExcelJS(): Promise<ExcelJSModule> {
  const mod = await import('exceljs')
  const candidate = mod as ExcelJSModule & { default?: ExcelJSModule }
  return candidate.default ?? candidate
}

const FONT = 'Arial'
const MONEY = '#,##0'
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export interface EstimateProject {
  name: string
  client: string
  days: Day[]
  status: string
  tax: number
}

export interface ImportedItem {
  name: string
  price: number
  unit: string
}

export interface ImportedCategory {
  name: string
  items: ImportedItem[]
}

// --- импорт прайса ---

/** Текст из ячейки ExcelJS: строка, число, формула или rich text. */
function cellText(value: unknown): string {
  if (value == null) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (value instanceof Date) return value.toISOString()
  const obj = value as { result?: unknown; text?: unknown; richText?: Array<{ text?: string }> }
  if (Array.isArray(obj.richText)) return obj.richText.map((part) => part.text ?? '').join('')
  if (obj.text != null) return String(obj.text)
  if (obj.result != null) return String(obj.result)
  return ''
}

function cellNumber(value: unknown): number {
  if (typeof value === 'number') return value
  const obj = value as { result?: unknown } | null
  if (obj && typeof obj === 'object' && typeof obj.result === 'number') return obj.result
  const parsed = parseFloat(String(cellText(value)).replace(',', '.'))
  return Number.isFinite(parsed) ? parsed : 0
}

/**
 * Формат прайса тот же, что в Mac-версии: первая строка — заголовок,
 * дальше «название категории» → её позиции, пустая строка — разделитель.
 */
export async function importPrices(file: File): Promise<ImportedCategory[]> {
  const ExcelJS = await loadExcelJS()
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(await file.arrayBuffer())
  const sheet = workbook.worksheets[0]
  if (!sheet) return []

  const result: ImportedCategory[] = []
  let current: ImportedCategory | null = null
  let prevBlank = true
  let first = true

  for (let rowNumber = 1; rowNumber <= sheet.rowCount; rowNumber++) {
    const row = sheet.getRow(rowNumber)
    const name = cellText(row.getCell(1).value).trim()
    const priceCell = row.getCell(2).value
    if (first) {
      first = false
      continue
    }
    if (!name) {
      prevBlank = true
      continue
    }
    if (prevBlank) {
      current = { name, items: [] }
      result.push(current)
    } else if (current) {
      current.items.push({ name, price: cellNumber(priceCell), unit: guessUnit(name) })
    }
    prevBlank = false
  }
  return result.filter((category) => category.items.length > 0)
}

// --- выгрузка сметы ---

export async function exportEstimate(
  project: EstimateProject,
  company: Settings,
): Promise<Blob> {
  const ExcelJS = await loadExcelJS()
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Смета')

  const base = { name: FONT, size: 10 }
  const bold = { name: FONT, size: 10, bold: true }
  const big = { name: FONT, size: 11, bold: true }
  const muted = { name: FONT, size: 9, color: { argb: 'FF808080' }, italic: true }
  const thin = { style: 'thin' as const, color: { argb: 'FFBFBFBF' } }
  const right = { horizontal: 'right' as const }

  const widths: Record<string, number> = { A: 16, B: 46, C: 11, D: 9, E: 7, F: 14 }
  for (const [col, width] of Object.entries(widths)) sheet.getColumn(col).width = width
  // Ширину, равную своей внутренней «девятке», ExcelJS в файл не пишет —
  // колонка «Кол-во» без этого получила бы экселевские 8.43 вместо 9.
  sheet.properties.defaultColWidth = 9

  const days = project.days
  const tax = project.tax || 0
  const totals = projectTotals(days, tax)

  let r = 1
  if (company.company_name) {
    const nameCell = sheet.getCell(r, 1)
    nameCell.value = company.company_name
    nameCell.font = { name: FONT, size: 13, bold: true }
    r += 1
    const contacts = [company.company_phone, company.company_email].filter(Boolean).join(' · ')
    if (contacts) {
      const cell = sheet.getCell(r, 1)
      cell.value = contacts
      cell.font = muted
      r += 1
    }
    if (company.company_extra) {
      const cell = sheet.getCell(r, 1)
      cell.value = company.company_extra
      cell.font = muted
      r += 1
    }
    const logo = await getLogo()
    if (logo) {
      try {
        const imageId = workbook.addImage({
          base64: logo.dataUrl,
          extension: logoExtension(logo),
        })
        const scale = 52 / logo.height
        sheet.addImage(imageId, {
          tl: { col: 5, row: 0 },
          ext: { width: Math.round(logo.width * scale), height: 52 },
        })
      } catch {
        // логотип не критичен — смета выгружается и без него
      }
    }
    r += 1
  }

  const titleCell = sheet.getCell(r, 1)
  titleCell.value = project.name + (project.client ? ` — ${project.client}` : '')
  titleCell.font = { name: FONT, size: 12, bold: true }
  const subCell = sheet.getCell(r + 1, 1)
  subCell.value = `Смета от ${today()} · статус: ${project.status || 'предварительная'}`
  subCell.font = muted
  r += 3

  const headers = ['Дата', 'Наименование', 'Цена', 'Кол-во', 'Ед.', 'Стоимость']
  headers.forEach((header, index) => {
    const cell = sheet.getCell(r, index + 1)
    cell.value = header
    cell.font = bold
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } }
    cell.border = { bottom: thin }
  })
  r += 2

  const subtotalCells: string[] = []
  const overtimeCells: string[] = []

  for (const day of days) {
    if (!day.lines.length) continue
    const firstRow = r
    const parsed = parseDate(day.label)
    const dateCell = sheet.getCell(firstRow, 1)
    dateCell.value = parsed ? toExcelDate(parsed) : day.label
    dateCell.font = bold
    // Свой код формата не задаём: см. пояснение к toExcelDate
    if (day.note) {
      const noteCell = sheet.getCell(firstRow, 2)
      noteCell.value = day.note
      noteCell.font = muted
      r += 1
    }
    for (const line of day.lines) {
      const isOvertime = Boolean(line.ot)
      const nameCell = sheet.getCell(r, 2)
      nameCell.value = line.name + (isOvertime ? ' — переработка' : '')
      nameCell.font = base

      const priceCell = sheet.getCell(r, 3)
      priceCell.value = line.price
      priceCell.font = base
      priceCell.numFmt = MONEY

      const qtyCell = sheet.getCell(r, 4)
      qtyCell.value = line.qty
      qtyCell.font = base
      qtyCell.numFmt = '0.##'

      const unitCell = sheet.getCell(r, 5)
      unitCell.value = isOvertime ? 'ч' : (line.unit ?? 'шт')
      unitCell.font = base

      const costCell = sheet.getCell(r, 6)
      costCell.value = { formula: `C${r}*D${r}`, result: line.price * line.qty }
      costCell.font = base
      costCell.numFmt = MONEY

      if (isOvertime) overtimeCells.push(`F${r}`)
      r += 1
    }
    const subRowFirst = firstRow + (day.note ? 1 : 0)
    const dayTotal = day.lines.reduce((sum, line) => sum + line.price * line.qty, 0)
    const subCellTotal = sheet.getCell(r, 6)
    subCellTotal.value = { formula: `SUM(F${subRowFirst}:F${r - 1})`, result: dayTotal }
    subCellTotal.font = bold
    subCellTotal.numFmt = MONEY
    subCellTotal.border = { top: thin }
    subCellTotal.alignment = right
    subtotalCells.push(`F${r}`)
    r += 2
  }

  if (!subtotalCells.length) {
    return new Blob([await workbook.xlsx.writeBuffer()], { type: XLSX_MIME })
  }

  const money = (row: number, formula: string, result: number, font: object) => {
    const cell = sheet.getCell(row, 6)
    cell.value = { formula, result }
    cell.font = font
    cell.numFmt = MONEY
    cell.alignment = right
    return cell
  }
  const label = (row: number, text: string, font: object) => {
    const cell = sheet.getCell(row, 2)
    cell.value = text
    cell.font = font
  }

  const subs = subtotalCells.join('+')
  const ot = overtimeCells.length ? overtimeCells.join('+') : '0'
  r += 1

  label(r, 'Позиции, без учёта налога и переработок', bold)
  money(r, `(${subs})-F${r + 1}`, totals.positions, bold)
  label(r + 1, 'Переработки', bold)
  money(r + 1, ot, totals.overtime, bold)
  label(r + 2, 'Итого до налога', bold)
  money(r + 2, `F${r}+F${r + 1}`, totals.before_tax, bold)
  label(r + 3, 'Налог', bold)
  const taxCell = sheet.getCell(r + 3, 4)
  taxCell.value = tax / 100
  taxCell.font = { name: FONT, size: 10, bold: true, color: { argb: 'FF0000FF' } }
  taxCell.numFmt = '0.#%'
  money(r + 3, `F${r + 2}*D${r + 3}`, totals.tax_amount, bold)
  label(r + 4, 'ИТОГО', big)
  const totalCell = money(r + 4, `F${r + 2}+F${r + 3}`, totals.final, big)
  totalCell.border = { top: { style: 'double', color: { argb: 'FF404040' } } }

  return new Blob([await workbook.xlsx.writeBuffer()], { type: XLSX_MIME })
}

function today(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`
}

/**
 * ExcelJS считает серийный номер даты по UTC. Дата смены разобрана в местном
 * времени, поэтому восточнее Гринвича ячейка уезжала на день назад — переносим
 * компоненты как есть в UTC.
 */
function toExcelDate(d: Date): Date {
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
}
