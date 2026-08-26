// Базовый путь приложения: /sfx-crm-ios/ на GitHub Pages, / в разработке.
//
// Обращение обязано выглядеть буквально как import.meta.env.BASE_URL: Vite
// подставляет значение текстовой заменой по этому шаблону. Стоит вынести
// import.meta в переменную (`const meta = import.meta; meta.env?.BASE_URL`) —
// замена молча не срабатывает, в собранном виде получается undefined, и
// приложение идёт искать wasm и шрифты в корне домена. Собранный бандл
// проверяется на это в verify/build-check.mjs.
let base = '/'
try {
  base = import.meta.env.BASE_URL || '/'
} catch {
  // вне сборки Vite (проверочные скрипты на Node) import.meta.env не существует
}

export const BASE_URL = base

export function asset(path: string): string {
  return BASE_URL + path
}
