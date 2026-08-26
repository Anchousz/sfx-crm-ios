// Состояние редактора сметы — порт логики EstimateView из views.py.
// Документ живёт в ref и меняется «на месте», как атрибуты Tk-виджета,
// а перерисовку запускает счётчик: так автосохранение всегда видит свежие данные.

import { useCallback, useMemo, useReducer, useRef, useState } from 'react'
import * as db from './lib/db.ts'
import type { Day, Line, Preset, Project, Totals } from './lib/db.ts'
import { STATUSES, parseNum } from './theme.ts'
import { parseDate, formatDMY, isoDate } from './lib/dates.ts'

const AUTOSAVE_MS = 1500

export interface EstimateDoc {
  projectId: number | null
  name: string
  client: string
  status: string
  tax: string
  days: Day[]
  current: number
}

export interface EstimateProjectDict {
  name: string
  client: string
  days: Day[]
  status: string
  tax: number
}

/** Свободно на складе: позиция → [остаток, всего, конфликты [кол-во, проект]]. */
export type Availability = Map<string, [number, number, Array<[number, string]>]>

function emptyDoc(): EstimateDoc {
  return {
    projectId: null,
    name: '',
    client: '',
    status: STATUSES[0],
    tax: '0',
    days: [],
    current: -1,
  }
}

