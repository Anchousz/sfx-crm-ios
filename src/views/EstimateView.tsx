// Экран «Смета» — порт EstimateView из views.py под одну колонку iPhone.
// На десктопе каталог стоял слева от списка дней; здесь он вынесен в лист,
// который открывается кнопкой «+ позиция» и не закрывается после добавления,
// чтобы набирать смену подряд, как мышкой на Маке.

import { useMemo, useState } from 'react'
import * as db from '../lib/db.ts'
import type { Line, Preset } from '../lib/db.ts'
import type { Estimate, Availability } from '../useEstimate.ts'
import { useUi } from '../components/ui.tsx'
import { Sheet, Field } from '../components/Sheet.tsx'
import { ExportSheet } from '../components/ExportSheet.tsx'
import { AddDayDialog, ItemDialog, OvertimeDialog, SavePresetDialog } from '../dialogs.tsx'
import type { ItemData } from '../dialogs.tsx'
import { STATUSES, fmtMoney, fmtQty, parseNum } from '../theme.ts'
import { safeFilename } from '../lib/files.ts'
import type { OutputFile } from '../lib/files.ts'

type Popup =
  | { kind: 'catalog' }
  | { kind: 'meta' }
  | { kind: 'dayActions' }
  | { kind: 'addDay' }
  | { kind: 'overtime' }
  | { kind: 'savePreset' }
  | { kind: 'newItem' }
  | null

