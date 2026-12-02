import { ValidationError } from './errors.ts'
import { EXPENSE_CATEGORIES, type Expense } from './expenses.ts'
import { venueCost } from './venuePrice.ts'
import type { VenueQuestion } from './venueQuestions.ts'
import { offerTitle, type Venue } from './venues.ts'

/** A named cost added on top of the venue, such as a DJ or a suit. Amounts are agorot. */
export interface SimulationExtra {
  id: string
  label: string
  amount: number
}

/**
 * How a manual venue price grows with the guest count.
 * - flat: every guest costs perHead.
 * - tiers: reaching a tier's guest count re-prices every guest at that tier's price
 *   (commit to 265 at 500, but at 300 guests all 300 cost 480).
 * - steps: each guest pays the price of the band it falls in
 *   (the first 265 at 300, guest 266 onwards at 485).
 */
export type PricingModel = 'flat' | 'tiers' | 'steps'

/** From guest number `from` (2 or more), the price per guest is `price` agorot. */
export interface PriceTier {
  from: number
  price: number
}

/** One priced band of the venue bill: `count` guests at `price` agorot each. */
export interface PriceLine {
  count: number
  price: number
}

export interface SimulationDraft {
  name: string
  /** 'offer' prices the venue from a saved venue offer; 'manual' uses perHead. */
  source: 'offer' | 'manual'
  venueId: string
  offerId: string
  /** Manual price per guest, in agorot; with tiers or steps, the price before the first tier. */
  perHead: number
  pricing: PricingModel
  /** Extra price points for tiers or steps, sorted by guest count. */
  tiers: PriceTier[]
  /** Guests who actually come: they eat, and they bring gifts. */
  guests: number
  /** Guests promised to the venue, billed even if fewer come. 0 means the same as guests. */
  committed: number
  /** What guests are expected to give on average, in agorot. 0 when not filled in. */
  expectedGift: number
  extras: SimulationExtra[]
}

export interface Simulation extends SimulationDraft {
  id: string
  addedByEmail: string
  createdAt: string
  updatedAt: string
}

const ID = /^[A-Za-z0-9_-]{1,80}$/
const MAX_AGOROT = 1_000_000_000

export function emptySimulation(guests = 0): SimulationDraft {
  return { name: '', source: 'manual', venueId: '', offerId: '', perHead: 0, pricing: 'flat', tiers: [], guests, committed: 0, expectedGift: 0, extras: [] }
}

export function createExtra(label = '', amount = 0): SimulationExtra {
  return { id: `x_${crypto.randomUUID()}`, label, amount }
}

export function normalizeSimulation(input: SimulationDraft): SimulationDraft {
  const name = input.name.trim().replace(/\s+/g, ' ')
  const errors: string[] = []
  if (!name || name.length > 80) errors.push('simulation-name')
  if (input.source !== 'offer' && input.source !== 'manual') errors.push('simulation-source')
  if (input.source === 'offer' && (!ID.test(input.venueId) || !ID.test(input.offerId))) errors.push('simulation-offer')
  if (!Number.isInteger(input.perHead) || input.perHead < 0 || input.perHead > MAX_AGOROT) errors.push('simulation-amount')
  if (!Number.isInteger(input.guests) || input.guests < 1 || input.guests > 5000) errors.push('simulation-guests')
  const pricing: PricingModel = input.pricing === 'tiers' || input.pricing === 'steps' ? input.pricing : 'flat'
  const tiers = pricing === 'flat' ? [] : input.tiers.slice().sort((a, b) => a.from - b.from)
  if (tiers.length > 10) errors.push('simulation-tier')
  for (const [index, tier] of tiers.entries()) {
    if (!Number.isInteger(tier.from) || tier.from < 2 || tier.from > 5000 || tier.from === tiers[index - 1]?.from) errors.push('simulation-tier')
    if (!Number.isInteger(tier.price) || tier.price < 0 || tier.price > MAX_AGOROT) errors.push('simulation-amount')
  }
  if (!Number.isInteger(input.committed) || input.committed < 0 || input.committed > 5000) errors.push('simulation-guests')
  if (!Number.isInteger(input.expectedGift) || input.expectedGift < 0 || input.expectedGift > MAX_AGOROT) errors.push('simulation-amount')
  const extras: SimulationExtra[] = []
  for (const extra of input.extras) {
    const label = extra.label.trim().replace(/\s+/g, ' ')
    if (!label && !extra.amount) continue
    if (!label || label.length > 60 || !ID.test(extra.id)) errors.push('simulation-extra')
    else if (!Number.isInteger(extra.amount) || extra.amount < 0 || extra.amount > MAX_AGOROT) errors.push('simulation-amount')
    else extras.push({ id: extra.id, label, amount: extra.amount })
  }
  if (extras.length > 40) errors.push('simulation-extra')
  if (errors.length > 0) throw new ValidationError([...new Set(errors)])
  const offer = input.source === 'offer'
  return {
    name,
    source: input.source,
    venueId: offer ? input.venueId : '',
    offerId: offer ? input.offerId : '',
    perHead: offer ? 0 : input.perHead,
    pricing: offer ? 'flat' : pricing,
    tiers: offer ? [] : tiers.map((tier) => ({ from: tier.from, price: tier.price })),
    guests: input.guests,
    committed: input.committed,
    expectedGift: input.expectedGift,
    extras,
  }
}

