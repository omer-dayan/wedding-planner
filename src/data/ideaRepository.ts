import { normalizeIdea, parseStoredIdea, type Idea, type IdeaAuthor, type IdeaDraft } from '../domain/ideas.ts'
import { createRecordRepository, localStore, type RecordRepository, type RecordSpec } from './records.ts'
import type { KeyValueStorage } from './storage.ts'

export type IdeaRepository = RecordRepository<Idea, IdeaDraft, IdeaAuthor>

export const ideaSpec: RecordSpec<Idea, IdeaDraft, IdeaAuthor> = {
  normalize: normalizeIdea,
  author: (author) => ({ addedByEmail: author.email.trim().toLowerCase(), addedByName: author.name.trim() || author.email || 'מכשיר זה' }),
}

export function createLocalIdeaRepository(storage: KeyValueStorage, key = 'wedding-planner.ideas.v1'): IdeaRepository {
  return createRecordRepository(localStore(storage, key, parseStoredIdea), ideaSpec)
}
