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
export const BUILT_IN_SUPPLIER_TYPES: readonly SupplierType[] = [
  { id: 'makeup', label: 'איפור ושיער' },
  { id: 'getready', label: 'מקום התארגנות' },
]

export const MAKEUP_TYPE = 'makeup'
export const GETREADY_TYPE = 'getready'

/**
 * A place to get ready in: a price, a price with an overnight stay, how many companions the price includes,
 * and what each companion beyond them costs. Once chosen, whether they stay and how many companions actually come.
 * Amounts are agorot.
 */
export interface GetReadyOffer {
  base: number
  withStay: number
  included: number
  perExtra: number
  stay: boolean
  companions: number
}

export const NO_GETREADY: GetReadyOffer = { base: 0, withStay: 0, included: 0, perExtra: 0, stay: false, companions: 0 }

/** The final price: with or without the stay, plus every companion beyond those included. */
export function getReadyPrice(offer: GetReadyOffer): number {
  const place = offer.stay && offer.withStay > 0 ? offer.withStay : offer.base
  return place + Math.max(0, offer.companions - offer.included) * offer.perExtra
}

/** "עם לינה · 5 מלוות (2 נוספות)" */
export function getReadyLabel(offer: GetReadyOffer): string {
  const extra = Math.max(0, offer.companions - offer.included)
  const companions = offer.companions > 0 ? ` · ${offer.companions} מלוות${extra > 0 ? ` (${extra} נוספות)` : ''}` : ''
  return `${offer.stay && offer.withStay > 0 ? 'עם לינה' : 'בלי לינה'}${companions}`
}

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
  /** A place to get ready in only: its offer and what was chosen. */
  getReady: GetReadyOffer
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
  const place = input.typeId === GETREADY_TYPE
  const getReady = place ? { ...NO_GETREADY, ...input.getReady, stay: input.getReady?.stay === true } : { ...NO_GETREADY }
  if (place && [getReady.base, getReady.withStay, getReady.perExtra].some((value) => !Number.isInteger(value) || value < 0 || value > 1_000_000_000)) errors.push('supplier-price')
  if (place && [getReady.included, getReady.companions].some((value) => !Number.isInteger(value) || value < 0 || value > 100)) errors.push('supplier-companions')
  if (errors.length > 0) throw new ValidationError([...new Set(errors)])
  const finalPrice = makeup ? packages[chosen] : place ? getReadyPrice(getReady) : input.price
  return { name, typeId: input.typeId, price: finalPrice, packages, package: chosen, getReady, deposit: input.deposit, status: input.status, phone, notes }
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
      getReady: storedGetReady(record.getReady),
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

function storedGetReady(value: unknown): GetReadyOffer {
  const record = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const read = (field: unknown) => (typeof field === 'number' && Number.isInteger(field) && field >= 0 ? field : 0)
  return {
    base: read(record.base),
    withStay: read(record.withStay),
    included: Math.min(100, read(record.included)),
    perExtra: read(record.perExtra),
    stay: record.stay === true,
    companions: Math.min(100, read(record.companions)),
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
