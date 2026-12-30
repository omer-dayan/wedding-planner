import { describe, expect, it } from 'vitest'
import { budgetPlan, normalizePlanned, type Planned } from './budgetPlan.ts'

const item = (id: string, amount: number, createdAt: string): Planned => ({ id, title: id, amount, addedByEmail: '', createdAt, updatedAt: createdAt })

describe('budgetPlan', () => {
  it('fits items oldest first into the budget left after commitments, and leaves out what is too big', () => {
    const plan = budgetPlan(5_000_000, 3_400_000, [
      item('rings', 200_000, '2026-01-02'),
      item('dress', 1_200_000, '2026-01-01'),
      item('suit', 300_000, '2026-01-03'),
      item('photo', 50_000, '2026-01-04'),
    ])
    expect(plan.available).toBe(1_600_000)
    expect(plan.slices.map((slice) => [slice.item.id, slice.fits])).toEqual([['dress', true], ['rings', true], ['suit', false], ['photo', true]])
    expect(plan.free).toBe(150_000)
    expect(plan.overflow).toBe(300_000)
  })

  it('has nothing available when commitments pass the budget', () => {
    expect(budgetPlan(100, 500, [item('a', 1, '1')])).toMatchObject({ available: 0, free: 0, overflow: 1 })
  })

  it('rejects empty titles and amounts', () => {
    expect(() => normalizePlanned({ title: ' ', amount: 0 })).toThrow()
    expect(normalizePlanned({ title: ' שמלת  כלה ', amount: 1 })).toEqual({ title: 'שמלת כלה', amount: 1 })
  })
})
