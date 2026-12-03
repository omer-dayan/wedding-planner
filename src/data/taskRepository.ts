import { normalizeTask, parseStoredTask, type Task, type TaskDraft } from '../domain/tasks.ts'
import { createRecordRepository, localStore, type RecordRepository, type RecordSpec } from './records.ts'
import type { KeyValueStorage } from './storage.ts'

export type TaskRepository = RecordRepository<Task, TaskDraft, string>

export const taskSpec: RecordSpec<Task, TaskDraft, string> = {
  normalize: normalizeTask,
  author: (email) => ({ addedByEmail: email.trim().toLowerCase() }),
}

export function createLocalTaskRepository(storage: KeyValueStorage, key = 'wedding-planner.tasks.v1'): TaskRepository {
  return createRecordRepository(localStore(storage, key, parseStoredTask), taskSpec)
}
