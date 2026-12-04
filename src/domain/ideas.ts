import { ValidationError } from './errors.ts'

export const IDEA_TOPICS = ['save-the-date'] as const
export type IdeaTopic = (typeof IDEA_TOPICS)[number]

/** An idea for a task, such as a Save the date: a sketch or photo, a text, or both. */
export interface IdeaDraft {
  topic: IdeaTopic
  text: string
  /** A JPEG data URL, or '' for a text-only idea. */
  image: string
}

export interface Idea extends IdeaDraft {
  id: string
  addedByEmail: string
  addedByName: string
  createdAt: string
  updatedAt: string
}

export interface IdeaAuthor {
  email: string
  name: string
}

const MAX_IMAGE = 200_000

export function normalizeIdea(input: IdeaDraft): IdeaDraft {
  const text = input.text.trim()
  const image = input.image.trim()
  const errors: string[] = []
  if (!IDEA_TOPICS.includes(input.topic)) errors.push('idea-topic')
  if (!text && !image) errors.push('idea-empty')
  if (text.length > 2000) errors.push('notes-length')
  if (image && (!image.startsWith('data:image/') || image.length > MAX_IMAGE)) errors.push('idea-image')
  if (errors.length > 0) throw new ValidationError(errors)
  return { topic: input.topic, text, image }
}

export function parseStoredIdea(value: unknown): Idea | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string' || !record.id) return null
  const text = (field: unknown) => (typeof field === 'string' ? field : '')
  try {
    const draft = normalizeIdea({ topic: text(record.topic) as IdeaTopic, text: text(record.text), image: text(record.image) })
    return {
      id: record.id,
      ...draft,
      addedByEmail: text(record.addedByEmail),
      addedByName: text(record.addedByName),
      createdAt: text(record.createdAt) || new Date(0).toISOString(),
      updatedAt: text(record.updatedAt) || new Date(0).toISOString(),
    }
  } catch {
    return null
  }
}
