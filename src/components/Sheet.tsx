// Лист, выезжающий снизу, — замена CTkToplevel из dialogs.py.

import type { ReactNode } from 'react'

interface SheetProps {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  tall?: boolean
  closeLabel?: string
}

export function Sheet({ title, onClose, children, footer, tall, closeLabel = 'Закрыть' }: SheetProps) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className={`sheet${tall ? ' sheet--tall' : ''}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet__head">
          <h2 className="sheet__title">{title}</h2>
          <button className="sheet__close" onClick={onClose}>{closeLabel}</button>
        </div>
        <div className="sheet__body">{children}</div>
        {footer && <div className="sheet__foot">{footer}</div>}
      </div>
    </div>
  )
}

/** Поле с подписью — аналог _label + _entry из _Dialog. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: 'block', marginTop: 12 }}>
      <span className="field-label">{label}</span>
      {children}
    </label>
  )
}
