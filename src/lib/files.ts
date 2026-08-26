// Работа с файлами на iPhone. Диалога «Сохранить как…» в Safari нет,
// поэтому готовый файл уходит в системное меню «Поделиться» (оттуда —
// в «Файлы», почту, Telegram) либо скачивается в «Загрузки».

export interface OutputFile {
  blob: Blob
  filename: string
}

export function canShareFiles(file: OutputFile): boolean {
  if (typeof navigator.canShare !== 'function' || typeof navigator.share !== 'function') {
    return false
  }
  try {
    return navigator.canShare({ files: [toFile(file)] })
  } catch {
    return false
  }
}

function toFile({ blob, filename }: OutputFile): File {
  return new File([blob], filename, { type: blob.type || 'application/octet-stream' })
}

/**
 * Вызывать строго из обработчика нажатия: iOS отдаёт меню «Поделиться»
 * только пока держится «жест пользователя», а генерация файла его съедает.
 * Возвращает false, если пользователь закрыл меню сам.
 */
export async function shareFile(file: OutputFile): Promise<boolean> {
  try {
    await navigator.share({ files: [toFile(file)], title: file.filename })
    return true
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return false
    throw err
  }
}

export function downloadFile({ blob, filename }: OutputFile): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Safari отзывает ссылку слишком рано, если сделать это синхронно.
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/** Выбор файла через системный пикер: «Файлы», iCloud, «Фото». */
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.style.position = 'fixed'
    input.style.left = '-9999px'
    let settled = false
    const finish = (file: File | null) => {
      if (settled) return
      settled = true
      input.remove()
      resolve(file)
    }
    input.addEventListener('change', () => finish(input.files?.[0] ?? null))
    // Отмена пикера в iOS не всегда шлёт событие — подстраховываемся возвратом фокуса.
    window.addEventListener('focus', () => setTimeout(() => finish(null), 1500), { once: true })
    document.body.appendChild(input)
    input.click()
  })
}

/** Имя файла без символов, на которые ругаются файловые системы. */
export function safeFilename(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim() || 'Смета'
}
