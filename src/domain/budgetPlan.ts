import { ValidationError } from './errors.ts'

/** A cost the couple plans but has not committed to yet, such as the dress or the rings. Amounts are agorot. */
export interface PlannedDraft {
  title: string
  amount: number
}

export interface Planned extends PlannedDraft {
  id: string
  addedByEmail: string
  createdAt: string
  updatedAt: string
}

const MAX_AGOROT = 1_000_000_000

export function normalizePlanned(input: PlannedDraft): PlannedDraft {
  const title = input.title.trim().replace(/\s+/g, ' ')
  const errors: string[] = []
  if (!title || title.length > 80) errors.push('plan-title')
  if (!Number.isInteger(input.amount) || input.amount <= 0 || input.amount > MAX_AGOROT) errors.push('plan-amount')
  if (errors.length > 0) throw new ValidationError(errors)
  return { title, amount: input.amount }
}

export function parseStoredPlanned(value: unknown): Planned | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string' || !record.id) return null
  try {
    const draft = normalizePlanned({
      title: typeof record.title === 'string' ? record.title : '',
      amount: typeof record.amount === 'number' ? record.amount : 0,
    })
    return {
      id: record.id,
      ...draft,
      addedByEmail: typeof record.addedByEmail === 'string' ? record.addedByEmail : '',
      createdAt: typeof record.createdAt === 'string' ? record.createdAt : '',
      updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : '',
    }
  } catch {
    return null
  }
}

export interface PlanSlice {
  item: Planned
  /** Whether it fits in what is left after the items before it. */
  fits: boolean
}

export interface BudgetPlan {
  /** What is left to spend: the budget minus everything committed, never below 0. */
  available: number
  slices: PlanSlice[]
  /** Of the available money, what the fitting items do not take. */
  free: number
  /** Total of the items that do not fit. */
  overflow: number
}

/**
 * Lays the planned items into the money left, oldest first. An item that is bigger than what is still free
 * does not fit and is left out, and a later, smaller item can still fit.
 */
export function budgetPlan(target: number, committed: number, items: readonly Planned[]): BudgetPlan {
  const available = Math.max(0, target - committed)
  let free = available
  let overflow = 0
  const ordered = items.slice().sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id))
  const slices = ordered.map((item) => {
    const fits = item.amount <= free
    if (fits) free -= item.amount
    else overflow += item.amount
    return { item, fits }
  })
  return { available, slices, free, overflow }
}
