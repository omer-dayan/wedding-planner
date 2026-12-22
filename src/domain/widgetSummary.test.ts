import { expect, it } from 'vitest'
import { parseStoredExpense } from './expenses.ts'
import { parseStoredSupplier } from './suppliers.ts'
import { parseStoredTask } from './tasks.ts'
import { parseStoredGuest } from './validation.ts'
import { widgetSummary } from './widgetSummary.ts'

const guest = (id: string, rsvp: string, partySize: number) => parseStoredGuest({ id, fullName: 'שם פרטי', phone: '0500000000', group: '', notes: 'סוד', partySize, rsvp })!

it('summarizes what the app shows, with no guest details', () => {
  const summary = widgetSummary({
    weddingDate: '2027-06-17',
    budgetTarget: 15_000_000,
    venueQuestions: [],
    guests: [guest('1', 'attending', 3), guest('2', 'pending', 2), guest('3', 'declined', 1), guest('4', 'maybe', 4)],
    tasks: [
      parseStoredTask({ id: 'a', title: 'צלם', status: 'todo', monthsBefore: 8, order: 1000, urgent: true })!,
      parseStoredTask({ id: 'b', title: 'אולם', status: 'done', monthsBefore: 12, order: 0 })!,
    ],
    venues: [],
    expenses: [parseStoredExpense({ id: 'e', title: 'טבעות', amount: 500_000, category: 'other', paidOn: '', notes: '' })!],
    suppliers: [parseStoredSupplier({ id: 's', name: 'DJ', typeId: 'dj', price: 800_000, deposit: 100_000, status: 'chosen' })!],
  })
  expect(summary).toEqual({
    v: 1,
    date: '2027-06-17',
    guests: { invited: 10, attending: 3, maybe: 4, pending: 2, declined: 1 },
    tasks: { open: 2, done: 1, next: [{ title: 'צלם', urgent: true, due: '2026-10-17' }, { title: 'Save the date', urgent: false, due: '2026-12-17' }] },
    budget: { target: 150_000, expected: 13_000, paid: 6_000 },
  })
  expect(JSON.stringify(summary)).not.toMatch(/שם פרטי|0500000000|סוד/)
})
