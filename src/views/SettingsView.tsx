// Экран «Настройки» — порт SettingsView из views.py.
// Добавлены логотип и резервные копии: на Маке это были файлы logo.png и
// crm.db в папке данных, а на iPhone доступа к папке нет.

import { useEffect, useState } from 'react'
import * as db from '../lib/db.ts'
import { useUi } from '../components/ui.tsx'
import { ExportSheet } from '../components/ExportSheet.tsx'
import { clearLogo, getLogo, setLogo } from '../lib/logo.ts'
import type { Logo } from '../lib/logo.ts'
import { backupFilename, exportBackup, importBackup } from '../lib/backup.ts'
import { pickFile } from '../lib/files.ts'
import type { OutputFile } from '../lib/files.ts'

const FIELDS: Array<[string, string]> = [
  ['company_name', 'Название компании (в шапке сметы)'],
  ['company_phone', 'Телефон'],
  ['company_email', 'E-mail'],
  ['company_extra', 'Дополнительно (реквизиты, сайт)'],
]

export function SettingsView({ active, onRestored }: { active: boolean; onRestored: () => void }) {
  const ui = useUi()
  const [values, setValues] = useState<db.Settings>(() => db.getSettings())
  const [logo, setLogoState] = useState<Logo | null>(null)
  const [saved, setSaved] = useState('')
  const [output, setOutput] = useState<OutputFile | null>(null)
  const [busy, setBusy] = useState('')

  useEffect(() => {
    if (!active) return
    setValues(db.getSettings())
    void getLogo().then(setLogoState)
  }, [active])

  const save = () => {
    for (const [key] of FIELDS) db.setSetting(key, (values[key] ?? '').trim())
    setSaved('сохранено ✓')
    window.setTimeout(() => setSaved(''), 2500)
  }

  const uploadLogo = async () => {
    const file = await pickFile('image/png,image/jpeg,image/gif')
    if (!file) return
    try {
      setLogoState(await setLogo(file))
      ui.toast('логотип обновлён')
    } catch (error) {
      await ui.alert('Логотип', describe(error))
    }
  }

  const removeLogo = async () => {
    if (!await ui.confirm('Логотип', 'Убрать логотип из шапки сметы?', 'Убрать')) return
    await clearLogo()
    setLogoState(null)
  }

  const backup = async () => {
    setBusy('backup')
    try {
      setOutput({ blob: await exportBackup(), filename: backupFilename() })
    } catch (error) {
      await ui.alert('Резервная копия', describe(error))
    } finally {
      setBusy('')
    }
  }

  const restore = async () => {
    const file = await pickFile('.db,.sqlite,application/vnd.sqlite3,application/octet-stream')
    if (!file) return
    const confirmed = await ui.confirm(
      'Восстановление',
      `Заменить все данные содержимым файла «${file.name}»?\n\n` +
      'Текущий каталог, комплекты и проекты будут стёрты.',
      'Восстановить',
    )
    if (!confirmed) return
    setBusy('restore')
    try {
      await importBackup(file)
      setValues(db.getSettings())
      onRestored()
      await ui.alert('Восстановление', 'Данные восстановлены.')
    } catch (error) {
      await ui.alert('Восстановление', describe(error))
    } finally {
      setBusy('')
    }
  }

  return (
    <>
      <div className="view__head">
        <h1 className="view__title">Настройки</h1>
      </div>

      <div className="view__scroll">
        <div className="panel">
          <div className="bold">Реквизиты для Excel и PDF</div>
          {FIELDS.map(([key, label]) => (
            <label key={key} style={{ display: 'block', marginTop: 12 }}>
              <span className="field-label">{label}</span>
              <input
                value={values[key] ?? ''}
                onChange={(event) => setValues({ ...values, [key]: event.target.value })}
              />
            </label>
          ))}
          <button className="btn btn--primary btn--block" style={{ marginTop: 16 }} onClick={save}>
            Сохранить
          </button>
          {saved && <div className="green small" style={{ marginTop: 8 }}>{saved}</div>}
        </div>

        <div className="panel" style={{ marginTop: 12 }}>
          <div className="bold">Логотип</div>
          <p className="muted small" style={{ marginTop: 4 }}>
            Появляется в шапке сметы в Excel и PDF.
          </p>
          {logo && (
            <img
              src={logo.dataUrl}
              alt="Логотип"
              style={{ maxHeight: 60, maxWidth: '100%', marginTop: 10, borderRadius: 6 }}
            />
          )}
          <div className="btn-row" style={{ marginTop: 12 }}>
            <button className="btn btn--small grow" onClick={() => void uploadLogo()}>
              {logo ? 'Заменить' : 'Загрузить'}
            </button>
            {logo && (
              <button className="btn btn--small btn--danger" onClick={() => void removeLogo()}>
                Убрать
              </button>
            )}
          </div>
        </div>

        <div className="panel" style={{ marginTop: 12 }}>
          <div className="bold">Резервная копия</div>
          <p className="muted small" style={{ marginTop: 4 }}>
            Все данные хранятся только в этом телефоне и никуда не отправляются.
            Если удалить иконку приложения с экрана «Домой», iOS сотрёт и базу —
            поэтому копию стоит делать после каждой крупной правки каталога.
          </p>
          <div className="btn-row" style={{ marginTop: 12 }}>
            <button
              className="btn btn--small grow"
              disabled={busy === 'backup'}
              onClick={() => void backup()}
            >
              {busy === 'backup' ? 'Готовлю…' : 'Выгрузить crm.db'}
            </button>
            <button
              className="btn btn--small btn--danger"
              disabled={busy === 'restore'}
              onClick={() => void restore()}
            >
              {busy === 'restore' ? 'Читаю…' : 'Восстановить'}
            </button>
          </div>
        </div>

        <p className="muted tiny" style={{ marginTop: 16, textAlign: 'center' }}>
          SFX CRM 3.1 · by bisquare
        </p>
      </div>

      {output && <ExportSheet file={output} onClose={() => setOutput(null)} />}
    </>
  )
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
