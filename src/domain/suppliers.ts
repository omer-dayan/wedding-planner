import { ValidationError } from './errors.ts'

export const SUPPLIER_STATUSES = [
  { id: 'want', label: 'רוצים לראות' },
  { id: 'scheduled', label: 'קבענו פגישה' },
  { id: 'liked', label: 'אהבנו' },
  { id: 'rejected', label: 'פסלנו' },
  { id: 'chosen', label: 'בחרנו' },
] as const

export type SupplierStatusId = (typeof SUPPLIER_STATUSES)[number]['id']

/** A kind of supplier the couple is looking for, such as a DJ or a wedding dress. */
export interface SupplierType {
  id: string
  label: string
}

/** Supplier types every wedding has; they cannot be renamed or deleted. */
export const BUILT_IN_SUPPLIER_TYPES: readonly SupplierType[] = [{ id: 'makeup', label: 'איפור ושיער' }]

export const MAKEUP_TYPE = 'makeup'

/** Makeup and hair offers come in three packages. */
export const MAKEUP_PACKAGES = [
  { id: 'base', label: 'מחיר בסיס' },
  { id: 'chuppah', label: 'ליווי עד החופה' },
  { id: 'full', label: 'ליווי מלא' },
] as const

export type MakeupPackageId = (typeof MAKEUP_PACKAGES)[number]['id']

/** Package prices in agorot; 0 means the offer has no such package. */
export type PackagePrices = Record<MakeupPackageId, number>

export const NO_PACKAGES: PackagePrices = { base: 0, chuppah: 0, full: 0 }

/** The built-in types first, then the couple's own. */
export function allSupplierTypes(stored: readonly SupplierType[]): SupplierType[] {
  return [...BUILT_IN_SUPPLIER_TYPES, ...stored.filter((type) => !BUILT_IN_SUPPLIER_TYPES.some((builtIn) => builtIn.id === type.id))]
}

export function isPackage(value: unknown): value is MakeupPackageId {
  return MAKEUP_PACKAGES.some((item) => item.id === value)
}

export function packageLabel(id: MakeupPackageId): string {
  return MAKEUP_PACKAGES.find((item) => item.id === id)?.label ?? 'מחיר בסיס'
}

export interface SupplierDraft {
  name: string
  typeId: string
  /** Quoted price in agorot; 0 when there is no quote yet. For makeup, the price of the chosen package. */
  price: number
  /** Makeup and hair only: the offer's price for each package. */
  packages: PackagePrices
  /** Makeup and hair only: the package the couple is going with. */
  package: MakeupPackageId
  /** Paid so far to this supplier, in agorot. */
  deposit: number
  status: SupplierStatusId
  phone: string
  notes: string
}

export interface Supplier extends SupplierDraft {
  id: string
  addedByEmail: string
  createdAt: string
  updatedAt: string
}

const ID = /^[A-Za-z0-9_-]{1,80}$/

export function isSupplierStatus(value: unknown): value is SupplierStatusId {
  return SUPPLIER_STATUSES.some((status) => status.id === value)
}

export function supplierStatusLabel(status: SupplierStatusId): string {
  return SUPPLIER_STATUSES.find((item) => item.id === status)?.label ?? 'רוצים לראות'
}

export function createSupplierType(label: string): SupplierType {
  return { id: `t_${crypto.randomUUID()}`, label: label.trim().replace(/\s+/g, ' ') }
}

export function normalizeSupplierTypes(types: readonly SupplierType[]): SupplierType[] {
  const seen = new Set<string>()
  const next: SupplierType[] = []
  for (const type of types) {
    const label = type.label.trim().replace(/\s+/g, ' ')
    if (!label || label.length > 40) throw new ValidationError(['supplier-type'])
    if (!ID.test(type.id) || seen.has(type.id)) continue
    seen.add(type.id)
    next.push({ id: type.id, label })
  }
  if (next.length > 40) throw new ValidationError(['supplier-type'])
  return next
}

export function readSupplierTypes(value: unknown): SupplierType[] {
  if (!Array.isArray(value)) return []
  try {
    return normalizeSupplierTypes(value.filter((entry): entry is SupplierType => (
      !!entry && typeof entry === 'object' && typeof entry.id === 'string' && typeof entry.label === 'string'
    )))
  } catch {
    return []
  }
}

export function normalizeSupplier(input: SupplierDraft): SupplierDraft {
  const name = input.name.trim().replace(/\s+/g, ' ')
  const phone = input.phone.trim()
  const notes = input.notes.trim()
  const errors: string[] = []
  if (!name || name.length > 120) errors.push('supplier-name')
  if (!ID.test(input.typeId)) errors.push('supplier-type')
  if (!Number.isInteger(input.price) || input.price < 0 || input.price > 1_000_000_000) errors.push('supplier-price')
  if (!isSupplierStatus(input.status)) errors.push('supplier-status')
  if (!Number.isInteger(input.deposit) || input.deposit < 0 || input.deposit > 1_000_000_000) errors.push('supplier-price')
  if (phone.length > 40) errors.push('phone-length')
  if (notes.length > 2000) errors.push('notes-length')
  const makeup = input.typeId === MAKEUP_TYPE
  const packages = makeup ? { ...NO_PACKAGES, ...input.packages } : { ...NO_PACKAGES }
  if (makeup && Object.values(packages).some((value) => !Number.isInteger(value) || value < 0 || value > 1_000_000_000)) errors.push('supplier-price')
  const chosen = makeup && isPackage(input.package) ? input.package : 'base'
  if (errors.length > 0) throw new ValidationError([...new Set(errors)])
  return { name, typeId: input.typeId, price: makeup ? packages[chosen] : input.price, packages, package: chosen, deposit: input.deposit, status: input.status, phone, notes }
}

export function parseStoredSupplier(value: unknown): Supplier | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string' || !record.id) return null
  const text = (field: unknown) => (typeof field === 'string' ? field : '')
  try {
    const draft = normalizeSupplier({
      name: text(record.name),
      typeId: text(record.typeId),
      price: typeof record.price === 'number' ? record.price : 0,
      packages: storedPackages(record.packages),
      package: isPackage(record.package) ? record.package : 'base',
      deposit: typeof record.deposit === 'number' ? record.deposit : 0,
      status: isSupplierStatus(record.status) ? record.status : 'want',
      phone: text(record.phone),
      notes: text(record.notes),
    })
    return {
      id: record.id,
      ...draft,
      addedByEmail: text(record.addedByEmail),
      createdAt: text(record.createdAt) || new Date(0).toISOString(),
      updatedAt: text(record.updatedAt) || new Date(0).toISOString(),
    }
  } catch {
    return null
  }
}

function storedPackages(value: unknown): PackagePrices {
  const record = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const read = (field: unknown) => (typeof field === 'number' && Number.isInteger(field) && field >= 0 ? field : 0)
  return { base: read(record.base), chuppah: read(record.chuppah), full: read(record.full) }
}

const ORDER: Record<SupplierStatusId, number> = { chosen: 0, liked: 1, scheduled: 2, want: 3, rejected: 4 }

/** Chosen first, rejected last, then by name. */
export function compareSuppliers(left: Supplier, right: Supplier): number {
  return ORDER[left.status] - ORDER[right.status] || left.name.localeCompare(right.name, 'he')
}