export function parseStoredSimulation(value: unknown): Simulation | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string' || !record.id) return null
  const text = (field: unknown) => (typeof field === 'string' ? field : '')
  const number = (field: unknown) => (typeof field === 'number' ? field : Number.NaN)
  try {
    const draft = normalizeSimulation({
      name: text(record.name),
      source: record.source === 'offer' ? 'offer' : 'manual',
      venueId: text(record.venueId),
      offerId: text(record.offerId),
      perHead: number(record.perHead),
      pricing: record.pricing === 'tiers' || record.pricing === 'steps' ? record.pricing : 'flat',
      tiers: Array.isArray(record.tiers)
        ? record.tiers.map((entry) => {
          const tier = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>
          return { from: number(tier.from), price: number(tier.price) }
        })
        : [],
      guests: number(record.guests),
      committed: typeof record.committed === 'number' ? record.committed : 0,
      expectedGift: typeof record.expectedGift === 'number' ? record.expectedGift : 0,
      extras: Array.isArray(record.extras)
        ? record.extras.map((entry) => {
          const extra = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>
          return { id: text(extra.id), label: text(extra.label), amount: number(extra.amount) }
        })
        : [],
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

/**
 * What was already paid, one line per expense category. Venue payments are left out because the
 * venue line already prices the whole hall, and counting a deposit again would double it.
 */
export function paidExtras(expenses: readonly Pick<Expense, 'category' | 'amount'>[]): SimulationExtra[] {
  return EXPENSE_CATEGORIES.filter((category) => category.id !== 'venue').flatMap((category) => {
    const amount = expenses.filter((expense) => expense.category === category.id).reduce((sum, expense) => sum + expense.amount, 0)
    return amount > 0 ? [{ id: `paid_${category.id}`, label: `${category.label} (שולם)`, amount }] : []
  })
}

/** The manual venue bill for `billed` guests, as priced bands. */
export function manualVenueLines(sim: Pick<SimulationDraft, 'perHead' | 'pricing' | 'tiers'>, billed: number): PriceLine[] {
  const tiers = sim.tiers.slice().sort((a, b) => a.from - b.from)
  if (sim.pricing === 'tiers') {
    const reached = tiers.filter((tier) => tier.from <= billed).at(-1)
    return [{ count: billed, price: reached ? reached.price : sim.perHead }]
  }
  if (sim.pricing === 'steps') {
    const bands = [{ from: 1, price: sim.perHead }, ...tiers]
    return bands.flatMap((band, index) => {
      const end = Math.min(billed, (bands[index + 1]?.from ?? Number.POSITIVE_INFINITY) - 1)
      const count = end - band.from + 1
      return count > 0 ? [{ count, price: band.price }] : []
    })
  }
  return [{ count: billed, price: sim.perHead }]
}

export interface SimulationResult {
  /** What the venue line is called, e.g. "האחוזה · יום חמישי, 10 ביוני 2027". */
  venueLabel: string
  /** Venue cost in agorot, or null when the chosen offer has no price or no longer exists. */
  venueTotal: number | null
  /** How a manual venue price adds up, band by band; empty for an offer. */
  venueLines: PriceLine[]
  /** Guests the venue charges for: the most of those who come, those committed, and the offer's minimum. */
  billedGuests: number
  extrasTotal: number
  total: number
  /** What each guest has to give, in whole shekels rounded up, for gifts to cover the whole event. */
  perGuestToCover: number
  /** Expected gifts (average gift times guests), in agorot; null when no expected gift is filled in. */
  gifts: number | null
  /** Expected gifts minus the venue alone. */
  giftsMinusVenue: number | null
  /** Expected gifts minus everything; positive means the gifts cover the wedding. */
  balance: number | null
}

export function simulate(
  sim: SimulationDraft,
  venues: readonly Venue[],
  questions: readonly VenueQuestion[],
  paid: readonly SimulationExtra[] = [],
): SimulationResult {
  let venueLabel = 'אולם'
  let venueTotal: number | null = null
  const promised = Math.max(sim.guests, sim.committed)
  let billedGuests = promised
  let venueLines: PriceLine[] = []
  if (sim.source === 'manual') {
    venueLines = manualVenueLines(sim, promised)
    venueTotal = venueLines.reduce((sum, line) => sum + line.count * line.price, 0)
  } else {
    const venue = venues.find((item) => item.id === sim.venueId)
    const offer = venue?.offers.find((item) => item.id === sim.offerId)
    if (venue && offer) {
      venueLabel = `${venue.name} · ${offerTitle(offer)}`
      const cost = venueCost(questions, offer.answers, promised)
      if (cost) {
        billedGuests = cost.billedGuests
        venueTotal = Math.round(cost.total * 100)
      }
    } else {
      venueLabel = 'הצעה שנמחקה'
    }
  }
  const extrasTotal = [...paid, ...sim.extras].reduce((sum, extra) => sum + extra.amount, 0)
  const total = (venueTotal ?? 0) + extrasTotal
  const perGuestToCover = sim.guests > 0 ? Math.ceil(total / sim.guests / 100) : 0
  const gifts = sim.expectedGift > 0 ? sim.expectedGift * sim.guests : null
  const giftsMinusVenue = gifts === null ? null : gifts - (venueTotal ?? 0)
  const balance = gifts === null ? null : gifts - total
  return { venueLabel, venueTotal, venueLines, billedGuests, extrasTotal, total, perGuestToCover, gifts, giftsMinusVenue, balance }
}
