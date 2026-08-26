// Диалоги — порт dialogs.py на выезжающие снизу листы.

import { useId, useState } from 'react'
import { Sheet, Field } from './components/Sheet.tsx'
import { UNITS, fmtQty, parseNum } from './theme.ts'
import type { Line } from './lib/db.ts'

// --- Добавить день ---

export function AddDayDialog(
  { defaultDate, onClose }: { defaultDate: string; onClose: (label: string | null) => void },
) {
  const [date, setDate] = useState(defaultDate)
  const [label, setLabel] = useState('')

  const submit = () => {
    const result = label.trim() || date.trim()
    onClose(result || null)
  }

  return (
    <Sheet
      title="Добавить день"
      onClose={() => onClose(null)}
      closeLabel="Отмена"
      footer={<button className="btn btn--primary btn--block" onClick={submit}>Добавить</button>}
    >
      <Field label="Дата смены (ДД.ММ.ГГГГ)">
        <input
          value={date}
          inputMode="numeric"
          autoFocus
          onChange={(event) => setDate(event.target.value)}
        />
      </Field>
      <Field label="…или название этапа">
        <input
          value={label}
          placeholder="например: освоение, закупка материала"
          onChange={(event) => setLabel(event.target.value)}
        />
      </Field>
    </Sheet>
  )
}

// --- Переработка ---

export function OvertimeDialog(
  { personnel, onClose }: { personnel: string[]; onClose: (line: Line | null) => void },
) {
  const values = personnel.length ? personnel : ['Постановщик SFX']
  const listId = useId()
  const [who, setWho] = useState(values[0])
  const [rate, setRate] = useState('1000')
  const [hours, setHours] = useState('1')

  const submit = () => {
    const price = parseNum(rate)
    const qty = parseNum(hours)
    const name = who.trim()
    if (name && price !== null && qty !== null) {
      onClose({ name, price, qty, ot: true })
      return
    }
    onClose(null)
  }

  return (
    <Sheet
      title="Переработка"
      onClose={() => onClose(null)}
      closeLabel="Отмена"
      footer={<button className="btn btn--primary btn--block" onClick={submit}>Добавить</button>}
    >
      <Field label="Кто (позиция)">
        <input list={listId} value={who} onChange={(event) => setWho(event.target.value)} />
        <datalist id={listId}>
          {values.map((name) => <option key={name} value={name} />)}
        </datalist>
      </Field>
      <Field label="Ставка за час, ₽">
        <input value={rate} inputMode="decimal" onChange={(event) => setRate(event.target.value)} />
      </Field>
      <Field label="Часов">
        <input value={hours} inputMode="decimal" onChange={(event) => setHours(event.target.value)} />
      </Field>
    </Sheet>
  )
}

// --- Сохранить комплект ---

export function SavePresetDialog(
  { defaultName, onClose }: { defaultName: string; onClose: (name: string | null) => void },
) {
  const [name, setName] = useState(defaultName)
  const submit = () => onClose(name.trim() || null)

  return (
    <Sheet
      title="Новый комплект"
      onClose={() => onClose(null)}
      closeLabel="Отмена"
      footer={<button className="btn btn--primary btn--block" onClick={submit}>Сохранить</button>}
    >
      <Field label="Название комплекта">
        <input
          value={name}
          autoFocus
          placeholder="например: Дождь стандарт"
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
    </Sheet>
  )
}

// --- Категория ---

export function CategoryDialog(
  { value = '', onClose }: { value?: string; onClose: (name: string | null) => void },
) {
  const [name, setName] = useState(value)
  const submit = () => onClose(name.trim() || null)

  return (
    <Sheet
      title={value ? 'Переименовать категорию' : 'Новая категория'}
      onClose={() => onClose(null)}
      closeLabel="Отмена"
      footer={(
        <button className="btn btn--primary btn--block" onClick={submit}>
          {value ? 'Сохранить' : 'Добавить'}
        </button>
      )}
    >
      <Field label="Название категории">
        <input
          value={name}
          autoFocus
          placeholder="например: Пиротехника"
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
    </Sheet>
  )
}

