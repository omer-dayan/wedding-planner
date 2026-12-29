import { describe, expect, it } from 'vitest'
import { normalizeDraft, parseStoredGuest } from './validation.ts'
import { makeDraft } from './makeGuest.ts'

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

describe('who drinks', () => {
  it('counts drinkers from the per-person list and keeps it as long as the party', () => {
    const draft = normalizeDraft(makeDraft({ partySize: 3, drinks: [true, false, true, true], drinkerCount: 0 }))
    expect(draft.drinks).toEqual([true, false, true])
    expect(draft.drinkerCount).toBe(2)
  })

  it('turns an old saved count into the first people drinking', () => {
    const guest = parseStoredGuest({ id: 'g1', fullName: 'דנה', phone: '', group: '', notes: '', partySize: 3, drinkerCount: 2, partySizeAssumed: false, rsvp: 'pending' })
    expect(guest?.drinks).toEqual([true, true, false])
    expect(guest?.drinkerCount).toBe(2)
  })
})
