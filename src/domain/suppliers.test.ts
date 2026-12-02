import { describe, expect, it } from 'vitest'
import { compareSuppliers, normalizeSupplier, normalizeSupplierTypes, parseStoredSupplier, readSupplierTypes, type Supplier } from './suppliers.ts'

const draft = { name: ' די ג׳יי  רון ', typeId: 't_dj', price: 800_000, status: 'want' as const, phone: '', notes: '' }

describe('suppliers', () => {
  it('cleans a supplier and rejects one with no name or type', () => {
    expect(normalizeSupplier(draft).name).toBe('די ג׳יי רון')
    expect(() => normalizeSupplier({ ...draft, name: ' ' })).toThrow(/supplier-name/)
    expect(() => normalizeSupplier({ ...draft, typeId: '' })).toThrow(/supplier-type/)
    expect(parseStoredSupplier({ id: 's1', ...draft, status: 'bogus' })?.status).toBe('want')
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
