import { describe, expect, it } from 'vitest'
import { normalizeSimulation, paidExtras, parseStoredSimulation, simulate, type SimulationDraft } from './simulations.ts'
import type { Venue } from './venues.ts'
import type { VenueQuestion } from './venueQuestions.ts'

const base: SimulationDraft = { name: 'תרחיש א', source: 'manual', venueId: '', offerId: '', perHead: 40000, guests: 300, committed: 0, expectedGift: 0, extras: [] }

describe('simulations', () => {
  it('adds the venue and the extras, and divides the total by the guests rounded up', () => {
    const result = simulate({ ...base, extras: [{ id: 'x_dj', label: 'דיג׳יי', amount: 1_000_000 }] }, [], [])
    expect(result.venueTotal).toBe(12_000_000)
    expect(result.total).toBe(13_000_000)
    expect(result.perGuestToCover).toBe(434)
    expect(result.balance).toBeNull()
    expect(simulate({ ...base, expectedGift: 45000 }, [], []).balance).toBe(1_500_000)
    expect(simulate({ ...base, expectedGift: 35000 }, [], []).balance).toBe(-1_500_000)
  })

  it('adds the hall tax once instead of multiplying it with the guests', () => {
    const questions = [
      { id: 'q_price', label: 'מחיר לראש', type: 'number', pricePart: 'base' },
      { id: 'q_tax', label: 'מס אולם', type: 'number', pricePart: 'split' },
      { id: 'q_min', label: 'מינימום אורחים', type: 'number', pricePart: 'guests' },
    ] as VenueQuestion[]
    const venue = { id: 'v1', name: 'האחוזה', offers: [{ id: 'o1', date: '', month: 0, weekday: '', answers: { q_price: '552', q_tax: '13500', q_min: '250' } }] } as unknown as Venue
    const offer = { ...base, source: 'offer' as const, venueId: 'v1', offerId: 'o1' }
    expect(simulate({ ...offer, guests: 300 }, [venue], questions).venueTotal).toBe((552 * 300 + 13500) * 100)
    expect(simulate({ ...offer, guests: 200 }, [venue], questions).venueTotal).toBe((552 * 250 + 13500) * 100)
    const gifts = simulate({ ...offer, guests: 300, expectedGift: 60000 }, [venue], questions)
    expect(gifts.gifts).toBe(18_000_000)
    expect(gifts.giftsMinusVenue).toBe(18_000_000 - 17_910_000)
  })

  it('prices an offer by its per-person quote and bills at least the offer minimum', () => {
    const questions: VenueQuestion[] = [
      { id: 'q_price', label: 'מחיר לראש', type: 'number', pricePart: 'base' },
      { id: 'q_min', label: 'מינימום אורחים', type: 'number', pricePart: 'guests' },
    ] as VenueQuestion[]
    const venue = { id: 'v1', name: 'האחוזה', offers: [{ id: 'o1', date: '', month: 0, weekday: '', answers: { q_price: '500', q_min: '250' } }] } as unknown as Venue
    const result = simulate({ ...base, source: 'offer', venueId: 'v1', offerId: 'o1', guests: 200 }, [venue], questions)
    expect(result.billedGuests).toBe(250)
    expect(result.venueTotal).toBe(12_500_000)
    expect(result.perGuestToCover).toBe(625)
  })

  it('adds what was already paid per category, leaving venue payments out', () => {
    const paid = paidExtras([
      { category: 'photo', amount: 300_000 },
      { category: 'photo', amount: 200_000 },
      { category: 'venue', amount: 5_000_000 },
      { category: 'attire', amount: 100_000 },
    ])
    expect(paid.map((extra) => [extra.label, extra.amount])).toEqual([['צילום (שולם)', 500_000], ['לבוש (שולם)', 100_000]])
    expect(simulate(base, [], [], paid).extrasTotal).toBe(600_000)
  })

  it('bills the committed count when fewer come, but counts gifts only from those who come', () => {
    const committed = simulate({ ...base, committed: 300, guests: 270, expectedGift: 50000 }, [], [])
    expect(committed.billedGuests).toBe(300)
    expect(committed.venueTotal).toBe(40000 * 300)
    expect(committed.gifts).toBe(50000 * 270)
    expect(committed.perGuestToCover).toBe(Math.ceil((40000 * 300) / 270 / 100))
    const more = simulate({ ...base, committed: 300, guests: 330 }, [], [])
    expect(more.billedGuests).toBe(330)
  })

  it('prices an offer with a tiered contract: reaching a tier re-prices every guest', () => {
    const questions = [{ id: 'q_price', label: 'מחיר לראש', type: 'number', pricePart: 'base' }] as VenueQuestion[]
    const offer = { id: 'o1', date: '', month: 0, weekday: '', answers: { q_price: '500' }, pricing: 'tiers', tiers: [{ from: 300, price: 480 }] }
    const venue = { id: 'v1', name: 'האחוזה', offers: [offer] } as unknown as Venue
    const sim = { ...base, source: 'offer' as const, venueId: 'v1', offerId: 'o1', committed: 265 }
    expect(simulate({ ...sim, guests: 299 }, [venue], questions).venueTotal).toBe(299 * 50000)
    expect(simulate({ ...sim, guests: 300 }, [venue], questions).venueTotal).toBe(300 * 48000)
    expect(simulate({ ...sim, guests: 250 }, [venue], questions).venueTotal).toBe(265 * 50000)
  })

  it('prices an offer with bands: each guest pays the price of its band, and the hall tax once', () => {
    const questions = [
      { id: 'q_price', label: 'מחיר לראש', type: 'number', pricePart: 'base' },
      { id: 'q_tax', label: 'מס אולם', type: 'number', pricePart: 'split' },
    ] as VenueQuestion[]
    const offer = { id: 'o1', date: '', month: 0, weekday: '', answers: { q_price: '300', q_tax: '10000' }, pricing: 'steps', tiers: [{ from: 266, price: 485 }] }
    const venue = { id: 'v1', name: 'האחוזה', offers: [offer] } as unknown as Venue
    const result = simulate({ ...base, source: 'offer', venueId: 'v1', offerId: 'o1', committed: 265, guests: 300 }, [venue], questions)
    expect(result.venueLines).toEqual([{ count: 265, price: 30000 }, { count: 35, price: 48500 }])
    expect(result.venueTotal).toBe((265 * 300 + 35 * 485 + 10000) * 100)
  })

  it('mixes tiers: guests past the commitment cost less, and reaching 300 re-prices everyone', () => {
    const questions = [{ id: 'q_price', label: 'מחיר לראש', type: 'number', pricePart: 'base' }] as VenueQuestion[]
    const offer = {
      id: 'o1', date: '', month: 0, weekday: '', answers: { q_price: '500' }, pricing: 'tiers',
      tiers: [{ from: 266, price: 485, scope: 'next' }, { from: 300, price: 480, scope: 'all' }],
    }
    const venue = { id: 'v1', name: 'האחוזה', offers: [offer] } as unknown as Venue
    const sim = { ...base, source: 'offer' as const, venueId: 'v1', offerId: 'o1', committed: 265 }
    expect(simulate({ ...sim, guests: 250 }, [venue], questions).venueTotal).toBe(265 * 50000)
    expect(simulate({ ...sim, guests: 280 }, [venue], questions).venueTotal).toBe((265 * 500 + 15 * 485) * 100)
    expect(simulate({ ...sim, guests: 299 }, [venue], questions).venueTotal).toBe((265 * 500 + 34 * 485) * 100)
    expect(simulate({ ...sim, guests: 300 }, [venue], questions).venueTotal).toBe(300 * 48000)
    expect(simulate({ ...sim, guests: 320 }, [venue], questions).venueTotal).toBe(320 * 48000)
  })

  it('drops empty extra rows and rejects a nameless simulation', () => {
    expect(normalizeSimulation({ ...base, extras: [{ id: 'x_a', label: '  ', amount: 0 }] }).extras).toEqual([])
    expect(() => normalizeSimulation({ ...base, name: ' ' })).toThrow(/simulation-name/)
    expect(parseStoredSimulation({ id: 's1', ...base })?.guests).toBe(300)
  })
})
