import { useEffect, useState } from 'react'
import { useAppServices } from '../app/useAppServices.ts'
import type { ContractOwner } from '../data/contractRepository.ts'
import { formatFileSize, type ContractFile } from '../domain/contracts.ts'
import { Dialog } from './Dialog.tsx'
import { messageFrom } from './messageFrom.ts'

const WORDING = {
  contract: { first: '📎 העלאת חוזה חתום', more: '+ עוד קובץ לחוזה', title: 'חוזה' },
  receipt: { first: '🧾 העלאת אישור תשלום', more: '+ עוד אישור', title: 'אישור תשלום' },
} as const

/** The files of one closed deal, of one kind (signed contract or deposit receipt): view them, add another, or remove one. */
export function ContractFiles({ owner, manage }: { owner: ContractOwner; manage: boolean }) {
  const app = useAppServices()
  const [files, setFiles] = useState<ContractFile[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [viewing, setViewing] = useState<{ file: ContractFile; url: string } | null>(null)
  const words = WORDING[owner.kind]

  useEffect(() => app.contracts.subscribe(
    (next) => setFiles(next.filter((item) => item.ownerType === owner.type && item.ownerId === owner.id && item.kind === owner.kind)),
    () => undefined,
  ), [app.contracts, owner.type, owner.id, owner.kind])

  useEffect(() => () => {
    if (viewing) URL.revokeObjectURL(viewing.url)
  }, [viewing])

  async function run(label: string, action: () => Promise<void>) {
    setBusy(label)
    setError(null)
    try {
      await action()
    } catch (failure) {
      setError(messageFrom(failure))
    } finally {
      setBusy(null)
    }
  }

  // Phones block opening a new window after a download, so the file is shown here with a link to open or save it.
  const view = (file: ContractFile) => run(file.id, async () => {
    setViewing({ file, url: URL.createObjectURL(await app.contracts.open(file)) })
  })

  if (!manage && files.length === 0) return null
  return (
    <div className="contract-files">
      {files.map((file) => (
        <div key={file.id} className="contract-file">
          <button type="button" className="text-button" disabled={busy === file.id} onClick={() => void view(file)}>
            {owner.kind === 'receipt' ? '🧾' : '📎'} {busy === file.id ? 'פותח…' : file.name}
          </button>
          <span className="contract-size">{formatFileSize(file.size)}</span>
          {manage && (
            <button type="button" className="text-button contract-remove" aria-label={`מחיקת ${file.name}`}
              onClick={() => { if (window.confirm(`למחוק את ${file.name}?`)) void run(file.id, () => app.contracts.remove(file)) }}>
              ×
            </button>
          )}
        </div>
      ))}
      {manage && (
        <label className="contract-upload text-button">
          {busy === 'upload' ? 'מעלה…' : files.length === 0 ? words.first : words.more}
          <input
            type="file"
            accept="application/pdf,image/*"
            disabled={busy !== null}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void run('upload', () => app.contracts.upload(owner, file, app.user?.email ?? ''))
            }}
          />
        </label>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <Dialog open={viewing !== null} title={viewing ? `${words.title}: ${viewing.file.name}` : words.title} onClose={() => setViewing(null)}>
        {viewing && (
          <div className="stack-form contract-viewer">
            {viewing.file.mimeType.startsWith('image/') ? (
              <img src={viewing.url} alt={viewing.file.name} />
            ) : viewing.file.mimeType === 'application/pdf' ? (
              <iframe src={viewing.url} title={viewing.file.name} />
            ) : null}
            <div className="form-actions">
              <a className="btn btn-primary" href={viewing.url} target="_blank" rel="noopener" download={viewing.file.name}>פתיחה או שמירה</a>
              <button type="button" className="btn btn-ghost" onClick={() => setViewing(null)}>סגירה</button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  )
}
