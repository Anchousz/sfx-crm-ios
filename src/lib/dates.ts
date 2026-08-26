// Разбор дат и угадывание единиц — порт частей excel_io.py.

const PATTERNS: Array<[RegExp, (m: RegExpMatchArray) => [number, number, number]]> = [
  // %d.%m.%Y
  [/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/, (m) => [+m[3], +m[2], +m[1]]],
  // %d.%m.%y — Python: 00–68 → 2000-е, 69–99 → 1900-е
  [/^(\d{1,2})\.(\d{1,2})\.(\d{2})$/, (m) => {
    const yy = +m[3]
    return [yy <= 68 ? 2000 + yy : 1900 + yy, +m[2], +m[1]]
  }],
  // %Y-%m-%d
  [/^(\d{4})-(\d{1,2})-(\d{1,2})$/, (m) => [+m[1], +m[2], +m[3]]],
]

/** Дата из подписи дня либо null, если это произвольный текст («освоение»). */
export function parseDate(label: unknown): Date | null {
  const text = String(label ?? '').trim()
  for (const [re, pick] of PATTERNS) {
    const m = text.match(re)
    if (!m) continue
    const [y, mo, d] = pick(m)
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
    const date = new Date(y, mo - 1, d)
    // отсеиваем 31.02 и подобное — Date молча переносит на следующий месяц
    if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) {
      return null
    }
    return date
  }
  return null
}

/** Ключ дня для сопоставления со складом: YYYY-MM-DD в локальном времени. */
export function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function formatDMY(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`
}

const UNIT_HINTS: Array<[string, string]> = [
  ['жидкость', 'л'], ['километраж', 'км'], ['кв.м', 'кв.м'],
  ['погрузка', 'ч'], ['разгрузка', 'ч'],
]

export function guessUnit(name: string): string {
  const low = name.toLowerCase()
  for (const [token, unit] of UNIT_HINTS) {
    if (low.includes(token)) return unit
  }
  return 'шт'
}
