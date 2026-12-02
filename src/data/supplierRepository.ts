import { normalizeSupplier, parseStoredSupplier, type Supplier, type SupplierDraft } from '../domain/suppliers.ts'
import { createRecordRepository, localStore, type RecordRepository, type RecordSpec } from './records.ts'
import type { KeyValueStorage } from './storage.ts'

export type SupplierRepository = RecordRepository<Supplier, SupplierDraft, string>

export const supplierSpec: RecordSpec<Supplier, SupplierDraft, string> = {
  normalize: normalizeSupplier,
  author: (email) => ({ addedByEmail: email.trim().toLowerCase() }),
}

export function createLocalSupplierRepository(storage: KeyValueStorage, key = 'wedding-planner.suppliers.v1'): SupplierRepository {
  return createRecordRepository(localStore(storage, key, parseStoredSupplier), supplierSpec)
}
