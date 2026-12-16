import { ValidationError } from './errors.ts'

export const TASK_STATUSES = [
  { id: 'todo', label: 'לביצוע' },
  { id: 'doing', label: 'בביצוע' },
  { id: 'done', label: 'בוצע' },
] as const

export type TaskStatusId = (typeof TASK_STATUSES)[number]['id']

/** Tasks every wedding has. They show even before anyone touches them, and cannot be deleted. */
export const BUILT_IN_TASKS = [
  {
    builtIn: 'save-the-date',
    title: 'Save the date',
    description: 'רעיונות ל־Save the date: סקיצות, תמונות וטקסטים. היכנסו למשימה כדי להוסיף.',
    monthsBefore: 6,
  },
] as const

export type BuiltInTaskId = (typeof BUILT_IN_TASKS)[number]['builtIn']

/** Gap between persisted ranks so a newly added task can take the top without rewriting the list. */
export const TASK_ORDER_STEP = 1000
export const TASK_ORDER_MIN = -1_000_000
export const TASK_ORDER_MAX = 1_000_000

export interface TaskDraft {
  title: string
  description: string
  notes: string
  status: TaskStatusId
  /** Who is responsible: a name, a role or an email, as the couple writes it. Empty when nobody is. */
  assignee: string
  /** When it is due, counted in months before the wedding (0 is the wedding month itself). Null for no due date. */
  monthsBefore: number | null
  /** Emails of the members linked to the task. They see its updates on their home page. */
  people: string[]
  /** Which built-in task this is, or '' for a task the couple added. */
  builtIn: '' | BuiltInTaskId
  /**
   * Importance rank. Lower numbers appear higher in the list.
   * Null on tasks saved before ranking existed, so they keep the legacy sort until someone drags the list.
   */
  order: number | null
  /** Shown with an urgency mark in the list when the couple flags the task. */
  urgent: boolean
}

export interface Task extends TaskDraft {
  id: string
  addedByEmail: string
  createdAt: string
  updatedAt: string
}

export function isTaskStatus(value: unknown): value is TaskStatusId {
  return TASK_STATUSES.some((status) => status.id === value)
}

export function taskStatusLabel(status: TaskStatusId): string {
  return TASK_STATUSES.find((item) => item.id === status)?.label ?? 'לביצוע'
}

export function normalizeTask(input: TaskDraft): TaskDraft {
  const title = input.title.trim().replace(/\s+/g, ' ')
  const description = input.description.trim()
  const notes = input.notes.trim()
  const assignee = input.assignee.trim().replace(/\s+/g, ' ')
  const errors: string[] = []
  if (!title || title.length > 160) errors.push('task-title')
  if (description.length > 2000 || notes.length > 2000) errors.push('notes-length')
  if (assignee.length > 120) errors.push('task-assignee')
  if (!isTaskStatus(input.status)) errors.push('task-status')
  const months = input.monthsBefore
  if (months !== null && (!Number.isInteger(months) || months < 0 || months > 36)) errors.push('task-months')
  const order = input.order
  if (order !== null && (!Number.isInteger(order) || order < TASK_ORDER_MIN || order > TASK_ORDER_MAX)) errors.push('task-order')
  if (errors.length > 0) throw new ValidationError(errors)
  const builtIn = BUILT_IN_TASKS.some((task) => task.builtIn === input.builtIn) ? input.builtIn : ''
  const people = [...new Set(input.people.map((email) => email.trim().toLowerCase()).filter((email) => email.includes('@') && email.length < 200))].slice(0, 20)
  return { title, description, notes, status: input.status, assignee, monthsBefore: months, people, builtIn, order, urgent: input.urgent === true }
}

export function parseStoredTask(value: unknown): Task | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string' || !record.id) return null
  const text = (field: unknown) => (typeof field === 'string' ? field : '')
  try {
    const draft = normalizeTask({
      title: text(record.title),
      description: text(record.description),
      notes: text(record.notes),
      status: isTaskStatus(record.status) ? record.status : 'todo',
      assignee: text(record.assignee),
      monthsBefore: typeof record.monthsBefore === 'number' ? record.monthsBefore : null,
      people: Array.isArray(record.people) ? record.people.filter((email): email is string => typeof email === 'string') : [],
      builtIn: BUILT_IN_TASKS.some((task) => task.builtIn === record.builtIn) ? record.builtIn as BuiltInTaskId : '',
      order: storedOrder(record.order),
      urgent: record.urgent === true,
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

/** "חודש לפני החתונה", "3 חודשים לפני החתונה", or "בחודש החתונה". */
export function monthsBeforeLabel(months: number): string {
  if (months === 0) return 'בחודש החתונה'
  if (months === 1) return 'חודש לפני החתונה'
  if (months === 2) return 'חודשיים לפני החתונה'
  return `${months} חודשים לפני החתונה`
}

/** The due day, YYYY-MM-DD: the wedding day moved back by whole months. '' without a wedding date or due months. */
export function taskDueDate(monthsBefore: number | null, weddingDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(weddingDate)
  if (monthsBefore === null || !match) return ''
  const [year, month, day] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])]
  const due = new Date(year, month - monthsBefore, 1)
  const lastDay = new Date(due.getFullYear(), due.getMonth() + 1, 0).getDate()
  due.setDate(Math.min(day, lastDay))
  return `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}-${String(due.getDate()).padStart(2, '0')}`
}

