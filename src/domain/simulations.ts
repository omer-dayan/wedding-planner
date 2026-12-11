import { ValidationError } from './errors.ts'
import { EXPENSE_CATEGORIES, type Expense } from './expenses.ts'
import type { PriceLine } from './pricing.ts'
import { venueCost } from './venuePrice.ts'
import type { VenueQuestion } from './venueQuestions.ts'
import { offerTitle, type Venue } from './venues.ts'

/** A named cost added on top of the venue, such as a DJ or a suit. Amounts are agorot. */
export interface SimulationExtra {
  id: string
  label: string
  amount: number
}

export interface SimulationDraft {
  name: string
  /** 'offer' prices the venue from a saved venue offer; 'manual' uses perHead. */
  source: 'offer' | 'manual'
  venueId: string
  offerId: string
  /** Manual price per guest, in agorot. */
  perHead: number
  /** Guests who actually come: they eat, and they bring gifts. */
  guests: number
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
  return { name: '', source: 'manual', venueId: '', offerId: '', perHead: 0, guests, expectedGift: 0, extras: [] }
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
    guests: input.guests,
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
      guests: number(record.guests),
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

export interface SimulationResult {
  /** What the venue line is called, e.g. "האחוזה · יום חמישי, 10 ביוני 2027". */
  venueLabel: string
  /** Venue cost in agorot, or null when the chosen offer has no price or no longer exists. */
  venueTotal: number | null
  /** How an offer's per-person bill adds up, band by band, in agorot; empty for a manual price. */
  venueLines: PriceLine[]
  /** Guests the venue charges for: those who come, or the offer's committed minimum when that is higher. */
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
  const promised = sim.guests
  let billedGuests = promised
  let venueLines: PriceLine[] = []
  if (sim.source === 'manual') {
    venueTotal = sim.perHead * promised
  } else {
    const venue = venues.find((item) => item.id === sim.venueId)
    const offer = venue?.offers.find((item) => item.id === sim.offerId)
    if (venue && offer) {
      venueLabel = `${venue.name} · ${offerTitle(offer)}`
      const cost = venueCost(questions, offer.answers, promised, offer)
      if (cost) {
        venueLines = cost.lines.map((line) => ({ count: line.count, price: Math.round(line.price * 100) }))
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

export interface CommittedVenue {
  venue: Venue
  venueName: string
  offerLabel: string
  /** The bill for the committed guest count, in agorot; null when the offer has no price or no minimum. */
  amount: number | null
  /** Guests committed to in the offer, or 0 when the offer has no minimum. */
  guests: number
}

/** The chosen venue's chosen offer, priced at the guest count it commits to. Null when no venue is chosen. */
export function committedVenue(venues: readonly Venue[], questions: readonly VenueQuestion[]): CommittedVenue | null {
  const venue = venues
    .filter((item) => item.status === 'chosen')
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0]
  if (!venue) return null
  const offer = venue.offers.find((item) => item.id === venue.chosenOfferId) ?? (venue.offers.length === 1 ? venue.offers[0] : undefined)
  if (!offer) return { venue, venueName: venue.name, offerLabel: '', amount: null, guests: 0 }
  const cost = venueCost(questions, offer.answers, 0, offer)
  const guests = cost?.billedGuests ?? 0
  return {
    venue,
    venueName: venue.name,
    offerLabel: offerTitle(offer),
    amount: cost && guests > 0 ? Math.round(cost.total * 100) : null,
    guests,
  }
}