function clock(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export interface Estimate {
  doc: EstimateDoc
  saveLabel: string
  totals: Totals
  dayTotal: (day: Day) => number
  availability: Availability
  setMeta: (patch: Partial<Pick<EstimateDoc, 'name' | 'client' | 'status' | 'tax'>>) => void
  defaultNextDate: () => string
  addDay: (label: string) => void
  duplicateDay: () => void
  deleteDay: () => void
  selectDay: (index: number) => void
  setNote: (note: string) => void
  addLine: (name: string, price: number, unit?: string) => boolean
  addOvertime: (line: Line) => void
  addPreset: (preset: Preset) => boolean
  updateLine: (index: number, price: number, qty: number) => void
  removeLine: (index: number) => void
  newProject: () => void
  discard: () => void
  load: (project: Project) => void
  saveNow: () => void
  flushPending: () => void
  projectDict: () => EstimateProjectDict
  hasLines: () => boolean
}

export function useEstimate(): Estimate {
  const docRef = useRef<EstimateDoc>(emptyDoc())
  const [revision, bump] = useReducer((n: number) => n + 1, 0)
  const [saveLabel, setSaveLabel] = useState('автосохранение включено')
  const timer = useRef<number | null>(null)

  const autosave = useCallback(() => {
    timer.current = null
    const doc = docRef.current
    if (!doc.name.trim() && !doc.days.some((day) => day.lines.length)) return
    const name = doc.name.trim() || 'Черновик'
    const tax = parseNum(doc.tax) ?? 0
    doc.projectId = db.saveProject(
      name, doc.client.trim(), doc.days, doc.status, tax, doc.projectId,
    )
    setSaveLabel(`автосохранено ${clock()}`)
  }, [])

  const touch = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = window.setTimeout(autosave, AUTOSAVE_MS)
  }, [autosave])

  const changed = useCallback(() => {
    bump()
    touch()
  }, [touch])

  const api = useMemo<Omit<Estimate, 'doc' | 'saveLabel' | 'totals' | 'availability' | 'dayTotal'>>(() => ({
    setMeta(patch) {
      Object.assign(docRef.current, patch)
      changed()
    },

    defaultNextDate() {
      const { days } = docRef.current
      for (let i = days.length - 1; i >= 0; i--) {
        const parsed = parseDate(days[i].label)
        if (parsed) {
          const next = new Date(parsed)
          next.setDate(next.getDate() + 1)
          return formatDMY(next)
        }
      }
      return formatDMY(new Date())
    },

    addDay(label) {
      const doc = docRef.current
      doc.days.push({ label, note: '', lines: [] })
      doc.current = doc.days.length - 1
      changed()
    },

    duplicateDay() {
      const doc = docRef.current
      if (doc.current < 0) return
      const source = doc.days[doc.current]
      const parsed = parseDate(source.label)
      let label: string
      if (parsed) {
        const next = new Date(parsed)
        next.setDate(next.getDate() + 1)
        label = formatDMY(next)
      } else {
        label = `${source.label} (копия)`
      }
      doc.days.splice(doc.current + 1, 0, {
        label,
        note: source.note ?? '',
        lines: source.lines.map((line) => ({ ...line })),
      })
      doc.current += 1
      changed()
    },

    deleteDay() {
      const doc = docRef.current
      if (doc.current < 0) return
      doc.days.splice(doc.current, 1)
      doc.current = Math.min(doc.current, doc.days.length - 1)
      changed()
    },

    selectDay(index) {
      docRef.current.current = index
      bump()
    },

    setNote(note) {
      const doc = docRef.current
      if (doc.current < 0) return
      doc.days[doc.current].note = note
      changed()
    },

    addLine(name, price, unit = 'шт') {
      const doc = docRef.current
      if (doc.current < 0) return false
      const lines = doc.days[doc.current].lines
      const same = lines.find((line) => line.name === name && line.price === price && !line.ot)
      if (same) same.qty += 1
      else lines.push({ name, price, qty: 1, unit })
      changed()
      return true
    },

    addOvertime(line) {
      const doc = docRef.current
      if (doc.current < 0) return
      doc.days[doc.current].lines.push(line)
      changed()
    },

    addPreset(preset) {
      const doc = docRef.current
      if (doc.current < 0) return false
      const lines = doc.days[doc.current].lines
      for (const line of preset.lines) lines.push({ ...line })
      changed()
      return true
    },

    updateLine(index, price, qty) {
      const doc = docRef.current
      if (doc.current < 0) return
      const line = doc.days[doc.current].lines[index]
      if (!line) return
      line.price = price
      line.qty = qty
      changed()
    },

    removeLine(index) {
      const doc = docRef.current
      if (doc.current < 0) return
      doc.days[doc.current].lines.splice(index, 1)
      changed()
    },

    newProject() {
      // отложенное автосохранение перед сбросом дописываем, чтобы не потерять правки
      if (timer.current) {
        clearTimeout(timer.current)
        timer.current = null
        autosave()
      }
      docRef.current = emptyDoc()
      bump()
    },

    discard() {
      // базу подменили восстановлением из копии: дописывать текущую смету
      // некуда — её проект остался в прежней базе
      if (timer.current) {
        clearTimeout(timer.current)
        timer.current = null
      }
      docRef.current = emptyDoc()
      setSaveLabel('автосохранение включено')
      bump()
    },

    load(project) {
      // а вот здесь — наоборот: незавершённое автосохранение отменяем,
      // иначе оно перезапишет только что открытый проект (как в Mac-версии)
      if (timer.current) {
        clearTimeout(timer.current)
        timer.current = null
      }
      docRef.current = {
        projectId: project.id,
        name: project.name,
        client: project.client,
        status: project.status || STATUSES[0],
        tax: String(project.tax ?? 0),
        days: project.days,
        current: project.days.length ? 0 : -1,
      }
      setSaveLabel('автосохранение включено')
      bump()
    },

    saveNow() {
      if (timer.current) {
        clearTimeout(timer.current)
        timer.current = null
      }
      autosave()
      setSaveLabel(`сохранено ✓ ${clock()}`)
      bump()
    },

    flushPending() {
      if (!timer.current) return
      clearTimeout(timer.current)
      timer.current = null
      autosave()
    },

    projectDict() {
      const doc = docRef.current
      return {
        name: doc.name.trim() || 'Смета',
        client: doc.client.trim(),
        days: doc.days,
        status: doc.status,
        tax: parseNum(doc.tax) ?? 0,
      }
    },

    hasLines() {
      return docRef.current.days.some((day) => day.lines.length > 0)
    },
  }), [autosave, changed])

  const doc = docRef.current
  const totals = useMemo(
    () => db.projectTotals(doc.days, parseNum(doc.tax) ?? 0),
    // revision меняется на каждую правку документа — это и есть сигнал пересчёта
    [doc, revision],
  )
  const availability = useMemo<Availability>(
    () => computeAvailability(doc),
    [doc, revision],
  )

  return {
    doc,
    saveLabel,
    totals,
    availability,
    dayTotal: (day) => day.lines.reduce((sum, line) => sum + line.price * line.qty, 0),
    ...api,
  }
}

/** Порт _availability: сколько единиц позиции свободно в этот день. */
function computeAvailability(doc: EstimateDoc): Availability {
  const result: Availability = new Map()
  if (doc.current < 0) return result
  const day = doc.days[doc.current]
  const parsed = parseDate(day.label)
  const stock = db.stockMap()
  if (!parsed || !stock.size) return result

  const usage = db.usageByDate(doc.projectId).get(isoDate(parsed)) ?? []
  for (const [name, [total]] of stock) {
    const here = day.lines
      .filter((line) => line.name.trim() === name && !line.ot)
      .reduce((sum, line) => sum + line.qty, 0)
    if (here === 0) continue
    const conflicts = usage
      .filter(([usedName]) => usedName === name)
      .map(([, qty, project]) => [qty, project] as [number, string])
    const usedElsewhere = conflicts.reduce((sum, [qty]) => sum + qty, 0)
    result.set(name, [total - usedElsewhere - here, total, conflicts])
  }
  return result
}