const STATUS_RANK: Record<TaskStatusId, number> = { doing: 0, todo: 1, done: 2 }

/** The sort used before anyone dragged the list: in progress, then due earliest, done last. */
function compareUnranked(left: Task, right: Task): number {
  const status = STATUS_RANK[left.status] - STATUS_RANK[right.status]
  if (status !== 0) return status
  const leftMonths = left.monthsBefore ?? -1
  const rightMonths = right.monthsBefore ?? -1
  return rightMonths - leftMonths || left.title.localeCompare(right.title, 'he')
}

/**
 * A saved importance rank wins: lower numbers sit higher.
 * Tasks with no rank yet stay in the legacy order, after any task that already has one.
 */
export function compareTasks(left: Task, right: Task): number {
  if (left.order !== null && right.order !== null && left.order !== right.order) return left.order - right.order
  if (left.order !== null && right.order === null) return -1
  if (left.order === null && right.order !== null) return 1
  return compareUnranked(left, right)
}

/** Rank written for the task at `index` after a drag. The whole list is spaced so inserts stay integers. */
export function taskOrderAt(index: number): number {
  return index * TASK_ORDER_STEP
}

/**
 * Where a task just added should sit.
 * Null while nothing has been ranked, so the legacy sort stays intact.
 * Once the list has ranks, the new task goes on top, where it is visible on a phone.
 */
export function orderForNewTask(tasks: readonly { order: number | null }[]): number | null {
  let min: number | null = null
  for (const task of tasks) {
    if (task.order === null) continue
    if (min === null || task.order < min) min = task.order
  }
  if (min === null) return null
  return Math.max(TASK_ORDER_MIN, min - TASK_ORDER_STEP)
}

/** Moves `activeId` to the position of `overId`. The same list comes back when either id is missing. */
export function moveTask(tasks: readonly Task[], activeId: string, overId: string): Task[] {
  const from = tasks.findIndex((task) => task.id === activeId)
  const to = tasks.findIndex((task) => task.id === overId)
  if (from < 0 || to < 0 || from === to) return [...tasks]
  const next = tasks.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

/**
 * Drops `nextVisible` into the slots those tasks already occupy inside `all`.
 * Tasks that are filtered out stay where they are, so a status filter does not scramble them.
 */
export function applyVisibleOrder(all: readonly Task[], nextVisible: readonly Task[]): Task[] {
  const wanted = new Set(nextVisible.map((task) => task.id))
  const queue = nextVisible.filter((task) => all.some((item) => item.id === task.id))
  let cursor = 0
  return all.map((task) => (wanted.has(task.id) ? queue[cursor++] ?? task : task))
}

function storedOrder(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) return null
  if (value < TASK_ORDER_MIN || value > TASK_ORDER_MAX) return null
  return value
}

/** The stored tasks plus any built-in task nobody has saved yet, which appears as a fresh to-do. */
export function withBuiltInTasks(tasks: readonly Task[]): Task[] {
  const missing = BUILT_IN_TASKS.filter((builtIn) => !tasks.some((task) => task.builtIn === builtIn.builtIn)).map((builtIn) => ({
    id: `builtin-${builtIn.builtIn}`,
    title: builtIn.title,
    description: builtIn.description,
    notes: '',
    status: 'todo' as const,
    assignee: '',
    monthsBefore: builtIn.monthsBefore,
    people: [],
    builtIn: builtIn.builtIn,
    order: null,
    urgent: false,
    addedByEmail: '',
    createdAt: '',
    updatedAt: '',
  }))
  return [...tasks, ...missing]
}

/** A built-in task shown before it was ever saved has an id that is not in storage yet. */
export function isUnsavedBuiltIn(task: Task): boolean {
  return task.id.startsWith('builtin-')
}
