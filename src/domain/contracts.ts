/**
 * A file kept for a payment: the signed contract of a closed deal (venue or chosen supplier),
 * or a receipt proving a deposit or an expense was paid.
 * The file itself is stored separately in pieces.
 */
export interface ContractFile {
  id: string
  kind: 'contract' | 'receipt'
  ownerType: 'venue' | 'supplier' | 'expense'
  ownerId: string
  name: string
  mimeType: string
  /** Bytes. */
  size: number
  chunkCount: number
  addedByEmail: string
  createdAt: string
}

export const MAX_CONTRACT_BYTES = 10 * 1024 * 1024
/** Base64 characters per stored piece; a Firestore document holds up to about 1 MB. */
export const CONTRACT_CHUNK_CHARS = 900_000

export function parseStoredContract(value: unknown): ContractFile | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const text = (field: unknown) => (typeof field === 'string' ? field : '')
  const ownerType = record.ownerType === 'venue' || record.ownerType === 'supplier' || record.ownerType === 'expense' ? record.ownerType : null
  const chunkCount = typeof record.chunkCount === 'number' && Number.isInteger(record.chunkCount) ? record.chunkCount : 0
  if (typeof record.id !== 'string' || !record.id || !ownerType || !text(record.ownerId) || chunkCount < 1) return null
  return {
    id: record.id,
    kind: record.kind === 'receipt' ? 'receipt' : 'contract',
    ownerType,
    ownerId: text(record.ownerId),
    name: text(record.name) || 'חוזה',
    mimeType: text(record.mimeType) || 'application/octet-stream',
    size: typeof record.size === 'number' ? record.size : 0,
    chunkCount,
    addedByEmail: text(record.addedByEmail),
    createdAt: text(record.createdAt),
  }
}

export function splitBase64(data: string, size = CONTRACT_CHUNK_CHARS): string[] {
  const chunks: string[] = []
  for (let index = 0; index < data.length; index += size) chunks.push(data.slice(index, index + size))
  return chunks.length > 0 ? chunks : ['']
}

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}
