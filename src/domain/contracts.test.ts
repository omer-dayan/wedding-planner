import { describe, expect, it } from 'vitest'
import { formatFileSize, parseStoredContract, splitBase64 } from './contracts.ts'

describe('contracts', () => {
  it('splits a file into pieces that fit a document and joins back to the same data', () => {
    const data = 'A'.repeat(2_000_000)
    const pieces = splitBase64(data)
    expect(pieces.map((piece) => piece.length)).toEqual([900_000, 900_000, 200_000])
    expect(pieces.join('')).toBe(data)
  })

  it('reads stored contract details and drops broken ones', () => {
    expect(parseStoredContract({ id: 'c1', ownerType: 'supplier', ownerId: 's1', name: 'חוזה.pdf', mimeType: 'application/pdf', size: 2048, chunkCount: 1 }))
      .toMatchObject({ ownerType: 'supplier', name: 'חוזה.pdf', kind: 'contract' })
    expect(parseStoredContract({ id: 'c2', kind: 'receipt', ownerType: 'venue', ownerId: 'v1', chunkCount: 1 })?.kind).toBe('receipt')
    expect(parseStoredContract({ id: 'c1', ownerType: 'nope', ownerId: 's1', chunkCount: 1 })).toBeNull()
    expect(formatFileSize(2048)).toBe('2 KB')
    expect(formatFileSize(3 * 1024 * 1024)).toBe('3.0 MB')
  })
})
