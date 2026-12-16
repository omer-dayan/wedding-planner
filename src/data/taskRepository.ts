import type { ActivityInput } from '../domain/activity.ts'
import { taskAddedInput, taskStatusInput } from '../domain/activity.ts'
import { isUnsavedBuiltIn, normalizeTask, parseStoredTask, taskOrderAt, taskStatusLabel, type Task, type TaskDraft } from '../domain/tasks.ts'
import type { ActivityLogger } from './activityLog.ts'
import { createRecordRepository, localStore, type RecordRepository, type RecordSpec, type RecordStore } from './records.ts'
import type { KeyValueStorage } from './storage.ts'

export interface TaskRepository extends RecordRepository<Task, TaskDraft, string> {
  /** Writes the importance order of the list. An unsaved built-in task is created in its new place. */
  saveOrder(entries: readonly Task[], authorEmail: string): Promise<void>
}

export const taskSpec: RecordSpec<Task, TaskDraft, string> = {
  normalize: normalizeTask,
  author: (email) => ({ addedByEmail: email.trim().toLowerCase() }),
  // A built-in task is first saved when someone changes it, so that is reported as a status change.
  created: (task) => [task.builtIn ? taskStatusInput(task, taskStatusLabel(task.status)) : taskAddedInput(task)],
  updated: (before, after) => (before.status !== after.status ? [taskStatusInput(after, taskStatusLabel(after.status))] : []),
}

async function persistTaskOrder(store: RecordStore<Task>, entries: readonly Task[], authorEmail: string): Promise<void> {
  const now = new Date().toISOString()
  const email = authorEmail.trim().toLowerCase()
  const set: Task[] = []
  const activity: ActivityInput[] = []
  for (let index = 0; index < entries.length; index += 1) {
    const task = entries[index]
    const order = taskOrderAt(index)
    if (isUnsavedBuiltIn(task)) {
      const item: Task = {
        id: crypto.randomUUID(),
        ...normalizeTask({ ...task, order }),
        addedByEmail: email,
        createdAt: now,
        updatedAt: now,
      }
      set.push(item)
      activity.push(...(taskSpec.created?.(item) ?? []))
      continue
    }
    if (task.order === order) continue
    let current: Task
    try {
      current = await store.get(task.id)
    } catch {
      continue
    }
    if (current.order === order) continue
    set.push({ ...current, order, updatedAt: now })
  }
  if (set.length > 0) await store.commit(set, [], activity)
}

export function createTaskRepository(store: RecordStore<Task>): TaskRepository {
  const records = createRecordRepository(store, taskSpec)
  return {
    ...records,
    saveOrder: (entries, authorEmail) => persistTaskOrder(store, entries, authorEmail),
  }
}

export function createLocalTaskRepository(storage: KeyValueStorage, key = 'wedding-planner.tasks.v1', logger?: ActivityLogger): TaskRepository {
  return createTaskRepository(localStore(storage, key, parseStoredTask, logger))
}
