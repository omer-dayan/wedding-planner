import { describe, expect, it } from 'vitest'
import { budgetSummary } from './budget.ts'

describe('budget summary', () => {
  it('expects the venue, chosen suppliers and other expenses, and counts deposits and expenses as paid', () => {
    const summary = budgetSummary({
      venueAmount: 14_600_000,
      suppliers: [{ price: 750_000, deposit: 200_000 }, { price: 350_000, deposit: 0 }],
      expenses: [{ amount: 2_000_000, category: 'venue' }, { amount: 300_000, category: 'photo' }],
    })
    expect(summary.expected).toBe(14_600_000 + 750_000 + 350_000 + 300_000)
    expect(summary.paid).toBe(2_000_000 + 300_000 + 200_000)
    expect(budgetSummary({ venueAmount: 1_000_000, venueDeposit: 250_000, suppliers: [], expenses: [] }).paid).toBe(250_000)
  })

  it('counts venue payments as expected spending while no venue is committed', () => {
    expect(budgetSummary({ venueAmount: null, suppliers: [], expenses: [{ amount: 500_000, category: 'venue' }] }).expected).toBe(500_000)
  })
})
