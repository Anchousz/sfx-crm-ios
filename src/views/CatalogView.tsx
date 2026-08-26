// Экран «Каталог и цены» — порт CatalogView из views.py.
// Панель быстрой правки (цена/единица/склад), которая на десктопе висела
// над списком, здесь схлопнута в лист правки позиции: поля и проверки те же.

import { useEffect, useMemo, useState } from 'react'
import * as db from '../lib/db.ts'
import { useUi } from '../components/ui.tsx'
import { CategoryDialog, ItemDialog } from '../dialogs.tsx'
import type { ItemData } from '../dialogs.tsx'
import { pickFile } from '../lib/files.ts'
import { fmtMoney, fmtQty } from '../theme.ts'

const XLSX_ACCEPT =
  '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

type Popup =
  | { kind: 'newItem'; category: string }
  | { kind: 'editItem'; id: number }
  | { kind: 'newCategory' }
  | { kind: 'renameCategory'; id: number; name: string }
  | null

export function CatalogView({ active }: { active: boolean }) {
  const ui = useUi()
  const [revision, setRevision] = useState(0)
  const [query, setQuery] = useState('')
  const [popup, setPopup] = useState<Popup>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (active) setRevision((n) => n + 1)
  }, [active])

  const catalog = useMemo(() => db.listCatalog(), [revision])
  const categoryNames = useMemo(() => catalog.map((category) => category.name), [catalog])
  const reload = () => setRevision((n) => n + 1)
  const close = () => setPopup(null)

  const search = query.trim().toLowerCase()
  const shown = catalog
    .map((category) => ({
      ...category,
      items: category.items.filter((item) => !search || item.name.toLowerCase().includes(search)),
    }))
    .filter((category) => category.items.length > 0 || !search)

  const deleteCategory = async (id: number, name: string) => {
    const count = db.categoryItemCount(id)
    let message = `Удалить категорию «${name}»?`
    if (count) message += `\n\nВместе с ней удалятся позиции: ${count} шт.`
    if (!await ui.confirm('Удаление', message)) return
    db.deleteCategory(id)
    reload()
  }

  const deleteItem = async (id: number, name: string) => {
    if (!await ui.confirm('Удаление', `Удалить позицию «${name}»?`)) return
    db.deleteItem(id)
    reload()
  }

  const importPrices = async () => {
    const file = await pickFile(XLSX_ACCEPT)
    if (!file) return
    const answer = await ui.ask({
      title: 'Импорт прайса',
      message: 'Добавить позиции из файла к текущему каталогу или заменить каталог целиком?',
      actions: [
        { key: 'merge', label: 'Добавить (свои позиции останутся)', kind: 'primary' },
        { key: 'replace', label: 'Заменить каталог целиком', kind: 'danger' },
        { key: 'cancel', label: 'Отмена', kind: 'plain' },
      ],
    })
    if (!answer || answer === 'cancel') return

    const merge = answer === 'merge'
    setBusy(true)
    try {
      const { importPrices: readPrices } = await import('../lib/excelIO.ts')
      const data = await readPrices(file)
      let added = 0
      let skipped = 0
      if (!merge) db.clearCatalog()
      for (const category of data) {
        const categoryId = merge
          ? db.findOrCreateCategory(category.name)
          : db.addCategory(category.name)
        for (const item of category.items) {
          if (merge && db.itemExists(categoryId, item.name)) {
            skipped += 1
            continue
          }
          db.addItem(categoryId, item.name, item.price, item.unit)
          added += 1
        }
      }
      reload()
      let report = `Категорий: ${data.length}, позиций добавлено: ${added}`
      if (skipped) report += `\nПропущено (уже были в каталоге): ${skipped}`
      await ui.alert('Импорт', report)
    } catch (error) {
      await ui.alert('Импорт', `Не удалось прочитать файл.\n${describe(error)}`)
    } finally {
      setBusy(false)
    }
  }

  const editing = popup?.kind === 'editItem' ? db.getItem(popup.id) : null

  return (
    <>
      <div className="view__head">
        <div className="row row--between">
          <h1 className="view__title">Каталог и цены</h1>
        </div>
        <input
          value={query}
          placeholder="Поиск…"
          style={{ marginTop: 8 }}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="btn-row" style={{ marginTop: 8 }}>
          <button
            className="btn btn--primary btn--small grow"
            onClick={() => setPopup({ kind: 'newItem', category: '' })}
          >
            + Позиция
          </button>
          <button className="btn btn--small" onClick={() => setPopup({ kind: 'newCategory' })}>
            + Категория
          </button>
          <button className="btn btn--small" disabled={busy} onClick={() => void importPrices()}>
            {busy ? 'Импорт…' : 'Импорт'}
          </button>
        </div>
      </div>

      <div className="view__scroll">
        {!catalog.length && (
          <p className="empty">
            Каталог пуст — нажмите «+ Позиция», чтобы завести{'\n'}
            первую позицию вручную, или импортируйте прайс из Excel
          </p>
        )}
        {catalog.length > 0 && !shown.length && <p className="empty">Ничего не найдено</p>}

        {shown.map((category) => (
          <div key={category.id}>
            <div className="list-header">
              <span className="list-header__title">{category.name.toUpperCase()}</span>
              <button
                className="icon-btn"
                aria-label="Переименовать категорию"
                onClick={() => setPopup({ kind: 'renameCategory', id: category.id, name: category.name })}
              >
                …
              </button>
              <button
                className="icon-btn"
                aria-label="Удалить категорию"
                onClick={() => void deleteCategory(category.id, category.name)}
              >
                ✕
              </button>
              <button
                className="icon-btn accent"
                aria-label="Добавить позицию"
                onClick={() => setPopup({ kind: 'newItem', category: category.name })}
              >
                +
              </button>
            </div>

            <div className="stack stack--tight">
              {!category.items.length && (
                <button
                  className="item"
                  onClick={() => setPopup({ kind: 'newItem', category: category.name })}
                >
                  <span className="item__body">
                    <span className="item__title muted">категория пуста</span>
                    <span className="item__sub">нажмите «+» справа от названия, чтобы добавить позицию</span>
                  </span>
                </button>
              )}
              {category.items.map((item) => (
                <div className="item" key={item.id}>
                  <button className="item__body" onClick={() => setPopup({ kind: 'editItem', id: item.id })}>
                    <div className="item__title">{item.name}</div>
                    <div className="item__sub">
                      {fmtMoney(item.price)}/{item.unit}
                      {item.stock !== null
                        ? ` · склад: ${fmtQty(item.stock)}`
                        : ' · склад не отслеживается'}
                    </div>
                  </button>
                  <button
                    className="icon-btn"
                    aria-label="Удалить позицию"
                    onClick={() => void deleteItem(item.id, item.name)}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {popup?.kind === 'newCategory' && (
        <CategoryDialog
          onClose={(name) => {
            close()
            if (name) { db.findOrCreateCategory(name); reload() }
          }}
        />
      )}

      {popup?.kind === 'renameCategory' && (
        <CategoryDialog
          value={popup.name}
          onClose={(name) => {
            const previous = popup.name
            close()
            if (name && name !== previous) { db.renameCategory(popup.id, name); reload() }
          }}
        />
      )}

      {popup?.kind === 'newItem' && (
        <ItemDialog
          categories={categoryNames}
          defaultCategory={popup.category}
          onSave={(data) => saveNewItem(data)}
          onClose={() => { close(); reload() }}
        />
      )}

      {popup?.kind === 'editItem' && editing && (
        <ItemDialog
          categories={categoryNames}
          item={editing}
          onSave={(data) => {
            const categoryId = db.findOrCreateCategory(data.category)
            if (db.itemExists(categoryId, data.name, popup.id)) {
              return `«${data.name}» уже есть в этой категории`
            }
            db.updateItem(popup.id, {
              name: data.name,
              price: data.price,
              unit: data.unit,
              stock: data.stock,
              category_id: categoryId,
            })
            return null
          }}
          onClose={() => { close(); reload() }}
        />
      )}
    </>
  )
}

function saveNewItem(data: ItemData): string | null {
  const categoryId = db.findOrCreateCategory(data.category)
  if (db.itemExists(categoryId, data.name)) {
    return `«${data.name}» уже есть в этой категории`
  }
  db.addItem(categoryId, data.name, data.price, data.unit, data.stock)
  return null
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
