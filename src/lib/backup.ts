// Резервная копия базы. На iPhone данные PWA живут ровно столько, сколько
// живёт иконка на экране «Домой»: удалили иконку — Safari стирает хранилище.
// Поэтому выгрузка crm.db здесь не «приятное дополнение», а необходимость.

import { exportBytes, replaceDatabase, flush } from './sqlite.ts'
import { initDb } from './db.ts'

// "SQLite format 3\0" — первые 16 байт любого файла SQLite.
const MAGIC = [
  0x53, 0x51, 0x4c, 0x69, 0x74, 0x65, 0x20, 0x66,
  0x6f, 0x72, 0x6d, 0x61, 0x74, 0x20, 0x33, 0x00,
]

export function backupFilename(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `SFX CRM ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.db`
}

export async function exportBackup(): Promise<Blob> {
  await flush()
  const bytes = exportBytes()
  // копируем в обычный буфер: Blob не принимает view поверх памяти wasm
  const copy = new Uint8Array(bytes.length)
  copy.set(bytes)
  return new Blob([copy], { type: 'application/vnd.sqlite3' })
}

function looksLikeSqlite(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < MAGIC.length) return false
  const head = new Uint8Array(buffer, 0, MAGIC.length)
  return MAGIC.every((byte, i) => head[i] === byte)
}

/** Восстановление из .db. Бросает исключение, если файл не похож на базу. */
export async function importBackup(file: File): Promise<void> {
  const buffer = await file.arrayBuffer()
  if (!looksLikeSqlite(buffer)) {
    throw new Error('Это не файл базы SFX CRM — ожидался crm.db.')
  }
  await replaceDatabase(new Uint8Array(buffer))
  initDb() // на случай, если копия сделана более старой версией
  await flush()
}
