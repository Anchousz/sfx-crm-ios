// Мини-обёртка над IndexedDB: одно хранилище «ключ → значение».
// Здесь лежит сам файл базы (Uint8Array) и логотип.
//
// Если IndexedDB недоступна (приватный режим Safari, заблокированные данные
// сайта), приложение не падает, а работает на памяти — до перезагрузки.
// Настройки показывают это предупреждением, чтобы данные не потерялись молча.

const DB_NAME = 'sfx-crm'
const STORE = 'kv'
const VERSION = 1

let opening: Promise<IDBDatabase> | null = null
let memoryOnly = typeof indexedDB === 'undefined'
const memory = new Map<string, unknown>()

/** false — хранилище не пережило бы перезапуск, нужны резервные копии. */
export function isPersistent(): boolean {
  return !memoryOnly
}

function open(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION)
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('IndexedDB заблокирована другой вкладкой'))
  })
  return opening
}

/** Один раз проваливаемся в память и больше не дёргаем недоступное хранилище. */
function fallback(error: unknown): void {
  memoryOnly = true
  opening = null
  console.warn('IndexedDB недоступна, работаем без сохранения на диск:', error)
}

export async function idbGet<T>(key: string): Promise<T | undefined> {
  if (memoryOnly) return memory.get(key) as T | undefined
  try {
    const db = await open()
    return await new Promise<T | undefined>((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key)
      req.onsuccess = () => resolve(req.result as T | undefined)
      req.onerror = () => reject(req.error)
    })
  } catch (error) {
    fallback(error)
    return memory.get(key) as T | undefined
  }
}

export async function idbSet(key: string, value: unknown): Promise<void> {
  memory.set(key, value)
  if (memoryOnly) return
  try {
    const db = await open()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(value, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } catch (error) {
    fallback(error)
  }
}

export async function idbDelete(key: string): Promise<void> {
  memory.delete(key)
  if (memoryOnly) return
  try {
    const db = await open()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).delete(key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch (error) {
    fallback(error)
  }
}

/**
 * Просим у Safari «постоянное» хранилище: без него данные PWA могут быть
 * вычищены при нехватке места. Отказ не критичен — просто важнее копии.
 */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false
    if (await navigator.storage.persisted?.()) return true
    return await navigator.storage.persist()
  } catch {
    return false
  }
}
