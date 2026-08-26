// Базовый путь приложения. В браузере его подставляет Vite, вне браузера
// (например, в проверочных скриптах на Node) остаётся корень.

const meta = import.meta as ImportMeta & { env?: { BASE_URL?: string } }

export const BASE_URL = meta.env?.BASE_URL ?? '/'

export function asset(path: string): string {
  return BASE_URL + path
}
