import { describe, expect, it } from 'vitest'
import { applyVisibleOrder, compareTasks, isUnsavedBuiltIn, moveTask, orderForNewTask, withBuiltInTasks, monthsBeforeLabel, normalizeTask, parseStoredTask, taskDueDate, type Task } from './tasks.ts'

const draft = { title: ' לבחור  דיג׳יי ', description: '', notes: '', status: 'todo' as const, assignee: ' כלה ', monthsBefore: 1, people: [] as string[], builtIn: '' as const, order: null, urgent: false }

describe('tasks', () => {
  it('cleans a task and rejects one without a title or with a bad due month', () => {
    expect(normalizeTask(draft)).toMatchObject({ title: 'לבחור דיג׳יי', assignee: 'כלה' })
    expect(() => normalizeTask({ ...draft, title: '' })).toThrow(/task-title/)
    expect(() => normalizeTask({ ...draft, monthsBefore: -1 })).toThrow(/task-months/)
    expect(parseStoredTask({ id: 't1', ...draft, status: 'bogus' })?.status).toBe('todo')
  })

  it('shows the built-in Save the date task until it is saved, and only once', () => {
    const shown = withBuiltInTasks([])
    expect(shown.map((task) => [task.title, task.builtIn, isUnsavedBuiltIn(task)])).toEqual([['Save the date', 'save-the-date', true]])
    const saved = { ...shown[0], id: 'real', status: 'doing' as const }
    expect(withBuiltInTasks([saved])).toEqual([saved])
    expect(normalizeTask({ ...draft, builtIn: 'bogus' as never }).builtIn).toBe('')
  })

  it('counts the due date back from the wedding day', () => {
    expect(taskDueDate(1, '2027-10-03')).toBe('2027-09-03')
    expect(taskDueDate(12, '2027-10-03')).toBe('2026-10-03')
    expect(taskDueDate(1, '2027-03-31')).toBe('2027-02-28')
    expect(taskDueDate(null, '2027-10-03')).toBe('')
    expect(taskDueDate(1, '')).toBe('')
    expect(monthsBeforeLabel(1)).toBe('חודש לפני החתונה')
  })

  it('lists tasks in progress first, then the ones due earliest, done last', () => {
    const make = (title: string, status: Task['status'], monthsBefore: number | null) => ({ ...draft, id: title, title, status, monthsBefore, addedByEmail: '', createdAt: '', updatedAt: '' })
    const sorted = [make('א', 'done', 9), make('ב', 'todo', 1), make('ג', 'todo', 6), make('ד', 'doing', 2)].sort(compareTasks)
    expect(sorted.map((task) => task.title)).toEqual(['ד', 'ג', 'ב', 'א'])
  })

  it('keeps a saved importance order, and reads tasks that have no order or urgency yet', () => {
    const make = (title: string, order: number | null, status: Task['status'] = 'todo') => ({ ...draft, id: title, title, status, order, monthsBefore: 1, addedByEmail: '', createdAt: '', updatedAt: '' })
    expect([make('ב', 2000), make('א', 0, 'done')].sort(compareTasks).map((task) => task.title)).toEqual(['א', 'ב'])
    expect([make('ג', null, 'doing'), make('א', 0, 'done')].sort(compareTasks).map((task) => task.title)).toEqual(['א', 'ג'])
    expect(parseStoredTask({ id: 'old', title: 'ישן', status: 'todo' })).toMatchObject({ order: null, urgent: false, title: 'ישן' })
    expect(parseStoredTask({ id: 'new', title: 'דחוף', status: 'doing', urgent: true, order: 1000, description: '', notes: '' })).toMatchObject({ urgent: true, order: 1000 })
    expect(parseStoredTask({ id: 'bad', title: 'עדיין', status: 'todo', order: 1.5, urgent: 'yes' })).toMatchObject({ order: null, urgent: false })
    expect(normalizeTask({ ...draft, urgent: true, order: -1000 })).toMatchObject({ urgent: true, order: -1000 })
    expect(() => normalizeTask({ ...draft, order: 1.5 })).toThrow(/task-order/)
  })

  it('moves tasks inside a filtered view without disturbing the ones that are hidden', () => {
    const make = (id: string, status: Task['status']) => ({ ...draft, id, title: id, status, addedByEmail: '', createdAt: '', updatedAt: '' })
    const all = [make('doing', 'doing'), make('a', 'todo'), make('b', 'todo'), make('done', 'done')]
    const visible = all.filter((task) => task.status === 'todo')
    const moved = applyVisibleOrder(all, moveTask(visible, 'b', 'a'))
    expect(moved.map((task) => task.id)).toEqual(['doing', 'b', 'a', 'done'])
    expect(orderForNewTask([{ order: null }, { order: null }])).toBeNull()
    expect(orderForNewTask([{ order: 0 }, { order: 1000 }])).toBe(-1000)
  })
})
