// Экран «Календарь» — порт CalendarView из views.py.
// На десктопе в клетке помещались названия проектов; на экране телефона
// клетка шириной ~46 px, поэтому проекты показаны точками по цвету статуса,
// а список за день открывается нажатием на клетку.

import { useEffect, useMemo, useState } from 'react'
import * as db from '../lib/db.ts'
import { Sheet } from '../components/Sheet.tsx'
import { MONTHS, STATUS_COLORS, MUTED, WEEKDAYS, fmtMoney } from '../theme.ts'
import { isoDate, parseDate } from '../lib/dates.ts'

const MAX_DOTS = 4

export function CalendarView({ active, onOpen }: { active: boolean; onOpen: (id: number) => void }) {
  const today = new Date()
  const [year, setYear] = useState(today.getFullYear())
  const [month, setMonth] = useState(today.getMonth() + 1)
  const [projects, setProjects] = useState<db.ProjectRow[]>([])
  const [picked, setPicked] = useState<string | null>(null)

  useEffect(() => {
    if (active) setProjects(db.listProjects())
  }, [active])

  const byDate = useMemo(() => {
    const map = new Map<string, db.ProjectRow[]>()
    for (const project of projects) {
      for (const day of project.days) {
        const parsed = parseDate(day.label)
        if (!parsed) continue
        const key = isoDate(parsed)
        const bucket = map.get(key) ?? []
        // один проект в дне показываем один раз, даже если смен несколько
        if (!bucket.some((item) => item.id === project.id)) bucket.push(project)
        map.set(key, bucket)
      }
    }
    return map
  }, [projects])

  const shift = (delta: number) => {
    const m = month + delta
    setYear(year + Math.floor((m - 1) / 12))
    setMonth(((m - 1) % 12 + 12) % 12 + 1)
  }

  const weeks = useMemo(() => monthGrid(year, month), [year, month])
  const todayKey = isoDate(today)
  const pickedProjects = picked ? byDate.get(picked) ?? [] : []

  return (
    <>
      <div className="view__head">
        <div className="row row--between">
          <h1 className="view__title">Календарь</h1>
          <div className="row" style={{ gap: 4 }}>
            <button
              className="btn btn--small"
              onClick={() => { setYear(today.getFullYear()); setMonth(today.getMonth() + 1) }}
            >
              сегодня
            </button>
            <button className="icon-btn" onClick={() => shift(-1)} aria-label="Предыдущий месяц">‹</button>
            <button className="icon-btn" onClick={() => shift(1)} aria-label="Следующий месяц">›</button>
          </div>
        </div>
        <div className="bold" style={{ marginTop: 6 }}>{MONTHS[month - 1]} {year}</div>
      </div>

      <div className="view__scroll">
        <div className="calendar">
          {WEEKDAYS.map((weekday) => (
            <div className="calendar__weekday" key={weekday}>{weekday}</div>
          ))}
          {weeks.flat().map((dayNumber, index) => {
            if (!dayNumber) {
              return <div className="calendar__cell calendar__cell--empty" key={index} />
            }
            const key = isoDate(new Date(year, month - 1, dayNumber))
            const dayProjects = byDate.get(key) ?? []
            const isToday = key === todayKey
            return (
              <button
                className="calendar__cell"
                key={index}
                onClick={() => dayProjects.length && setPicked(key)}
              >
                <span className={`calendar__daynum${isToday ? ' calendar__daynum--today' : ''}`}>
                  {dayNumber}
                </span>
                <span className="calendar__dots">
                  {dayProjects.slice(0, MAX_DOTS).map((project) => (
                    <span
                      className="calendar__dot"
                      key={project.id}
                      style={{ background: STATUS_COLORS[project.status] ?? MUTED }}
                    />
                  ))}
                </span>
                {dayProjects.length > MAX_DOTS && (
                  <span className="calendar__more">+{dayProjects.length - MAX_DOTS}</span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {picked && (
        <Sheet title={humanDate(picked)} onClose={() => setPicked(null)}>
          <div className="stack" style={{ marginTop: 8 }}>
            {pickedProjects.map((project) => (
              <button
                className="item"
                key={project.id}
                onClick={() => { setPicked(null); onOpen(project.id) }}
              >
                <span className="item__body">
                  <span className="item__title bold">{project.name}</span>
                  <span className="item__sub">
                    {project.client ? `${project.client} · ` : ''}
                    <span style={{ color: STATUS_COLORS[project.status] ?? MUTED }}>
                      {project.status}
                    </span>
                    {' · '}{fmtMoney(project.totals.final)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  )
}

/** Аналог calendar.Calendar().monthdayscalendar: недели с понедельника, 0 — пусто. */
function monthGrid(year: number, month: number): number[][] {
  const first = new Date(year, month - 1, 1)
  const daysInMonth = new Date(year, month, 0).getDate()
  const lead = (first.getDay() + 6) % 7 // воскресенье в JS — 0, у нас неделя с понедельника
  const cells: number[] = Array.from({ length: lead }, () => 0)
  for (let d = 1; d <= daysInMonth; d++) cells.push(d)
  while (cells.length % 7) cells.push(0)
  const weeks: number[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

function humanDate(key: string): string {
  const [year, month, day] = key.split('-').map(Number)
  return `${String(day).padStart(2, '0')} ${MONTHS[month - 1].toLowerCase()} ${year}`
}
