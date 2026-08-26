// Нижняя панель вкладок — замена боковой навигации из app.py.

export type TabKey = 'estimate' | 'projects' | 'calendar' | 'catalog' | 'settings'

export const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'estimate', label: 'Смета' },
  { key: 'projects', label: 'Проекты' },
  { key: 'calendar', label: 'Календарь' },
  { key: 'catalog', label: 'Каталог' },
  { key: 'settings', label: 'Настройки' },
]

const PATHS: Record<TabKey, string> = {
  estimate: 'M6 3h9l5 5v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm8 1v5h5M8.5 13h7M8.5 17h4',
  projects: 'M3 7a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7Z',
  calendar: 'M4 6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6Zm0 4h16M8 3v4m8-4v4',
  catalog: 'M4 5h16M4 12h16M4 19h16M7 5v0m0 7v0m0 7v0',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8.4-3a8.4 8.4 0 0 0-.15-1.5l2-1.55-2-3.46-2.36.95a8.4 8.4 0 0 0-2.6-1.5L14.9 2h-4l-.4 2.44a8.4 8.4 0 0 0-2.6 1.5L5.55 5 3.6 8.45l1.99 1.55a8.4 8.4 0 0 0 0 3l-2 1.55 2 3.46 2.36-.95a8.4 8.4 0 0 0 2.6 1.5l.4 2.44h4l.4-2.44a8.4 8.4 0 0 0 2.6-1.5l2.36.95 2-3.46-2-1.55c.1-.49.15-.99.15-1.5Z',
}

export function TabBar({ active, onSelect }: { active: TabKey; onSelect: (key: TabKey) => void }) {
  return (
    <nav className="tabbar">
      {TABS.map((tab) => (
        <button
          key={tab.key}
          className={`tabbar__item${active === tab.key ? ' tabbar__item--active' : ''}`}
          onClick={() => onSelect(tab.key)}
        >
          <svg className="tabbar__icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d={PATHS[tab.key]}
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>{tab.label}</span>
        </button>
      ))}
    </nav>
  )
}
