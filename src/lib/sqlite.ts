// SQLite в браузере (sql.js). База целиком живёт в памяти и после каждой
// правки сбрасывается в IndexedDB — это точный аналог crm.db из Mac-версии.

import initSqlJs from 'sql.js'
import type { Database, SqlValue } from 'sql.js'
import { idbGet, idbSet, requestPersistence } from './idb.ts'
import { asset } from './base.ts'

export const DB_KEY = 'crm.db'

let database: Database | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null
let saving: Promise<void> | null = null

export function handle(): Database {
  if (!database) throw new Error('База ещё не открыта — вызовите openDatabase()')
  return database
}

export async function openDatabase(wasmUrl?: string): Promise<Database> {
  if (database) return database
  const SQL = await initSqlJs({
    locateFile: () => wasmUrl ?? asset('sql-wasm.wasm'),
  })
  const saved = await idbGet<Uint8Array>(DB_KEY)
  database = saved && saved.byteLength ? new SQL.Database(saved) : new SQL.Database()
  database.run('PRAGMA foreign_keys = ON')
  void requestPersistence()
  return database
}

/** Заменить базу целиком — восстановление из резервной копии. */
export async function replaceDatabase(bytes: Uint8Array): Promise<void> {
  const SQL = await initSqlJs({
    locateFile: () => asset('sql-wasm.wasm'),
  })
  const next = new SQL.Database(bytes)
  next.run('PRAGMA foreign_keys = ON')
  database?.close()
  database = next
  await flush()
}

export function exportBytes(): Uint8Array {
  return handle().export()
}

/** Отложенная запись на диск: правок много (автосохранение), файл один. */
export function markDirty(): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => { void flush() }, 200)
}

export async function flush(): Promise<void> {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null }
  if (!database) return
  // Сериализация не мгновенная — не даём двум сбросам наложиться друг на друга.
  // Ошибку гасим здесь же: иначе следующий сброс встанет в очередь за
  // отклонённым промисом и запись на диск умрёт до конца сессии.
  const previous = saving ?? Promise.resolve()
  saving = previous.then(async () => {
    if (!database) return
    try {
      await idbSet(DB_KEY, database.export())
    } catch (error) {
      console.error('не удалось сохранить базу:', error)
    }
  })
  await saving
}

// --- тонкие обёртки над sql.js в стиле sqlite3 из Python ---

export function run(sql: string, params: SqlValue[] = []): void {
  // Важно: sql.js проверяет params на истинность, а пустой массив в JS истинен.
  // С ним он идёт через prepare() и выполняет только первый оператор — схема
  // из нескольких CREATE TABLE создалась бы наполовину.
  if (params.length) handle().run(sql, params)
  else handle().run(sql)
}

export function all(sql: string, params: SqlValue[] = []): SqlValue[][] {
  const stmt = handle().prepare(sql)
  try {
    stmt.bind(params)
    const rows: SqlValue[][] = []
    while (stmt.step()) rows.push(stmt.get())
    return rows
  } finally {
    stmt.free()
  }
}

export function one(sql: string, params: SqlValue[] = []): SqlValue[] | null {
  const rows = all(sql, params)
  return rows.length ? rows[0] : null
}

/** Аналог cursor.lastrowid. */
export function lastId(): number {
  const row = one('SELECT last_insert_rowid()')
  return row ? Number(row[0]) : 0
}
