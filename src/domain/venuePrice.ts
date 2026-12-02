import { linesTotal, priceLines, type PriceLine, type PriceTier, type PricingModel } from './pricing.ts'
import { pricePartOf, type VenueQuestion } from './venueQuestions.ts'

/** An offer's contract: flat, tiered or banded per-person pricing. */
export interface Contract {
  pricing: PricingModel
  tiers: PriceTier[]
}

const FLAT: Contract = { pricing: 'flat', tiers: [] }

export interface PortionQuote {
  /** Price for one guest after the hall fee is divided across the guest count. */
  amount: number
  /** Full offer: per-person price times the guest count. Null until a guest count exists. */
  total: number | null
  heads: number
  /** True when something other than the base price changed the result. */
  adjusted: boolean
  /** A fixed sum such as hall tax is waiting because there is no guest count to divide by. */
  missingGuests: boolean
}

interface PriceParts {
  /** The base per-person price, in shekels, before tiers. */
  base: number
  /** The per-person add-ons on their own, so a quote can say it was adjusted. */
  add: number
  /** Fixed sums such as hall tax, which do not grow with the guest count. */
  fixed: number
  percent: number
  /** The offer's minimum guest count, or 0. */
  minimum: number
}

function priceParts(questions: readonly VenueQuestion[], answers: Record<string, string>): PriceParts | null {
  const parts = { base: 0, add: 0, fixed: 0, percent: 0, minimum: 0 }
  let sawBase = false
  for (const question of questions) {
    const part = pricePartOf(question)
    if (!part || part === 'skip') continue
    const amount = Number(answers[question.id])
    if (!Number.isFinite(amount)) continue
    if (part === 'base') {
      parts.base += amount
      sawBase = true
    } else if (part === 'add') parts.add += amount
    else if (part === 'split') parts.fixed += amount
    else if (part === 'guests') parts.minimum = amount > 0 ? amount : parts.minimum
    else parts.percent += amount
  }
  return sawBase ? { base: parts.base, add: parts.add, fixed: parts.fixed, percent: parts.percent, minimum: parts.minimum } : null
}

export function portionQuote(
  questions: readonly VenueQuestion[],
  answers: Record<string, string>,
  guestCount = 0,
  contract: Contract = FLAT,
): PortionQuote | null {
  const parts = priceParts(questions, answers)
  if (!parts) return null
  const heads = parts.minimum > 0 ? parts.minimum : guestCount
  const missingGuests = parts.fixed !== 0 && heads <= 0
  const perHead = missingGuests ? 0 : parts.fixed / (heads || 1)
  const lines = priceLines(parts.base, contract.pricing, contract.tiers, heads > 0 ? heads : 1)
  const base = linesTotal(lines) / (heads > 0 ? heads : 1)
  const raw = (base + parts.add + perHead) * (1 + parts.percent / 100)
  const amount = Math.round(raw * 100) / 100
  const total = !missingGuests && heads > 0 ? Math.round(amount * heads * 100) / 100 : null
  const adjusted = parts.add !== 0 || parts.percent !== 0 || base !== parts.base || (parts.fixed !== 0 && !missingGuests)
  return { amount, total, heads, adjusted, missingGuests }
}

/** The offer's base price per person, in shekels, before tiers, hall tax and percentages; null when unanswered. */
export function basePrice(questions: readonly VenueQuestion[], answers: Record<string, string>): number | null {
  return priceParts(questions, answers)?.base ?? null
}

export interface VenueCost {
  /** The per-person base bill, band by band, in shekels before add-ons and percentages. */
  lines: PriceLine[]
  /** Fixed sums such as hall tax, in shekels, charged once whatever the guest count. */
  fixed: number
  /** Guests billed: the guest count, or the offer's minimum when that is higher. */
  billedGuests: number
  /** The per-person bill for the billed guests plus the fixed sums, in shekels, with percentages applied. */
  total: number
}

/** The whole venue bill: the hall tax is added once, not spread into a per-guest price. */
export function venueCost(
  questions: readonly VenueQuestion[],
  answers: Record<string, string>,
  guests: number,
  contract: Contract = FLAT,
): VenueCost | null {
  const parts = priceParts(questions, answers)
  if (!parts) return null
  const factor = 1 + parts.percent / 100
  const billedGuests = Math.max(guests, parts.minimum)
  const lines = priceLines(parts.base, contract.pricing, contract.tiers, billedGuests)
  const fixed = parts.fixed * factor
  return { lines, fixed, billedGuests, total: (linesTotal(lines) + parts.add * billedGuests) * factor + fixed }
}

export function formatMoney(amount: number): string {
  const digits = Number.isInteger(amount) ? 0 : 2
  return new Intl.NumberFormat('he-IL', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount)
}

export function formatPortionPrice(amount: number): string {
  return `${formatMoney(amount)} ₪ לאדם`
}

export function formatTotalPrice(amount: number): string {
  return `${formatMoney(amount)} ₪ סה״כ`
}
