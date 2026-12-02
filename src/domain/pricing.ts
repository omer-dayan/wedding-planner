/**
 * How a venue's per-person price grows with the guest count.
 * - flat: every guest costs the base price.
 * - tiers: price points, each either for the guests from that number on, or, once that many
 *   come, for every guest. "steps" is the older name for tiers that all apply to the next guests.
 */
export type PricingModel = 'flat' | 'tiers' | 'steps'

/**
 * A price point from guest number `from` (2 or more).
 * - next: guests from `from` onwards pay `price` (265 at 500, guest 266 onwards at 485).
 * - all: once `from` guests come, every guest pays `price` (at 300 guests, all 300 pay 480).
 */
export interface PriceTier {
  from: number
  price: number
  scope: 'next' | 'all'
}

/** One priced band of a bill: `count` guests at `price` each. */
export interface PriceLine {
  count: number
  price: number
}

export function isPricingModel(value: unknown): value is PricingModel {
  return value === 'flat' || value === 'tiers' || value === 'steps'
}

const defaultScope = (pricing: PricingModel): PriceTier['scope'] => (pricing === 'steps' ? 'next' : 'all')

/** Sorted tiers with whole guest counts of 2 or more, no repeats, and prices of zero or more. Invalid rows are dropped. */
export function cleanTiers(value: unknown, pricing: PricingModel = 'tiers'): PriceTier[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<number>()
  return value
    .flatMap((entry) => {
      const record = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>
      const from = Number(record.from)
      const price = Number(record.price)
      if (!Number.isInteger(from) || from < 2 || from > 5000 || !Number.isFinite(price) || price < 0 || seen.has(from)) return []
      seen.add(from)
      const scope = record.scope === 'next' || record.scope === 'all' ? record.scope : defaultScope(pricing)
      return [{ from, price, scope }]
    })
    .sort((a, b) => a.from - b.from)
    .slice(0, 10)
}

/**
 * The bill for `billed` guests, band by band, starting from `base` per guest.
 * Tiers apply in order of guest count: a "next" tier prices the guests from its number on,
 * and an "all" tier that was reached re-prices every guest, replacing the bands below it.
 */
export function priceLines(base: number, pricing: PricingModel, tiers: readonly PriceTier[], billed: number): PriceLine[] {
  if (billed <= 0) return []
  if (pricing === 'flat') return [{ count: billed, price: base }]
  const reached = cleanTiers(tiers, pricing).filter((tier) => tier.from <= billed)
  let bands = [{ from: 1, price: base }]
  for (const tier of reached) {
    if (tier.scope === 'all') bands = [{ from: 1, price: tier.price }]
    else bands.push({ from: tier.from, price: tier.price })
  }
  return bands.flatMap((band, index) => {
    const end = Math.min(billed, (bands[index + 1]?.from ?? Number.POSITIVE_INFINITY) - 1)
    const count = end - band.from + 1
    return count > 0 ? [{ count, price: band.price }] : []
  })
}

export function linesTotal(lines: readonly PriceLine[]): number {
  return lines.reduce((sum, line) => sum + line.count * line.price, 0)
}
