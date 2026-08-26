// Выгружает ту же смету кодом iOS-версии, чтобы сверить с эталоном из Mac-версии.
// Запуск: node verify/generate.ts

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { exportEstimate } from '../src/lib/excelIO.ts'
import { exportPdf } from '../src/lib/pdfIO.ts'
import { projectTotals } from '../src/lib/db.ts'
import type { Day } from '../src/lib/db.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')
const OUT = join(HERE, 'out')
mkdirSync(OUT, { recursive: true })

// В Node нет ни сети, ни BASE_URL: подменяем fetch чтением из public/.
const realFetch = globalThis.fetch
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input)
  if (url.startsWith('/')) {
    const bytes = readFileSync(join(ROOT, 'public', url.slice(1)))
    return new Response(new Uint8Array(bytes), { status: 200 })
  }
  return realFetch(input as RequestInfo, init)
}) as typeof fetch

interface Fixture {
  project: { name: string; client: string; status: string; tax: number; days: Day[] }
  company: Record<string, string>
}

const fixture: Fixture = JSON.parse(readFileSync(join(HERE, 'fixture.json'), 'utf8'))
const { project, company } = fixture

const totals = projectTotals(project.days, project.tax)
console.log('итоги iOS-версии:', JSON.stringify(totals))
writeFileSync(join(OUT, 'ios-totals.json'), JSON.stringify(totals), 'utf8')

const xlsx = await exportEstimate(project, company)
writeFileSync(join(OUT, 'ios.xlsx'), Buffer.from(await xlsx.arrayBuffer()))
console.log('ios.xlsx готов')

const pdf = await exportPdf(project, company, totals)
writeFileSync(join(OUT, 'ios.pdf'), Buffer.from(await pdf.arrayBuffer()))
console.log('ios.pdf готов')

void pathToFileURL
