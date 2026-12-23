import { collection, doc, getDocs, onSnapshot, query, where, writeBatch, type Firestore } from 'firebase/firestore'
import { MAX_CONTRACT_BYTES, parseStoredContract, splitBase64, type ContractFile } from '../domain/contracts.ts'
import { DomainError } from '../domain/errors.ts'
import { createLocalList } from './records.ts'
import type { KeyValueStorage } from './storage.ts'

export interface ContractOwner {
  type: ContractFile['ownerType']
  id: string
}

export interface ContractRepository {
  subscribe(listener: (contracts: ContractFile[]) => void, onError?: (error: unknown) => void): () => void
  upload(owner: ContractOwner, kind: ContractFile['kind'], file: File, addedByEmail: string): Promise<void>
  /** The file's bytes, to open or download. */
  open(contract: ContractFile): Promise<Blob>
  remove(contract: ContractFile): Promise<void>
  /** Every file kept for one owner, e.g. when the expense is deleted. */
  removeFor(owner: ContractOwner): Promise<void>
}

async function readBase64(file: File): Promise<string> {
  if (file.size > MAX_CONTRACT_BYTES) throw new DomainError('contract-too-large')
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new DomainError('contract-read'))
    reader.readAsDataURL(file)
  })
  return url.slice(url.indexOf(',') + 1)
}

function toBlob(base64: string, mimeType: string): Blob {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
  return new Blob([bytes], { type: mimeType })
}

function details(owner: ContractOwner, kind: ContractFile['kind'], file: File, chunkCount: number, addedByEmail: string) {
  return {
    kind,
    ownerType: owner.type,
    ownerId: owner.id,
    name: file.name.slice(0, 200) || 'חוזה',
    mimeType: (file.type || 'application/octet-stream').slice(0, 100),
    size: file.size,
    chunkCount,
    addedByEmail: addedByEmail.trim().toLowerCase(),
    createdAt: new Date().toISOString(),
  }
}

/**
 * Contracts in Firestore: the details in weddings/{id}/contracts and the file, as base64 pieces,
 * in a chunks subcollection under it. The details are written last, so a listed contract is complete.
 */
export function createFirestoreContractRepository(db: Firestore, weddingId: string): ContractRepository {
  const contracts = collection(db, 'weddings', weddingId, 'contracts')
  return {
    subscribe(listener, onError) {
      return onSnapshot(contracts, (snapshot) => {
        listener(snapshot.docs.flatMap((entry) => parseStoredContract({ ...entry.data(), id: entry.id }) ?? []))
      }, (error) => onError?.(error))
    },
    async upload(owner, kind, file, addedByEmail) {
      const pieces = splitBase64(await readBase64(file))
      const ref = doc(contracts)
      // A write batch carries at most about 10 MB, so the pieces go in groups.
      for (let index = 0; index < pieces.length; index += 8) {
        const batch = writeBatch(db)
        pieces.slice(index, index + 8).forEach((data, offset) => batch.set(doc(ref, 'chunks', String(index + offset)), { index: index + offset, data }))
        await batch.commit()
      }
      const batch = writeBatch(db)
      batch.set(ref, details(owner, kind, file, pieces.length, addedByEmail))
      await batch.commit()
    },
    async open(contract) {
      const snapshot = await getDocs(collection(contracts, contract.id, 'chunks'))
      const pieces = snapshot.docs.map((entry) => entry.data()).sort((a, b) => Number(a.index) - Number(b.index))
      return toBlob(pieces.map((piece) => String(piece.data)).join(''), contract.mimeType)
    },
    async remove(contract) {
      const ref = doc(contracts, contract.id)
      const batch = writeBatch(db)
      batch.delete(ref)
      for (let index = 0; index < contract.chunkCount; index += 1) batch.delete(doc(ref, 'chunks', String(index)))
      await batch.commit()
    },
    async removeFor(owner) {
      const snapshot = await getDocs(query(contracts, where('ownerType', '==', owner.type), where('ownerId', '==', owner.id)))
      for (const entry of snapshot.docs) {
        const contract = parseStoredContract({ ...entry.data(), id: entry.id })
        if (contract) await this.remove(contract)
      }
    },
  }
}

/** Local mode keeps the file in browser storage, which holds only a few MB in total. */
export function createLocalContractRepository(storage: KeyValueStorage, key = 'wedding-planner.contracts.v1'): ContractRepository {
  const list = createLocalList(storage, key, parseStoredContract)
  const fileKey = (id: string) => `${key}.${id}`
  return {
    subscribe: list.subscribe,
    async upload(owner, kind, file, addedByEmail) {
      const data = await readBase64(file)
      const contract = { id: crypto.randomUUID(), ...details(owner, kind, file, 1, addedByEmail) }
      try {
        storage.setItem(fileKey(contract.id), data)
      } catch {
        throw new DomainError('storage-full')
      }
      list.save([...list.items(), contract])
    },
    async open(contract) {
      return toBlob(storage.getItem(fileKey(contract.id)) ?? '', contract.mimeType)
    },
    async remove(contract) {
      storage.removeItem(fileKey(contract.id))
      list.save(list.items().filter((item) => item.id !== contract.id))
    },
    async removeFor(owner) {
      const mine = list.items().filter((item) => item.ownerType === owner.type && item.ownerId === owner.id)
      mine.forEach((item) => storage.removeItem(fileKey(item.id)))
      list.save(list.items().filter((item) => !mine.includes(item)))
    },
  }
}
