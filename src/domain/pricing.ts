/**
 * How a venue's per-person price grows with the guest count.
 * - flat: every guest costs the base price.
 * - tiers: reaching a tier's guest count re-prices every guest at that tier's price
 *   (commit to 265 at 500, but at 300 guests all 300 cost 480).
 * - steps: each guest pays the price of the band it falls in
 *   (the first 265 at 300, guest 266 onwards at 485).
 */
export type PricingModel = 'flat' | 'tiers' | 'steps'

/** From guest number `from` (2 or more), the price per guest is `price`. */
export interface PriceTier {
  from: number
  price: number
}

/** One priced band of a bill: `count` guests at `price` each. */
export interface PriceLine {
  count: number
  price: number
}

export const PRICING_MODELS: ReadonlyArray<{ id: PricingModel; label: string }> = [
  { id: 'flat', label: 'מחיר אחיד' },
  { id: 'tiers', label: 'חוזה מדרגות' },
  { id: 'steps', label: 'מחיר לפי טווח' },
]

export function isPricingModel(value: unknown): value is PricingModel {
  return value === 'flat' || value === 'tiers' || value === 'steps'
}

/** Sorted tiers with whole guest counts of 2 or more, no repeats, and prices of zero or more. Invalid rows are dropped. */
export function cleanTiers(value: unknown): PriceTier[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<number>()
  return value
    .flatMap((entry) => {
      const record = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>
      const from = Number(record.from)
      const price = Number(record.price)
      if (!Number.isInteger(from) || from < 2 || from > 5000 || !Number.isFinite(price) || price < 0 || seen.has(from)) return []
      seen.add(from)
      return [{ from, price }]
    })
    .sort((a, b) => a.from - b.from)
    .slice(0, 10)
}

/** The bill for `billed` guests, band by band, starting from `base` per guest. */
export function priceLines(base: number, pricing: PricingModel, tiers: readonly PriceTier[], billed: number): PriceLine[] {
  if (billed <= 0) return []
  const sorted = (tiers ?? []).filter((tier) => Number.isInteger(tier.from) && tier.from >= 2 && Number.isFinite(tier.price)).sort((a, b) => a.from - b.from)
  if (pricing === 'tiers') {
    const reached = sorted.filter((tier) => tier.from <= billed).at(-1)
    return [{ count: billed, price: reached ? reached.price : base }]
  }
  if (pricing === 'steps') {
    const bands = [{ from: 1, price: base }, ...sorted]
    return bands.flatMap((band, index) => {
      const end = Math.min(billed, (bands[index + 1]?.from ?? Number.POSITIVE_INFINITY) - 1)
      const count = end - band.from + 1
      return count > 0 ? [{ count, price: band.price }] : []
    })
  }
  return [{ count: billed, price: base }]
}

export function linesTotal(lines: readonly PriceLine[]): number {
  return lines.reduce((sum, line) => sum + line.count * line.price, 0)
}
