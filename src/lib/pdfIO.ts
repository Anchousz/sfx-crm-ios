// Выгрузка сметы в PDF — порт pdf_io.py.
// reportlab заменён на jsPDF + autoTable; размеры, отступы и стили перенесены
// один в один, поэтому лист выглядит так же, как на Маке.
//
// Системного Arial в браузере нет, поэтому в документ встраивается Arimo —
// метрически совместимый с Arial, с кириллицей и знаком рубля (в Liberation
// Sans символа ₽ нет вовсе, и все суммы теряли бы валюту).

import type { Day, Settings, Totals } from './db.ts'
import { parseDate, formatDMY } from './dates.ts'
import { fmtAmount, fmtMoney, fmtQty } from '../theme.ts'
import { getLogo } from './logo.ts'
import { asset } from './base.ts'

const PT = 25.4 / 72 // пункт в миллиметрах
const PAGE_W = 210
const PAGE_H = 297
const LEFT = 15
const RIGHT = 15
const TOP = 14
const BOTTOM = 14
const CONTENT_W = PAGE_W - LEFT - RIGHT

const FONT = 'Arimo'
const GRAY: [number, number, number] = [112, 112, 112]
const BLACK: [number, number, number] = [0, 0, 0]
const LINE: [number, number, number] = [191, 191, 191]

export interface EstimateProject {
  name: string
  client: string
  days: Day[]
  status: string
  tax: number
}

let fontCache: Promise<[string, string]> | null = null

function loadFonts(): Promise<[string, string]> {
  fontCache ??= Promise.all([
    fetchBase64('Arimo-Regular.ttf'),
    fetchBase64('Arimo-Bold.ttf'),
  ]) as Promise<[string, string]>
  return fontCache
}

