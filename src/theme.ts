// Палитра и форматирование — порт theme.py.
// Цвета совпадают с Mac-версией один в один.

export const BG = '#0f1014'
export const PANEL = '#17181f'
export const CARD = '#1e2029'
export const CARD_HOVER = '#262936'
export const ACCENT = '#ff6b2c'
export const ACCENT_DIM = '#c94f1c'
export const TEXT = '#ececf1'
export const MUTED = '#8b8d98'
export const GREEN = '#4ade80'
export const RED = '#f87171'
export const BLUE = '#60a5fa'
export const YELLOW = '#fbbf24'

export const STATUSES = ['предварительная', 'финальная', 'оплачена']
export const STATUS_COLORS: Record<string, string> = {
  'предварительная': YELLOW,
  'финальная': BLUE,
  'оплачена': GREEN,
}
export const UNITS = ['шт', 'л', 'км', 'ч', 'смена', 'кв.м', 'кг']

export const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']
export const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

/** Неразрывный пробел: не даём числу переноситься по разрядам. */
const NBSP = ' '

/** Округление «как в Python»: половина — к чётному (f"{v:,.0f}"). */
function roundHalfEven(v: number): number {
  const floor = Math.floor(v)
  const diff = v - floor
  if (diff > 0.5) return floor + 1
  if (diff < 0.5) return floor
  return floor % 2 === 0 ? floor : floor + 1
}

/** f"{v:,.0f}" — сумма без знака валюты. */
export function fmtAmount(v: number): string {
  if (!Number.isFinite(v)) v = 0
  const rounded = roundHalfEven(v)
  const sign = rounded < 0 ? '-' : ''
  const digits = Math.abs(rounded).toFixed(0)
  return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)
}

/** Сумма со знаком рубля — аналог fmt_money из Mac-версии. */
export function fmtMoney(v: number): string {
  return fmtAmount(v) + NBSP + '₽'
}

/** Число без хвостовых нулей — аналог f"{v:g}", но без экспоненты на больших ценах. */
export function fmtQty(v: number): string {
  if (!Number.isFinite(v)) return '0'
  if (Number.isInteger(v) && Math.abs(v) < 1e15) return String(v)
  return String(parseFloat(v.toPrecision(6)))
}

const NUMERIC = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/

/** Мягкий разбор числа из поля ввода: «1 200,5» → 1200.5, мусор → null. */
export function parseNum(text: string | number | null | undefined): number | null {
  if (typeof text === 'number') return Number.isFinite(text) ? text : null
  if (text == null) return null
  const cleaned = String(text).replace(/,/g, '.').replace(/[\s ]/g, '')
  if (!NUMERIC.test(cleaned)) return null
  const value = Number(cleaned)
  return Number.isFinite(value) ? value : null
}
