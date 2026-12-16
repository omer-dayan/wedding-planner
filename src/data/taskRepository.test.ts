import { describe, expect, it } from 'vitest'
import { withBuiltInTasks, type TaskDraft } from '../domain/tasks.ts'
import { createMemoryStorage } from './storage.ts'
import { createLocalTaskRepository } from './taskRepository.ts'

const draft: TaskDraft = {
  title: 'לבחור דיג׳יי',
  description: '',
  notes: '',
  status: 'todo',
  assignee: '',
  monthsBefore: null,
  people: [],
  builtIn: '',
  order: null,
  urgent: false,
}

function read(repo: ReturnType<typeof createLocalTaskRepository>) {
  let tasks: { id: string; title: string; order: number | null; urgent: boolean; builtIn: string }[] = []
  repo.subscribe((next) => {
    tasks = next.map((task) => ({ id: task.id, title: task.title, order: task.order, urgent: task.urgent, builtIn: task.builtIn }))
  })()
  return tasks
}

describe('local task repository', () => {
  it('stores urgency and a custom order, including tasks that had neither', async () => {
    const storage = createMemoryStorage()
    const repo = createLocalTaskRepository(storage)
    const first = await repo.create({ ...draft, title: 'א' }, 'planner@example.com')
    const second = await repo.create({ ...draft, title: 'ב', urgent: true }, 'planner@example.com')
    expect(first).toMatchObject({ order: null, urgent: false })
    expect(second.urgent).toBe(true)

    await repo.saveOrder([second, first], 'planner@example.com')
    const again = read(createLocalTaskRepository(storage)).slice().sort((left, right) => (left.order ?? 0) - (right.order ?? 0))
    expect(again.map((task) => [task.title, task.order, task.urgent])).toEqual([
      ['ב', 0, true],
      ['א', 1000, false],
    ])

    await repo.update(first.id, { ...draft, title: 'א', notes: 'עודכן', order: 1000 })
    const kept = read(createLocalTaskRepository(storage)).find((task) => task.id === first.id)
    expect(kept).toMatchObject({ order: 1000, urgent: false, title: 'א' })
  })

  it('creates a built-in task the first time the list is ranked', async () => {
    const storage = createMemoryStorage()
    const repo = createLocalTaskRepository(storage)
    const added = await repo.create(draft, 'planner@example.com')
    const ranked = [...withBuiltInTasks([added])].sort((left, right) => left.title.localeCompare(right.title, 'he'))
    await repo.saveOrder(ranked, 'planner@example.com')
    const stored = read(repo)
    expect(stored.some((task) => task.builtIn === 'save-the-date' && task.order !== null)).toBe(true)
    expect(stored.filter((task) => task.builtIn === 'save-the-date')).toHaveLength(1)
  })
})
