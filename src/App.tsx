// Каркас приложения — порт класса App из app.py.
// Все пять экранов держим смонтированными и просто прячем: у сметы есть
// несохранённое состояние, и переключение вкладки не должно его ронять,
// ровно как pack_forget в Tk-версии.

import { useEffect, useRef, useState } from 'react'
import { TabBar } from './components/TabBar.tsx'
import type { TabKey } from './components/TabBar.tsx'
import { UiProvider } from './components/ui.tsx'
import { EstimateView } from './views/EstimateView.tsx'
import { ProjectsView } from './views/ProjectsView.tsx'
import { CalendarView } from './views/CalendarView.tsx'
import { CatalogView } from './views/CatalogView.tsx'
import { SettingsView } from './views/SettingsView.tsx'
import { useEstimate } from './useEstimate.ts'
import * as db from './lib/db.ts'
import { flush, openDatabase } from './lib/sqlite.ts'

export function App() {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        await openDatabase()
        db.initDb()
        if (!cancelled) setReady(true)
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err))
      }
    })()
    return () => { cancelled = true }
  }, [])

  if (error) {
    return (
      <div className="splash">
        <div className="splash__logo">SFX CRM</div>
        <div className="red" style={{ padding: '0 24px', textAlign: 'center' }}>{error}</div>
      </div>
    )
  }

  if (!ready) {
    return (
      <div className="splash">
        <div className="splash__logo">SFX CRM</div>
        <div>открываю базу…</div>
      </div>
    )
  }

  return (
    <UiProvider>
      <Workspace />
    </UiProvider>
  )
}

function Workspace() {
  const [tab, setTab] = useState<TabKey>('estimate')
  const estimate = useEstimate()
  const estimateRef = useRef(estimate)
  estimateRef.current = estimate

  // iOS может выгрузить вкладку в любой момент: дописываем отложенное
  // автосохранение и сбрасываем базу на диск, пока ещё можем.
  useEffect(() => {
    const save = () => {
      estimateRef.current.flushPending()
      void flush()
    }
    const onHidden = () => {
      if (document.visibilityState === 'hidden') save()
    }
    window.addEventListener('pagehide', save)
    document.addEventListener('visibilitychange', onHidden)
    return () => {
      window.removeEventListener('pagehide', save)
      document.removeEventListener('visibilitychange', onHidden)
    }
  }, [])

  const openProject = (id: number) => {
    const project = db.loadProject(id)
    if (!project) return
    estimate.load(project)
    setTab('estimate')
  }

  return (
    <div className="app">
      <div className="app__body">
        <div className="view" hidden={tab !== 'estimate'}>
          <EstimateView estimate={estimate} />
        </div>
        <div className="view" hidden={tab !== 'projects'}>
          <ProjectsView active={tab === 'projects'} onOpen={openProject} />
        </div>
        <div className="view" hidden={tab !== 'calendar'}>
          <CalendarView active={tab === 'calendar'} onOpen={openProject} />
        </div>
        <div className="view" hidden={tab !== 'catalog'}>
          <CatalogView active={tab === 'catalog'} />
        </div>
        <div className="view" hidden={tab !== 'settings'}>
          <SettingsView
            active={tab === 'settings'}
            onRestored={() => {
              // база подменена целиком — открытая смета больше не про эти данные
              estimate.discard()
            }}
          />
        </div>
      </div>
      <TabBar active={tab} onSelect={setTab} />
    </div>
  )
}
