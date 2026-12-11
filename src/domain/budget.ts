/** Agorot throughout. */
export interface BudgetSummary {
  /** What the wedding is expected to cost: the committed venue, every chosen supplier, and other expenses entered by hand. */
  expected: number
  /** What has left the account so far: expenses entered by hand plus deposits paid to chosen suppliers. */
  paid: number
}

export function budgetSummary(input: {
  /** The chosen venue's committed cost, or null when there is none yet. */
  venueAmount: number | null
  /** Deposit recorded on the venue itself. */
  venueDeposit?: number
  suppliers: readonly { price: number; deposit: number }[]
  expenses: readonly { amount: number; category: string }[]
}): BudgetSummary {
  const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0)
  // With a committed venue, venue payments are part of its cost rather than extra spending.
  const extra = input.expenses.filter((expense) => input.venueAmount === null || expense.category !== 'venue')
  return {
    expected: (input.venueAmount ?? 0) + sum(input.suppliers.map((supplier) => supplier.price)) + sum(extra.map((expense) => expense.amount)),
    paid: sum(input.expenses.map((expense) => expense.amount)) + sum(input.suppliers.map((supplier) => supplier.deposit)) + (input.venueDeposit ?? 0),
  }
}
