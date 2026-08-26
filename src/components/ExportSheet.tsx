// Что делать с готовым файлом. На iPhone «сохранить как…» не существует:
// файл уходит либо в системное меню «Поделиться», либо в «Загрузки».
// Кнопки живут в отдельном листе не для красоты — iOS отдаёт меню «Поделиться»
// только по свежему нажатию, а генерация xlsx/pdf это разрешение съедает.

import { useState } from 'react'
import { Sheet } from './Sheet.tsx'
import { canShareFiles, downloadFile, shareFile } from '../lib/files.ts'
import type { OutputFile } from '../lib/files.ts'

export function ExportSheet({ file, onClose }: { file: OutputFile; onClose: () => void }) {
  const [error, setError] = useState('')
  const shareable = canShareFiles(file)

  const share = async () => {
    try {
      const ok = await shareFile(file)
      if (ok) onClose()
    } catch {
      setError('Не удалось открыть меню «Поделиться» — попробуйте «Скачать».')
    }
  }

  const download = () => {
    downloadFile(file)
    onClose()
  }

  return (
    <Sheet
      title="Файл готов"
      onClose={onClose}
      footer={(
        <div className="stack">
          {shareable && (
            <button className="btn btn--primary btn--block" onClick={share}>
              Поделиться / сохранить в «Файлы»
            </button>
          )}
          <button
            className={`btn btn--block${shareable ? '' : ' btn--primary'}`}
            onClick={download}
          >
            Скачать в «Загрузки»
          </button>
        </div>
      )}
    >
      <p className="muted" style={{ margin: '0 0 8px' }}>{file.filename}</p>
      <p className="muted small" style={{ margin: 0 }}>
        {shareable
          ? 'В меню «Поделиться» выберите «Сохранить в Файлы», чтобы положить смету в iCloud или на телефон.'
          : 'Файл попадёт в «Загрузки» — их видно в приложении «Файлы».'}
      </p>
      {error && <p className="red small" style={{ marginTop: 10 }}>{error}</p>}
    </Sheet>
  )
}