async function fetchBase64(name: string): Promise<string> {
  const response = await fetch(asset(`fonts/${name}`))
  if (!response.ok) throw new Error(`Не удалось загрузить шрифт ${name}`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  let binary = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(binary)
}

export async function exportPdf(
  project: EstimateProject,
  company: Settings,
  totals: Totals | null,
): Promise<Blob> {
  const [{ jsPDF }, autoTableModule, [regular, bold]] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    loadFonts(),
  ])
  const autoTable = autoTableModule.default

  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  doc.addFileToVFS('Arimo-Regular.ttf', regular)
  doc.addFont('Arimo-Regular.ttf', FONT, 'normal')
  doc.addFileToVFS('Arimo-Bold.ttf', bold)
  doc.addFont('Arimo-Bold.ttf', FONT, 'bold')
  doc.setProperties({ title: project.name })

  let y = TOP

  /** Строка текста с «потоком» сверху вниз, как flowable в reportlab. */
  const write = (
    text: string,
    opts: { size?: number; leading?: number; bold?: boolean; color?: [number, number, number]; width?: number } = {},
  ) => {
    const size = opts.size ?? 9
    const leading = (opts.leading ?? 12) * PT
    doc.setFont(FONT, opts.bold ? 'bold' : 'normal')
    doc.setFontSize(size)
    doc.setTextColor(...(opts.color ?? BLACK))
    const lines = doc.splitTextToSize(text, opts.width ?? CONTENT_W) as string[]
    for (const line of lines) {
      doc.text(line, LEFT, y, { baseline: 'top' })
      y += leading
    }
  }

  // --- шапка с реквизитами и логотипом ---
  if (company.company_name) {
    const headTop = y
    const logo = await getLogo()
    const textWidth = logo ? CONTENT_W - 40 : CONTENT_W

    write(company.company_name, { size: 12, leading: 18, bold: true, width: textWidth })
    const contacts = [company.company_phone, company.company_email].filter(Boolean).join(' · ')
    if (contacts) write(contacts, { color: GRAY, width: textWidth })
    if (company.company_extra) write(company.company_extra, { color: GRAY, width: textWidth })

    if (logo) {
      try {
        const height = 14
        const width = (logo.width / logo.height) * height
        doc.addImage(logo.dataUrl, PAGE_W - RIGHT - width, headTop, width, height)
        y = Math.max(y, headTop + height)
      } catch {
        // без логотипа смета всё равно должна выгрузиться
      }
    }
    y += 6
  }

  // --- заголовок ---
  const title = project.name + (project.client ? ` — ${project.client}` : '')
  write(title, { size: 14, leading: 18, bold: true })
  write(
    `Смета от ${formatDMY(new Date())} · статус: ${project.status || 'предварительная'}`,
    { color: GRAY },
  )
  y += 4

  // --- таблицы по дням ---
  const tableStyles = {
    font: FONT,
    fontStyle: 'normal' as const,
    fontSize: 9,
    textColor: BLACK,
    lineColor: LINE,
    lineWidth: 0,
    cellPadding: { top: 2 * PT, bottom: 2 * PT, left: 6 * PT, right: 6 * PT },
    overflow: 'linebreak' as const,
    valign: 'top' as const,
  }

  for (const day of project.days) {
    if (!day.lines.length) continue

    if (y > PAGE_H - BOTTOM - 30) {
      doc.addPage()
      y = TOP
    }

    const parsed = parseDate(day.label)
    y += 10 * PT // spaceBefore у стиля h2
    write(parsed ? formatDMY(parsed) : day.label, { size: 11, leading: 14, bold: true })
    if (day.note) write(day.note, { color: GRAY })

    let dayTotal = 0
    const body = day.lines.map((line) => {
      const isOvertime = Boolean(line.ot)
      const cost = line.price * line.qty
      dayTotal += cost
      return [
        line.name + (isOvertime ? ' — переработка' : ''),
        fmtAmount(line.price),
        fmtQty(line.qty),
        isOvertime ? 'ч' : (line.unit ?? 'шт'),
        fmtAmount(cost),
      ]
    })

    autoTable(doc, {
      startY: y,
      margin: { left: LEFT, right: RIGHT, top: TOP, bottom: BOTTOM },
      theme: 'plain',
      styles: tableStyles,
      headStyles: {
        fontStyle: 'bold',
        fillColor: [242, 242, 242],
        lineWidth: { top: 0, left: 0, right: 0, bottom: 0.5 * PT },
      },
      footStyles: {
        fontStyle: 'bold',
        fillColor: false,
        lineWidth: { top: 0.5 * PT, left: 0, right: 0, bottom: 0 },
      },
      columnStyles: {
        0: { cellWidth: CONTENT_W - 74 },
        1: { cellWidth: 22, halign: 'right' },
        2: { cellWidth: 16, halign: 'right' },
        3: { cellWidth: 12, halign: 'right' },
        4: { cellWidth: 24, halign: 'right' },
      },
      head: [['Наименование', 'Цена', 'Кол-во', 'Ед.', 'Стоимость']],
      body,
      foot: [['', '', '', '', fmtMoney(dayTotal)]],
      showHead: 'everyPage',
      showFoot: 'lastPage',
    })
    y = finalY(doc, y)
  }

  // --- итоги ---
  if (totals) {
    y += 6
    if (y > PAGE_H - BOTTOM - 40) {
      doc.addPage()
      y = TOP
    }
    const rows: Array<[string, string]> = [
      ['Позиции, без учёта налога и переработок', fmtMoney(totals.positions)],
      ['Переработки', fmtMoney(totals.overtime)],
      ['Итого до налога', fmtMoney(totals.before_tax)],
      [`Налог ${fmtQty(project.tax || 0)}%`, fmtMoney(totals.tax_amount)],
    ]
    autoTable(doc, {
      startY: y,
      margin: { left: LEFT, right: RIGHT, top: TOP, bottom: BOTTOM },
      theme: 'plain',
      styles: tableStyles,
      footStyles: {
        fontStyle: 'bold',
        fontSize: 11,
        fillColor: false,
        lineWidth: { top: 1 * PT, left: 0, right: 0, bottom: 0 },
        lineColor: [64, 64, 64],
      },
      columnStyles: {
        0: { cellWidth: CONTENT_W - 40 },
        1: { cellWidth: 40, halign: 'right' },
      },
      body: rows,
      foot: [['ИТОГО', fmtMoney(totals.final)]],
      showFoot: 'lastPage',
    })
  }

  return doc.output('blob')
}

/** autoTable кладёт нижнюю границу таблицы в doc.lastAutoTable. */
function finalY(doc: unknown, fallback: number): number {
  const holder = doc as { lastAutoTable?: { finalY?: number } }
  return holder.lastAutoTable?.finalY ?? fallback
}