export function EstimateView({ estimate }: { estimate: Estimate }) {
  const ui = useUi()
  const [popup, setPopup] = useState<Popup>(null)
  const [output, setOutput] = useState<OutputFile | null>(null)
  const [busy, setBusy] = useState('')
  const [catalogRevision, setCatalogRevision] = useState(0)

  const { doc, totals, availability } = estimate
  const day = doc.current >= 0 ? doc.days[doc.current] : null

  const close = () => setPopup(null)
  const refreshCatalog = () => setCatalogRevision((n) => n + 1)

  const requireDay = () => {
    if (doc.current < 0) {
      void ui.alert('Смета', 'Сначала добавьте день («+ день»).')
      return false
    }
    return true
  }

  // --- экспорт ---

  const exportFile = async (
    kind: 'excel' | 'pdf',
  ) => {
    if (!estimate.hasLines()) {
      await ui.alert('Экспорт', 'Смета пустая — добавьте позиции.')
      return
    }
    estimate.saveNow()
    const project = estimate.projectDict()
    const company = db.getSettings()
    setBusy(kind === 'excel' ? 'Собираю Excel…' : 'Собираю PDF…')
    try {
      if (kind === 'excel') {
        const { exportEstimate } = await import('../lib/excelIO.ts')
        const blob = await exportEstimate(project, company)
        setOutput({ blob, filename: `Смета ${safeFilename(project.name)}.xlsx` })
      } else {
        const { exportPdf } = await import('../lib/pdfIO.ts')
        const totalsForPdf = db.projectTotals(project.days, project.tax)
        const blob = await exportPdf(project, company, totalsForPdf)
        setOutput({ blob, filename: `Смета ${safeFilename(project.name)}.pdf` })
      }
      close()
    } catch (error) {
      await ui.alert('Экспорт', `Не удалось собрать файл.\n${describe(error)}`)
    } finally {
      setBusy('')
    }
  }

  // --- действия с днём ---

  const dayToPreset = () => {
    if (!day) return
    if (!day.lines.some((line) => !line.ot)) {
      void ui.alert('Комплект', 'В этом дне нет позиций.')
      return
    }
    setPopup({ kind: 'savePreset' })
  }

  const deleteDay = async () => {
    close()
    estimate.deleteDay()
  }

  return (
    <>
      <div className="view__head">
        <div className="row">
          <input
            className="grow"
            value={doc.name}
            placeholder="Название проекта"
            onChange={(event) => estimate.setMeta({ name: event.target.value })}
          />
          <button className="icon-btn" onClick={() => setPopup({ kind: 'meta' })} aria-label="Детали сметы">⋯</button>
        </div>
      </div>

      <div className="chips">
        {doc.days.map((item, index) => (
          <button
            key={index}
            className={`chip${index === doc.current ? ' chip--active' : ''}`}
            onClick={() => estimate.selectDay(index)}
          >
            <span>{item.label}</span>
            <span className="chip__total">{fmtMoney(estimate.dayTotal(item))}</span>
          </button>
        ))}
        <button className="chip chip--add" onClick={() => setPopup({ kind: 'addDay' })}>
          + день
        </button>
      </div>

      {day && (
        <div className="estimate__note">
          <input
            className="grow"
            value={day.note ?? ''}
            placeholder="Заметка дня: локация, время, контакты…"
            onChange={(event) => estimate.setNote(event.target.value)}
          />
          <button className="icon-btn" onClick={() => setPopup({ kind: 'dayActions' })} aria-label="Действия с днём">⋯</button>
        </div>
      )}

      <div className="view__scroll">
        {doc.current < 0 && (
          <p className="empty">Добавьте день съёмок и выбирайте позиции из каталога</p>
        )}
        {day && !day.lines.length && (
          <p className="empty">Пусто. Жмите «+ позиция» внизу.</p>
        )}
        <div className="stack">
          {day?.lines.map((line, index) => (
            <LineRow
              key={index}
              line={line}
              availability={availability}
              onChange={(price, qty) => estimate.updateLine(index, price, qty)}
              onRemove={() => estimate.removeLine(index)}
            />
          ))}
        </div>
      </div>

      <div className="totals">
        <div className="totals__row">
          <div className="grow" style={{ minWidth: 0 }}>
            {day && (
              <div className="small muted ellipsis">
                {day.label}: {fmtMoney(estimate.dayTotal(day))}
              </div>
            )}
            <div className="tiny muted">
              позиции {fmtMoney(totals.positions)} · переработки {fmtMoney(totals.overtime)} ·
              налог {fmtMoney(totals.tax_amount)}
            </div>
          </div>
          <div className="totals__grand">Итого: {fmtMoney(totals.final)}</div>
        </div>
        <div className="btn-row" style={{ marginTop: 8 }}>
          <button
            className="btn btn--primary grow"
            onClick={() => { if (requireDay()) setPopup({ kind: 'catalog' }) }}
          >
            + позиция
          </button>
          <button
            className="btn"
            onClick={() => { if (requireDay()) setPopup({ kind: 'overtime' }) }}
          >
            + переработка
          </button>
        </div>
      </div>

      {/* --- листы --- */}

      {popup?.kind === 'catalog' && (
        <CatalogPickerSheet
          revision={catalogRevision}
          onClose={close}
          onPickItem={(name, price, unit) => {
            estimate.addLine(name, price, unit)
            ui.toast(`добавлено: ${name}`)
          }}
          onPickPreset={(preset) => {
            estimate.addPreset(preset)
            ui.toast(`комплект «${preset.name}» добавлен`)
          }}
          onDeletePreset={async (preset) => {
            if (await ui.confirm('Комплект', `Удалить комплект «${preset.name}»?`)) {
              db.deletePreset(preset.id)
              refreshCatalog()
            }
          }}
          onNewItem={() => setPopup({ kind: 'newItem' })}
        />
      )}

      {popup?.kind === 'newItem' && (
        <ItemDialog
          categories={db.listCategories().map((category) => category.name)}
          onSave={(data) => {
            const categoryId = db.findOrCreateCategory(data.category)
            if (db.itemExists(categoryId, data.name)) {
              return `«${data.name}» уже есть в этой категории`
            }
            db.addItem(categoryId, data.name, data.price, data.unit, data.stock)
            // как в Mac-версии: заведённая позиция сразу встаёт в текущий день
            if (doc.current >= 0) estimate.addLine(data.name, data.price, data.unit)
            return null
          }}
          onClose={() => {
            refreshCatalog()
            setPopup({ kind: 'catalog' })
          }}
        />
      )}

      {popup?.kind === 'addDay' && (
        <AddDayDialog
          defaultDate={estimate.defaultNextDate()}
          onClose={(label) => {
            close()
            if (label) estimate.addDay(label)
          }}
        />
      )}

      {popup?.kind === 'overtime' && (
        <OvertimeDialog
          personnel={personnelNames()}
          onClose={(line) => {
            close()
            if (line) estimate.addOvertime(line)
          }}
        />
      )}

      {popup?.kind === 'savePreset' && day && (
        <SavePresetDialog
          defaultName={day.label}
          onClose={(name) => {
            close()
            if (!name) return
            db.savePreset(name, day.lines.filter((line) => !line.ot))
            refreshCatalog()
            ui.toast(`комплект «${name}» сохранён`)
          }}
        />
      )}

      {popup?.kind === 'dayActions' && day && (
        <Sheet title={day.label} onClose={close}>
          <div className="stack" style={{ marginTop: 8 }}>
            <button
              className="btn btn--block"
              onClick={() => { close(); estimate.duplicateDay() }}
            >
              Дублировать день
            </button>
            <button className="btn btn--block btn--warn" onClick={() => { close(); dayToPreset() }}>
              Сохранить день как комплект
            </button>
            <button
              className="btn btn--block btn--danger"
              onClick={async () => {
                if (await ui.confirm('Удаление', `Удалить день «${day.label}»?`)) await deleteDay()
              }}
            >
              Удалить день
            </button>
          </div>
        </Sheet>
      )}

      {popup?.kind === 'meta' && (
        <Sheet title="Смета" onClose={close}>
          <Field label="Заказчик">
            <input
              value={doc.client}
              placeholder="например: ВТБ"
              onChange={(event) => estimate.setMeta({ client: event.target.value })}
            />
          </Field>
          <Field label="Статус">
            <select
              value={doc.status}
              onChange={(event) => estimate.setMeta({ status: event.target.value })}
            >
              {STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </Field>
          <Field label="Налог, %">
            <input
              value={doc.tax}
              inputMode="decimal"
              className={parseNum(doc.tax) === null ? 'invalid' : undefined}
              onChange={(event) => estimate.setMeta({ tax: event.target.value })}
            />
          </Field>

          <div className="stack" style={{ marginTop: 18 }}>
            <button
              className="btn btn--primary btn--block"
              disabled={Boolean(busy)}
              onClick={() => void exportFile('excel')}
            >
              {busy === 'Собираю Excel…' ? busy : 'Выгрузить в Excel'}
            </button>
            <button
              className="btn btn--block"
              disabled={Boolean(busy)}
              onClick={() => void exportFile('pdf')}
            >
              {busy === 'Собираю PDF…' ? busy : 'Выгрузить в PDF'}
            </button>
            <button className="btn btn--block" onClick={() => { estimate.saveNow(); ui.toast('сохранено') }}>
              Сохранить
            </button>
            <button
              className="btn btn--block"
              onClick={async () => {
                if (await ui.confirm('Новая смета', 'Текущая смета сохранится в «Проекты».', 'Начать новую')) {
                  estimate.newProject()
                  close()
                }
              }}
            >
              Новая смета
            </button>
          </div>
          <p className="muted tiny" style={{ marginTop: 14 }}>{estimate.saveLabel}</p>
        </Sheet>
      )}

      {output && <ExportSheet file={output} onClose={() => setOutput(null)} />}
    </>
  )
}

// --- строка сметы ---

interface LineRowProps {
  line: Line
  availability: Availability
  onChange: (price: number, qty: number) => void
  onRemove: () => void
}

function LineRow({ line, availability, onChange, onRemove }: LineRowProps) {
  const [draft, setDraft] = useState<{ price: string; qty: string } | null>(null)
  const isOvertime = Boolean(line.ot)

  const priceText = draft ? draft.price : fmtQty(line.price)
  const qtyText = draft ? draft.qty : fmtQty(line.qty)
  const price = parseNum(priceText)
  const qty = parseNum(qtyText)

  const edit = (next: { price: string; qty: string }) => {
    setDraft(next)
    const nextPrice = parseNum(next.price)
    const nextQty = parseNum(next.qty)
    if (nextPrice !== null && nextQty !== null) onChange(nextPrice, nextQty)
  }

  const info = isOvertime ? undefined : availability.get(line.name.trim())

  return (
    <div className="line">
      <div className="line__top">
        <div className={`line__name${isOvertime ? ' line__name--ot' : ''}`}>
          {isOvertime ? 'Переработка — ' : ''}{line.name}
        </div>
        <div className="line__cost">{fmtMoney(line.price * line.qty)}</div>
      </div>

      {info && <StockHint info={info} />}

      <div className="line__controls">
        <input
          className={`line__num${price === null ? ' invalid' : ''}`}
          value={priceText}
          inputMode="decimal"
          aria-label="Цена"
          onChange={(event) => edit({ price: event.target.value, qty: qtyText })}
          onBlur={() => setDraft(null)}
        />
        <span className="muted">×</span>
        <input
          className={`line__num line__num--qty${qty === null ? ' invalid' : ''}`}
          value={qtyText}
          inputMode="decimal"
          aria-label="Количество"
          onChange={(event) => edit({ price: priceText, qty: event.target.value })}
          onBlur={() => setDraft(null)}
        />
        <span className="line__unit">{isOvertime ? 'ч' : (line.unit ?? 'шт')}</span>
        <div className="grow" />
        <button className="icon-btn red" onClick={onRemove} aria-label="Убрать позицию">✕</button>
      </div>
    </div>
  )
}

function StockHint({ info }: { info: [number, number, Array<[number, string]>] }) {
  const [free, total, conflicts] = info
  if (free < 0) {
    let message = `⚠ не хватает ${fmtQty(-free)} (склад ${fmtQty(total)}`
    if (conflicts.length) message += `, занято в: ${conflicts[0][1]}`
    message += ')'
    return <div className="line__stock line__stock--short">{message}</div>
  }
  return (
    <div className="line__stock">
      склад: свободно {fmtQty(free)} из {fmtQty(total)}
    </div>
  )
}

// --- лист каталога ---

interface CatalogPickerProps {
  revision: number
  onClose: () => void
  onPickItem: (name: string, price: number, unit: string) => void
  onPickPreset: (preset: Preset) => void
  onDeletePreset: (preset: Preset) => void
  onNewItem: () => void
}

function CatalogPickerSheet(
  { revision, onClose, onPickItem, onPickPreset, onDeletePreset, onNewItem }: CatalogPickerProps,
) {
  const [query, setQuery] = useState('')
  const search = query.trim().toLowerCase()

  const { catalog, presets, stock } = useMemo(() => ({
    catalog: db.listCatalog(),
    presets: db.listPresets(),
    stock: db.stockMap(),
  }), [revision])

  const shownPresets = presets.filter((preset) => !search || preset.name.toLowerCase().includes(search))
  const shownCategories = catalog
    .map((category) => ({
      ...category,
      items: category.items.filter((item) => !search || item.name.toLowerCase().includes(search)),
    }))
    .filter((category) => category.items.length > 0)

  const nothing = !shownPresets.length && !shownCategories.length

  return (
    <Sheet
      title="Каталог позиций"
      onClose={onClose}
      closeLabel="Готово"
      tall
      footer={<button className="btn btn--block" onClick={onNewItem}>+ завести позицию</button>}
    >
      <input
        value={query}
        placeholder="Поиск…"
        onChange={(event) => setQuery(event.target.value)}
        style={{ marginBottom: 4 }}
      />

      {nothing && (
        <p className="empty">
          {search
            ? 'Ничего не найдено'
            : 'Каталог пуст — заведите позицию кнопкой внизу\nили импортируйте прайс на вкладке «Каталог»'}
        </p>
      )}

      {shownPresets.length > 0 && (
        <>
          <div className="list-header list-header--preset">
            <span className="list-header__title">КОМПЛЕКТЫ</span>
          </div>
          <div className="stack stack--tight">
            {shownPresets.map((preset) => (
              <div className="item" key={preset.id}>
                <button className="item__body" onClick={() => onPickPreset(preset)}>
                  <div className="item__title bold">{preset.name}</div>
                  <div className="item__sub">
                    {preset.lines.length} поз. · {fmtMoney(preset.total)}
                  </div>
                </button>
                <button className="icon-btn" onClick={() => onDeletePreset(preset)} aria-label="Удалить комплект">✕</button>
                <button className="item__add item__add--preset" onClick={() => onPickPreset(preset)}>+</button>
              </div>
            ))}
          </div>
        </>
      )}

      {shownCategories.map((category) => (
        <div key={category.id}>
          <div className="list-header">
            <span className="list-header__title">{category.name.toUpperCase()}</span>
          </div>
          <div className="stack stack--tight">
            {category.items.map((item) => {
              const inStock = stock.get(item.name.trim())
              const sub = `${fmtMoney(item.price)}/${item.unit}` +
                (inStock ? ` · склад: ${fmtQty(inStock[0])}` : '')
              return (
                <div className="item" key={item.id}>
                  <button
                    className="item__body"
                    onClick={() => onPickItem(item.name, item.price, item.unit)}
                  >
                    <div className="item__title">{item.name}</div>
                    <div className="item__sub">{sub}</div>
                  </button>
                  <button
                    className="item__add"
                    onClick={() => onPickItem(item.name, item.price, item.unit)}
                  >
                    +
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </Sheet>
  )
}

/** Позиции из категорий, где в названии есть «персонал» — для диалога переработки. */
function personnelNames(): string[] {
  const names: string[] = []
  for (const category of db.listCatalog()) {
    if (category.name.toLowerCase().includes('персонал')) {
      names.push(...category.items.map((item) => item.name))
    }
  }
  return names
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export type { ItemData }
