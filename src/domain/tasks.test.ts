import { describe, expect, it } from 'vitest'
import { compareTasks, isUnsavedBuiltIn, withBuiltInTasks, monthsBeforeLabel, normalizeTask, parseStoredTask, taskDueDate, type Task } from './tasks.ts'

const draft = { title: ' לבחור  דיג׳יי ', description: '', notes: '', status: 'todo' as const, assignee: ' כלה ', monthsBefore: 1, people: [] as string[], builtIn: '' as const }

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
})
