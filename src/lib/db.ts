// Хранилище SFX CRM — построчный порт db.py на sql.js.
// Схема, миграции и запросы совпадают с Mac-версией, поэтому файл crm.db
// из десктопа открывается здесь как есть, и наоборот.

import { all, one, run, lastId, markDirty } from './sqlite.ts'
import { parseDate, isoDate } from './dates.ts'

export interface Line {
  name: string
  price: number
  qty: number
  unit?: string
  ot?: boolean
}

export interface Day {
  label: string
  note?: string
  lines: Line[]
}

export interface Totals {
  positions: number
  overtime: number
  before_tax: number
  tax_amount: number
  final: number
}

export interface CatalogItem {
  id: number
  name: string
  price: number
  unit: string
  stock: number | null
}

export interface CatalogCategory {
  id: number
  name: string
  items: CatalogItem[]
}

export interface Preset {
  id: number
  name: string
  lines: Line[]
  total: number
}

export interface Project {
  id: number
  name: string
  client: string
  days: Day[]
  status: string
  tax: number
}

export interface ProjectRow extends Project {
  updated: string
  totals: Totals
}

export type Settings = Record<string, string>

export const DEFAULT_SETTINGS: Settings = {
  company_name: '',
  company_phone: '',
  company_email: '',
  company_extra: '',
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS categories(
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS items(
    id INTEGER PRIMARY KEY,
    category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    price REAL NOT NULL DEFAULT 0,
    sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS projects(
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    client TEXT NOT NULL DEFAULT '',
    days_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS presets(
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS preset_lines(
    id INTEGER PRIMARY KEY,
    preset_id INTEGER NOT NULL REFERENCES presets(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    price REAL NOT NULL,
    qty REAL NOT NULL,
    unit TEXT NOT NULL DEFAULT 'шт',
    sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS settings(
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
`

function columns(table: string): Set<string> {
  return new Set(all(`PRAGMA table_info(${table})`).map((row) => String(row[1])))
}

export function initDb(): void {
  run(SCHEMA)
  // миграции
  const itemsCols = columns('items')
  if (!itemsCols.has('unit')) {
    run("ALTER TABLE items ADD COLUMN unit TEXT NOT NULL DEFAULT 'шт'")
  }
  if (!itemsCols.has('stock')) {
    run('ALTER TABLE items ADD COLUMN stock REAL')
  }
  const projCols = columns('projects')
  if (!projCols.has('status')) {
    run("ALTER TABLE projects ADD COLUMN status TEXT NOT NULL DEFAULT 'предварительная'")
  }
  if (!projCols.has('tax')) {
    run('ALTER TABLE projects ADD COLUMN tax REAL NOT NULL DEFAULT 0')
  }
  markDirty()
}

export function projectTotals(days: Day[], taxPercent: number): Totals {
  let positions = 0
  let overtime = 0
  for (const day of days) {
    for (const line of day.lines) {
      const cost = line.price * line.qty
      if (line.ot) overtime += cost
      else positions += cost
    }
  }
  const before_tax = positions + overtime
  const tax_amount = (before_tax * (taxPercent || 0)) / 100
  return { positions, overtime, before_tax, tax_amount, final: before_tax + tax_amount }
}

// --- каталог ---

export function listCatalog(): CatalogCategory[] {
  const cats = all('SELECT id, name FROM categories ORDER BY sort, id')
  return cats.map(([cid, cname]) => ({
    id: Number(cid),
    name: String(cname),
    items: all(
      'SELECT id, name, price, unit, stock FROM items WHERE category_id=? ORDER BY sort, id',
      [Number(cid)],
    ).map(([id, name, price, unit, stock]) => ({
      id: Number(id),
      name: String(name),
      price: Number(price),
      unit: String(unit),
      stock: stock === null ? null : Number(stock),
    })),
  }))
}

export function addCategory(name: string): number {
  run(
    'INSERT INTO categories(name, sort) VALUES(?, (SELECT COALESCE(MAX(sort),0)+1 FROM categories))',
    [name],
  )
  markDirty()
  return lastId()
}

export function listCategories(): Array<{ id: number; name: string }> {
  return all('SELECT id, name FROM categories ORDER BY sort, id')
    .map(([id, name]) => ({ id: Number(id), name: String(name) }))
}

/**
 * id категории по имени без учёта регистра, с созданием при отсутствии.
 * Сравниваем в JS: lower() в SQLite умеет только латиницу (как и в Python-версии).
 */
export function findOrCreateCategory(name: string): number {
  const trimmed = name.trim()
  const key = trimmed.toLowerCase()
  for (const cat of listCategories()) {
    if (cat.name.trim().toLowerCase() === key) return cat.id
  }
  return addCategory(trimmed)
}

export function renameCategory(categoryId: number, name: string): void {
  run('UPDATE categories SET name=? WHERE id=?', [name.trim(), categoryId])
  markDirty()
}

export function deleteCategory(categoryId: number): void {
  run('DELETE FROM categories WHERE id=?', [categoryId])
  markDirty()
}

export function categoryItemCount(categoryId: number): number {
  const row = one('SELECT COUNT(*) FROM items WHERE category_id=?', [categoryId])
  return row ? Number(row[0]) : 0
}

export function itemExists(categoryId: number, name: string, excludeId?: number | null): boolean {
  const key = name.trim().toLowerCase()
  return all('SELECT id, name FROM items WHERE category_id=?', [categoryId])
    .some(([id, itemName]) => Number(id) !== excludeId && String(itemName).trim().toLowerCase() === key)
}

export function getItem(itemId: number): (Omit<CatalogItem, 'id'> & { category: string }) | null {
  const row = one(
    'SELECT i.name, i.price, i.unit, i.stock, c.name FROM items i ' +
    'JOIN categories c ON c.id=i.category_id WHERE i.id=?',
    [itemId],
  )
  if (!row) return null
  return {
    name: String(row[0]),
    price: Number(row[1]),
    unit: String(row[2]),
    stock: row[3] === null ? null : Number(row[3]),
    category: String(row[4]),
  }
}

export function addItem(
  categoryId: number, name: string, price: number, unit = 'шт', stock: number | null = null,
): number {
  run(
    'INSERT INTO items(category_id, name, price, unit, stock, sort) VALUES(?,?,?,?,?, ' +
    '(SELECT COALESCE(MAX(sort),0)+1 FROM items WHERE category_id=?))',
    [categoryId, name, price, unit, stock, categoryId],
  )
  markDirty()
  return lastId()
}

export interface ItemFields {
  name?: string
  price?: number
  unit?: string
  stock?: number | null
  category_id?: number
}

export function updateItem(itemId: number, fields: ItemFields): void {
  const allowed = ['name', 'price', 'unit', 'stock', 'category_id'] as const
  const keys = allowed.filter((k) => fields[k] !== undefined)
  if (!keys.length) return
  const setters = keys.map((k) => `${k}=?`).join(', ')
  const values = keys.map((k) => (fields[k] ?? null) as string | number | null)
  run(`UPDATE items SET ${setters} WHERE id=?`, [...values, itemId])
  markDirty()
}

export function deleteItem(itemId: number): void {
  run('DELETE FROM items WHERE id=?', [itemId])
  markDirty()
}

export function clearCatalog(): void {
  run('DELETE FROM items')
  run('DELETE FROM categories')
  markDirty()
}

/** Имя позиции → [остаток на складе, единица] для позиций с учётом склада. */
export function stockMap(): Map<string, [number, string]> {
  const map = new Map<string, [number, string]>()
  for (const [name, stock, unit] of all('SELECT name, stock, unit FROM items WHERE stock IS NOT NULL')) {
    map.set(String(name).trim(), [Number(stock), String(unit)])
  }
  return map
}

export function unitMap(): Map<string, string> {
  const map = new Map<string, string>()
  for (const [name, unit] of all('SELECT name, unit FROM items')) {
    map.set(String(name).trim(), String(unit))
  }
  return map
}

// --- комплекты ---

export function listPresets(): Preset[] {
  return all('SELECT id, name FROM presets ORDER BY name').map(([pid, name]) => {
    const lines: Line[] = all(
      'SELECT name, price, qty, unit FROM preset_lines WHERE preset_id=? ORDER BY sort, id',
      [Number(pid)],
    ).map(([n, p, q, u]) => ({ name: String(n), price: Number(p), qty: Number(q), unit: String(u) }))
    return {
      id: Number(pid),
      name: String(name),
      lines,
      total: lines.reduce((sum, l) => sum + l.price * l.qty, 0),
    }
  })
}

export function savePreset(name: string, lines: Line[]): number {
  run('INSERT INTO presets(name) VALUES(?)', [name])
  const pid = lastId()
  lines.forEach((line, i) => {
    run(
      'INSERT INTO preset_lines(preset_id, name, price, qty, unit, sort) VALUES(?,?,?,?,?,?)',
      [pid, line.name, line.price, line.qty, line.unit ?? 'шт', i],
    )
  })
  markDirty()
  return pid
}

export function deletePreset(presetId: number): void {
  run('DELETE FROM presets WHERE id=?', [presetId])
  markDirty()
}

// --- проекты ---

function stamp(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function saveProject(
  name: string, client: string, days: Day[],
  status = 'предварительная', tax = 0, projectId: number | null = null,
): number {
  const payload = JSON.stringify(days)
  const now = stamp()
  if (projectId) {
    run(
      'UPDATE projects SET name=?, client=?, days_json=?, status=?, tax=?, updated_at=? WHERE id=?',
      [name, client, payload, status, tax, now, projectId],
    )
    markDirty()
    return projectId
  }
  run(
    'INSERT INTO projects(name, client, days_json, status, tax, updated_at) VALUES(?,?,?,?,?,?)',
    [name, client, payload, status, tax, now],
  )
  markDirty()
  return lastId()
}

export function listProjects(): ProjectRow[] {
  return all(
    'SELECT id, name, client, days_json, status, tax, updated_at FROM projects ORDER BY updated_at DESC',
  ).map(([id, name, client, daysJson, status, tax, updated]) => {
    const days: Day[] = JSON.parse(String(daysJson))
    return {
      id: Number(id),
      name: String(name),
      client: String(client),
      status: String(status),
      tax: Number(tax),
      updated: String(updated),
      days,
      totals: projectTotals(days, Number(tax)),
    }
  })
}

export function loadProject(projectId: number): Project | null {
  const row = one(
    'SELECT id, name, client, days_json, status, tax FROM projects WHERE id=?',
    [projectId],
  )
  if (!row) return null
  return {
    id: Number(row[0]),
    name: String(row[1]),
    client: String(row[2]),
    days: JSON.parse(String(row[3])) as Day[],
    status: String(row[4]),
    tax: Number(row[5]),
  }
}

export function deleteProject(projectId: number): void {
  run('DELETE FROM projects WHERE id=?', [projectId])
  markDirty()
}

/** Занятость склада по датам: дата → список [позиция, количество, проект]. */
export function usageByDate(
  excludeProjectId?: number | null,
): Map<string, Array<[string, number, string]>> {
  const usage = new Map<string, Array<[string, number, string]>>()
  for (const [pid, pname, daysJson] of all('SELECT id, name, days_json FROM projects')) {
    if (excludeProjectId && Number(pid) === excludeProjectId) continue
    const days: Day[] = JSON.parse(String(daysJson))
    for (const day of days) {
      const d = parseDate(day.label)
      if (!d) continue
      const key = isoDate(d)
      const bucket = usage.get(key) ?? []
      for (const line of day.lines) {
        if (line.ot) continue
        bucket.push([line.name.trim(), line.qty, String(pname)])
      }
      usage.set(key, bucket)
    }
  }
  return usage
}

// --- настройки ---

export function getSettings(): Settings {
  const result: Settings = { ...DEFAULT_SETTINGS }
  for (const [key, value] of all('SELECT key, value FROM settings')) {
    result[String(key)] = String(value)
  }
  return result
}

export function setSetting(key: string, value: string): void {
  run(
    'INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
    [key, value],
  )
  markDirty()
}
