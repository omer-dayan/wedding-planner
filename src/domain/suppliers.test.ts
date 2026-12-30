import { describe, expect, it } from 'vitest'
import { allSupplierTypes, compareSuppliers, getReadyPrice, NO_GETREADY, normalizeSupplier, normalizeSupplierTypes, parseStoredSupplier, readSupplierTypes, type Supplier } from './suppliers.ts'

const draft = { name: ' די ג׳יי  רון ', typeId: 't_dj', price: 800_000, packages: { base: 0, chuppah: 0, full: 0 }, package: 'base' as const, getReady: NO_GETREADY, deposit: 0, status: 'want' as const, phone: '', notes: '' }

describe('suppliers', () => {
  it('cleans a supplier and rejects one with no name or type', () => {
    expect(normalizeSupplier(draft).name).toBe('די ג׳יי רון')
    expect(() => normalizeSupplier({ ...draft, name: ' ' })).toThrow(/supplier-name/)
    expect(() => normalizeSupplier({ ...draft, typeId: '' })).toThrow(/supplier-type/)
    expect(parseStoredSupplier({ id: 's1', ...draft, status: 'bogus' })?.status).toBe('want')
  })

  it('prices a makeup and hair offer by the package the couple chose', () => {
    const packages = { base: 250_000, chuppah: 320_000, full: 400_000 }
    expect(normalizeSupplier({ ...draft, typeId: 'makeup', packages, package: 'chuppah' })).toMatchObject({ price: 320_000, package: 'chuppah' })
    expect(normalizeSupplier({ ...draft, typeId: 'makeup', packages, package: 'bogus' as never }).price).toBe(250_000)
    expect(normalizeSupplier({ ...draft, packages }).packages).toEqual({ base: 0, chuppah: 0, full: 0 })
    expect(allSupplierTypes([{ id: 't_dj', label: 'דיג׳יי' }]).map((type) => type.label)).toEqual(['איפור ושיער', 'מקום התארגנות', 'דיג׳יי'])
  })

  it('keeps supplier types unique and drops broken stored ones', () => {
    expect(normalizeSupplierTypes([{ id: 't_a', label: 'דיג׳יי' }, { id: 't_a', label: 'שוב' }])).toHaveLength(1)
    expect(readSupplierTypes([{ id: 't_a', label: 'שמלת כלה' }, { nope: true }])).toEqual([{ id: 't_a', label: 'שמלת כלה' }])
  })

  it('lists chosen suppliers first and rejected ones last', () => {
    const make = (name: string, status: Supplier['status']) => ({ ...draft, id: name, name, status, addedByEmail: '', createdAt: '', updatedAt: '' })
    const sorted = [make('ב', 'rejected'), make('א', 'want'), make('ג', 'chosen')].sort(compareSuppliers)
    expect(sorted.map((item) => item.status)).toEqual(['chosen', 'want', 'rejected'])
  })
})

describe('a place to get ready in', () => {
  const offer = { base: 300_000, withStay: 450_000, included: 3, perExtra: 20_000, stay: false, companions: 3 }

  it('prices the place, with or without the stay, plus each companion beyond those included', () => {
    expect(getReadyPrice(offer)).toBe(300_000)
    expect(getReadyPrice({ ...offer, stay: true, companions: 5 })).toBe(490_000)
    expect(getReadyPrice({ ...offer, stay: true, withStay: 0, companions: 1 })).toBe(300_000)
  })

  it('saves the final price as the supplier price, and drops the offer for other types', () => {
    const saved = normalizeSupplier({ ...draft, typeId: 'getready', price: 1, getReady: { ...offer, stay: true, companions: 4 } })
    expect(saved.price).toBe(470_000)
    expect(normalizeSupplier({ ...draft, getReady: offer }).getReady).toEqual(NO_GETREADY)
    expect(() => normalizeSupplier({ ...draft, typeId: 'getready', getReady: { ...offer, companions: 101 } })).toThrow(/supplier-companions/)
    expect(parseStoredSupplier({ id: 's2', ...draft, typeId: 'getready', getReady: { base: 100, stay: true } })?.getReady).toMatchObject({ base: 100, stay: true, withStay: 0 })
  })
})
