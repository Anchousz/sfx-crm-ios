// Экран «Проекты» — порт ProjectsView из views.py.

import { useEffect, useState } from 'react'
import * as db from '../lib/db.ts'
import { useUi } from '../components/ui.tsx'
import { STATUS_COLORS, MUTED, fmtMoney } from '../theme.ts'

export function ProjectsView({ active, onOpen }: { active: boolean; onOpen: (id: number) => void }) {
  const ui = useUi()
  const [revision, setRevision] = useState(0)
  const [projects, setProjects] = useState<db.ProjectRow[]>([])

  useEffect(() => {
    if (active) setProjects(db.listProjects())
  }, [active, revision])

  const remove = async (id: number, name: string) => {
    if (!await ui.confirm('Удаление', `Удалить проект «${name}»?`)) return
    db.deleteProject(id)
    setRevision((n) => n + 1)
  }

  return (
    <>
      <div className="view__head">
        <h1 className="view__title">Проекты</h1>
      </div>
      <div className="view__scroll">
        {!projects.length && <p className="empty">Пока нет сохранённых проектов</p>}
        <div className="stack">
          {projects.map((project) => (
            <div className="card" key={project.id}>
              <div className="row row--between" style={{ alignItems: 'flex-start' }}>
                <div className="grow">
                  <div className="bold">
                    {project.name}
                    {project.client && <span className="muted"> · {project.client}</span>}
                  </div>
                  <div className="tiny muted" style={{ marginTop: 2 }}>
                    {project.days.length} дн. · изменён {project.updated}
                  </div>
                  <div
                    className="tiny"
                    style={{ marginTop: 4, color: STATUS_COLORS[project.status] ?? MUTED }}
                  >
                    ● {project.status}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="green bold">{fmtMoney(project.totals.final)}</div>
                  {(project.totals.overtime > 0 || project.totals.tax_amount > 0) && (
                    <div className="tiny muted">
                      позиции {fmtMoney(project.totals.positions)}
                    </div>
                  )}
                </div>
              </div>
              <div className="btn-row" style={{ marginTop: 10 }}>
                <button className="btn btn--primary btn--small grow" onClick={() => onOpen(project.id)}>
                  Открыть
                </button>
                <button
                  className="btn btn--small btn--danger"
                  onClick={() => void remove(project.id, project.name)}
                >
                  Удалить
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
