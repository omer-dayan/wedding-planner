import { describe, expect, it } from 'vitest'
import { parseStoredGuest } from './validation.ts'

const base = { id: 'g1', fullName: 'דנה כהן', partySize: 2, rsvp: 'pending', side: 'bride' }

describe('parseStoredGuest children', () => {
  it('reads the two age groups', () => {
    const guest = parseStoredGuest({ ...base, childrenSmall: 1, childrenOlder: 2 })
    expect([guest?.childrenSmall, guest?.childrenOlder]).toEqual([1, 2])
  })

  it('moves an old single children total into the older group', () => {
    const guest = parseStoredGuest({ ...base, childCount: 3 })
    expect([guest?.childrenSmall, guest?.childrenOlder]).toEqual([0, 3])
  })
})

describe('attendance', () => {
  it('gives every person in the party a likelihood, starting at maybe', () => {
    expect(parseStoredGuest(base)?.attendance).toEqual(['maybe', 'maybe'])
    expect(parseStoredGuest({ ...base, attendance: ['yes', 'no', 'yes'] })?.attendance).toEqual(['yes', 'no'])
    expect(parseStoredGuest({ ...base, attendance: ['bogus'] })?.attendance).toEqual(['maybe', 'maybe'])
  })

  it('turns an old certain count into that many sure guests', () => {
    expect(parseStoredGuest({ ...base, certainCount: 1 })?.attendance).toEqual(['yes', 'maybe'])
  })
})
