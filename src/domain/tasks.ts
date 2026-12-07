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
  if (errors.length > 0) throw new ValidationError(errors)
  const builtIn = BUILT_IN_TASKS.some((task) => task.builtIn === input.builtIn) ? input.builtIn : ''
  const people = [...new Set(input.people.map((email) => email.trim().toLowerCase()).filter((email) => email.includes('@') && email.length < 200))].slice(0, 20)
  return { title, description, notes, status: input.status, assignee, monthsBefore: months, people, builtIn }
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

const ORDER: Record<TaskStatusId, number> = { doing: 0, todo: 1, done: 2 }

/** Open tasks first, the ones due earliest (most months before the wedding) on top, undated last. */
export function compareTasks(left: Task, right: Task): number {
  const status = ORDER[left.status] - ORDER[right.status]
  if (status !== 0) return status
  const leftMonths = left.monthsBefore ?? -1
  const rightMonths = right.monthsBefore ?? -1
  return rightMonths - leftMonths || left.title.localeCompare(right.title, 'he')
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
