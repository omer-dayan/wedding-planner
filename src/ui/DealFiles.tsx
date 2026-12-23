import { useEffect, useState } from 'react'
import { useAppServices } from '../app/useAppServices.ts'
import type { ContractOwner } from '../data/contractRepository.ts'
import { formatFileSize, type ContractFile } from '../domain/contracts.ts'
import { Dialog } from './Dialog.tsx'
import { messageFrom } from './messageFrom.ts'

type Kind = ContractFile['kind']

const KIND = {
  contract: { icon: '📄', add: 'חוזה', title: 'חוזה' },
  receipt: { icon: '🧾', add: 'אישור תשלום', title: 'אישור תשלום' },
} as const

/**
 * The documents of one payment as a row of chips: signed contracts and payment receipts.
 * Tapping a chip opens the file in a viewer, which also offers saving and, for those who manage, deleting.
 */
export function DealFiles({ owner, show = ['contract', 'receipt'], add = [], manage }: {
  owner: ContractOwner
  show?: readonly Kind[]
  /** Which kinds can be added here. */
  add?: readonly Kind[]
  manage: boolean
}) {
  const app = useAppServices()
  const [files, setFiles] = useState<ContractFile[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [viewing, setViewing] = useState<{ file: ContractFile; url: string } | null>(null)
  const showKey = show.join(',')

  useEffect(() => app.contracts.subscribe(
    (next) => setFiles(next.filter((item) => item.ownerType === owner.type && item.ownerId === owner.id && showKey.split(',').includes(item.kind))),
    () => undefined,
  ), [app.contracts, owner.type, owner.id, showKey])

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

  const adders = manage ? add : []
  if (files.length === 0 && adders.length === 0) return null
  const ordered = files.slice().sort((left, right) => left.kind.localeCompare(right.kind) || left.createdAt.localeCompare(right.createdAt))
  return (
    <div className="deal-files">
      {ordered.map((file) => (
        <button key={file.id} type="button" className={`file-chip file-${file.kind}`} disabled={busy === file.id} onClick={() => void view(file)} title={file.name}>
          <span aria-hidden="true">{KIND[file.kind].icon}</span>
          <span className="file-chip-name">{busy === file.id ? 'פותח…' : file.name}</span>
        </button>
      ))}
      {adders.map((kind) => (
        <label key={kind} className="file-chip file-add">
          <span aria-hidden="true">+</span>
          <span>{busy === `upload:${kind}` ? 'מעלה…' : KIND[kind].add}</span>
          <input
            type="file"
            accept="application/pdf,image/*"
            disabled={busy !== null}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void run(`upload:${kind}`, () => app.contracts.upload(owner, kind, file, app.user?.email ?? ''))
            }}
          />
        </label>
      ))}
      {error && <p className="form-error" role="alert">{error}</p>}
      <Dialog open={viewing !== null} title={viewing ? KIND[viewing.file.kind].title : ''} onClose={() => setViewing(null)}>
        {viewing && (
          <div className="stack-form file-viewer">
            <p className="hint">{viewing.file.name} · {formatFileSize(viewing.file.size)}</p>
            {viewing.file.mimeType.startsWith('image/') ? (
              <img src={viewing.url} alt={viewing.file.name} />
            ) : viewing.file.mimeType === 'application/pdf' ? (
              <iframe src={viewing.url} title={viewing.file.name} />
            ) : null}
            <div className="form-actions">
              {manage && (
                <button type="button" className="btn btn-danger" onClick={() => {
                  const file = viewing.file
                  if (!window.confirm(`למחוק את ${file.name}?`)) return
                  setViewing(null)
                  void run(file.id, () => app.contracts.remove(file))
                }}>מחיקה</button>
              )}
              <a className="btn btn-primary" href={viewing.url} target="_blank" rel="noopener" download={viewing.file.name}>פתיחה או שמירה</a>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  )
}

/** Files picked in a form before the record they belong to exists; they are uploaded once it is saved. */
export function PendingFiles({ files, onChange, label }: { files: File[]; onChange: (files: File[]) => void; label: string }) {
  return (
    <div className="deal-files">
      {files.map((file, index) => (
        <span key={`${file.name}:${index}`} className="file-chip file-receipt">
          <span aria-hidden="true">🧾</span>
          <span className="file-chip-name">{file.name}</span>
          <button type="button" className="file-chip-remove" aria-label={`הסרת ${file.name}`} onClick={() => onChange(files.filter((_, at) => at !== index))}>×</button>
        </span>
      ))}
      <label className="file-chip file-add">
        <span aria-hidden="true">+</span>
        <span>{label}</span>
        <input type="file" accept="application/pdf,image/*" onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) onChange([...files, file])
        }} />
      </label>
    </div>
  )
}
