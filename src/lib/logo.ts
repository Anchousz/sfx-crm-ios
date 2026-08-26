// Логотип для шапки сметы. В Mac-версии это файл logo.png в папке данных —
// на iPhone доступа к папке нет, поэтому картинка лежит в IndexedDB.

import { idbGet, idbSet, idbDelete } from './idb.ts'

const LOGO_KEY = 'logo'

export interface Logo {
  dataUrl: string
  width: number
  height: number
  type: string
}

let cache: Logo | null | undefined

export async function getLogo(): Promise<Logo | null> {
  if (cache !== undefined) return cache
  cache = (await idbGet<Logo>(LOGO_KEY)) ?? null
  return cache
}

export async function setLogo(file: File): Promise<Logo> {
  const dataUrl = await readAsDataUrl(file)
  const { width, height } = await measure(dataUrl)
  const logo: Logo = { dataUrl, width, height, type: file.type || 'image/png' }
  await idbSet(LOGO_KEY, logo)
  cache = logo
  return logo
}

export async function clearLogo(): Promise<void> {
  await idbDelete(LOGO_KEY)
  cache = null
}

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

function measure(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight })
    img.onerror = () => reject(new Error('Не удалось прочитать изображение'))
    img.src = dataUrl
  })
}

/** Расширение для ExcelJS: он принимает только png/jpeg/gif. */
export function logoExtension(logo: Logo): 'png' | 'jpeg' | 'gif' {
  if (logo.type.includes('jpeg') || logo.type.includes('jpg')) return 'jpeg'
  if (logo.type.includes('gif')) return 'gif'
  return 'png'
}