// --- Позиция каталога ---

export interface ItemData {
  name: string
  category: string
  price: number
  unit: string
  stock: number | null
}

export interface ItemDialogProps {
  categories: string[]
  /** Возвращает текст ошибки либо null, если позиция сохранена. */
  onSave: (data: ItemData) => string | null
  onClose: (saved: ItemData | null) => void
  item?: (ItemData & { name: string }) | null
  defaultCategory?: string
}

export function ItemDialog(
  { categories, onSave, onClose, item = null, defaultCategory = '' }: ItemDialogProps,
) {
  const editing = item !== null
  const values = categories.length ? categories : ['Оборудование']
  const listId = useId()

  const [name, setName] = useState(item?.name ?? '')
  const [category, setCategory] = useState(item?.category || defaultCategory || values[0])
  const [price, setPrice] = useState(item ? fmtQty(item.price) : '0')
  const [unit, setUnit] = useState(item?.unit ?? 'шт')
  const [stock, setStock] = useState(
    item && item.stock !== null && item.stock !== undefined ? fmtQty(item.stock) : '',
  )
  const [status, setStatus] = useState<{ text: string; error: boolean }>({ text: '', error: false })
  const [saved, setSaved] = useState<ItemData | null>(null)

  const fail = (text: string) => setStatus({ text, error: true })

  const submit = () => {
    const trimmedName = name.trim()
    const trimmedCategory = category.trim()
    const priceValue = parseNum(price)
    const stockText = stock.trim()
    const stockValue = stockText ? parseNum(stockText) : null

    if (!trimmedName) return fail('Укажите название позиции')
    if (!trimmedCategory) return fail('Укажите категорию')
    if (priceValue === null) return fail('Цена должна быть числом')
    if (stockText && stockValue === null) return fail('Склад должен быть числом или пустым')

    const data: ItemData = {
      name: trimmedName,
      category: trimmedCategory,
      price: priceValue,
      unit,
      stock: stockValue,
    }
    const error = onSave(data)
    if (error) return fail(error)

    if (editing) {
      onClose(data)
      return
    }
    // добавление подряд: категорию и единицу оставляем, остальное чистим
    setSaved(data)
    setStatus({ text: `добавлено: ${data.name}`, error: false })
    setName('')
    setPrice('0')
    setStock('')
  }

  const priceInvalid = status.error && parseNum(price) === null
  const stockInvalid = status.error && stock.trim() !== '' && parseNum(stock) === null

  return (
    <Sheet
      title={editing ? 'Правка позиции' : 'Новая позиция'}
      onClose={() => onClose(editing ? null : saved)}
      closeLabel={editing ? 'Отмена' : 'Готово'}
      footer={(
        <>
          <button className="btn btn--primary btn--block" onClick={submit}>
            {editing ? 'Сохранить' : 'Добавить'}
          </button>
          <div className={`sheet__status ${status.error ? 'red' : 'green'}`}>{status.text}</div>
        </>
      )}
    >
      <Field label="Название">
        <input
          value={name}
          autoFocus
          placeholder="например: Дым-машина"
          className={status.error && !name.trim() ? 'invalid' : undefined}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Field label="Категория">
        <input
          list={listId}
          value={category}
          onChange={(event) => setCategory(event.target.value)}
        />
        <datalist id={listId}>
          {values.map((value) => <option key={value} value={value} />)}
        </datalist>
      </Field>
      <Field label="Цена, ₽">
        <input
          value={price}
          inputMode="decimal"
          className={priceInvalid ? 'invalid' : undefined}
          onChange={(event) => setPrice(event.target.value)}
        />
      </Field>
      <Field label="Единица">
        <select value={unit} onChange={(event) => setUnit(event.target.value)}>
          {UNITS.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </Field>
      <Field label="Склад, шт (пусто — не отслеживать)">
        <input
          value={stock}
          inputMode="decimal"
          placeholder="—"
          className={stockInvalid ? 'invalid' : undefined}
          onChange={(event) => setStock(event.target.value)}
        />
      </Field>
    </Sheet>
  )
}
