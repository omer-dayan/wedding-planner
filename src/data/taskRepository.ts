import { taskAddedInput, taskStatusInput } from '../domain/activity.ts'
import { normalizeTask, parseStoredTask, taskStatusLabel, type Task, type TaskDraft } from '../domain/tasks.ts'
import type { ActivityLogger } from './activityLog.ts'
import { createRecordRepository, localStore, type RecordRepository, type RecordSpec } from './records.ts'
import type { KeyValueStorage } from './storage.ts'

export type TaskRepository = RecordRepository<Task, TaskDraft, string>

export const taskSpec: RecordSpec<Task, TaskDraft, string> = {
  normalize: normalizeTask,
  author: (email) => ({ addedByEmail: email.trim().toLowerCase() }),
  // A built-in task is first saved when someone changes it, so that is reported as a status change.
  created: (task) => [task.builtIn ? taskStatusInput(task, taskStatusLabel(task.status)) : taskAddedInput(task)],
  updated: (before, after) => (before.status !== after.status ? [taskStatusInput(after, taskStatusLabel(after.status))] : []),
}

export function createLocalTaskRepository(storage: KeyValueStorage, key = 'wedding-planner.tasks.v1', logger?: ActivityLogger): TaskRepository {
  return createRecordRepository(localStore(storage, key, parseStoredTask, logger), taskSpec)
}
