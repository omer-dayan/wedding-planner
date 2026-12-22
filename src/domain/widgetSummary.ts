import { budgetSummary } from './budget.ts'
import type { Expense } from './expenses.ts'
import { committedVenue } from './simulations.ts'
import { summarizeGuests } from './stats.ts'
import type { Supplier } from './suppliers.ts'
import { compareTasks, taskDueDate, withBuiltInTasks, type Task } from './tasks.ts'
import type { Guest } from './types.ts'
import type { VenueQuestion } from './venueQuestions.ts'
import { chosenWeddingDate, type Venue } from './venues.ts'

const MAX_TASKS = 12

/** Everything a Home Screen widget shows. It holds no guest names, phone numbers or notes. */
export interface WidgetSummary {
  v: 1
  /** YYYY-MM-DD, or '' while no date is set. */
  date: string
  /** People, not records. */
  guests: { invited: number; attending: number; maybe: number; pending: number; declined: number }
  tasks: { open: number; done: number; next: { title: string; urgent: boolean; due: string }[] }
  /** Whole shekels; `target` is 0 when no budget is set. */
  budget: { target: number; expected: number; paid: number }
}

export function widgetSummary(input: {
  weddingDate: string
  budgetTarget: number
  venueQuestions: readonly VenueQuestion[]
  guests: readonly Guest[]
  tasks: readonly Task[]
  venues: readonly Venue[]
  expenses: readonly Expense[]
  suppliers: readonly Supplier[]
}): WidgetSummary {
  const date = chosenWeddingDate(input.venues) || input.weddingDate
  const { people, attending, maybe, pending, declined } = summarizeGuests(input.guests).overall
  const tasks = withBuiltInTasks(input.tasks).sort(compareTasks)
  const open = tasks.filter((task) => task.status !== 'done')
  const venue = committedVenue(input.venues, input.venueQuestions)
  const budget = budgetSummary({
    venueAmount: venue?.amount ?? null,
    venueDeposit: venue?.venue.deposit ?? 0,
    suppliers: input.suppliers.filter((supplier) => supplier.status === 'chosen'),
    expenses: input.expenses,
  })
  const shekels = (agorot: number) => Math.round(agorot / 100)
  return {
    v: 1,
    date,
    guests: { invited: people, attending, maybe, pending, declined },
    tasks: {
      open: open.length,
      done: tasks.length - open.length,
      next: open.slice(0, MAX_TASKS).map((task) => ({ title: task.title, urgent: task.urgent, due: taskDueDate(task.monthsBefore, date) })),
    },
    budget: { target: shekels(input.budgetTarget), expected: shekels(budget.expected), paid: shekels(budget.paid) },
  }
}
