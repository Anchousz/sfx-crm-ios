// Замена tkinter.messagebox: модальные листы снизу и короткие тосты.

import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'

export interface DialogAction {
  key: string
  label: string
  kind?: 'primary' | 'danger' | 'plain'
}

interface DialogRequest {
  title: string
  message?: string
  actions: DialogAction[]
}

interface PendingDialog extends DialogRequest {
  resolve: (key: string | null) => void
}

export interface Ui {
  /** Вопрос с произвольным набором кнопок. null — лист закрыт без выбора. */
  ask: (request: DialogRequest) => Promise<string | null>
  alert: (title: string, message?: string) => Promise<void>
  confirm: (title: string, message?: string, confirmLabel?: string) => Promise<boolean>
  toast: (text: string) => void
}

const UiContext = createContext<Ui | null>(null)

export function useUi(): Ui {
  const ui = useContext(UiContext)
  if (!ui) throw new Error('useUi вне UiProvider')
  return ui
}

export function UiProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<PendingDialog | null>(null)
  const [toastText, setToastText] = useState<string | null>(null)
  const toastTimer = useRef<number | null>(null)

  const ask = useCallback((request: DialogRequest) => {
    return new Promise<string | null>((resolve) => {
      setDialog({ ...request, resolve })
    })
  }, [])

  const close = useCallback((key: string | null) => {
    setDialog((current) => {
      current?.resolve(key)
      return null
    })
  }, [])

  const ui = useMemo<Ui>(() => ({
    ask,
    alert: async (title, message) => {
      await ask({ title, message, actions: [{ key: 'ok', label: 'Понятно', kind: 'primary' }] })
    },
    confirm: async (title, message, confirmLabel = 'Удалить') => {
      const answer = await ask({
        title,
        message,
        actions: [
          { key: 'yes', label: confirmLabel, kind: 'danger' },
          { key: 'no', label: 'Отмена', kind: 'plain' },
        ],
      })
      return answer === 'yes'
    },
    toast: (text) => {
      setToastText(text)
      if (toastTimer.current) clearTimeout(toastTimer.current)
      toastTimer.current = window.setTimeout(() => setToastText(null), 1800)
    },
  }), [ask])

  return (
    <UiContext.Provider value={ui}>
      {children}
      {dialog && (
        <div className="sheet-backdrop" onClick={() => close(null)}>
          <div className="sheet" onClick={(event) => event.stopPropagation()}>
            <div className="sheet__head">
              <h2 className="sheet__title">{dialog.title}</h2>
            </div>
            <div className="sheet__body">
              {dialog.message && (
                <p className="muted" style={{ margin: '0 0 4px', whiteSpace: 'pre-line' }}>
                  {dialog.message}
                </p>
              )}
            </div>
            <div className="sheet__foot">
              <div className="stack">
                {dialog.actions.map((action) => (
                  <button
                    key={action.key}
                    className={`btn btn--block${
                      action.kind === 'primary' ? ' btn--primary' : ''
                    }${action.kind === 'danger' ? ' btn--danger' : ''}`}
                    onClick={() => close(action.key)}
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      {toastText && <div className="toast">{toastText}</div>}
    </UiContext.Provider>
  )
}
