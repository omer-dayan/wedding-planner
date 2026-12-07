import type { ActivityEvent } from './activity.ts'
import type { ActivityComment } from './activityComments.ts'

const key = (email: string) => email.trim().toLowerCase()

/** A post's distribution list: whoever made the post, plus everyone who has commented on it. */
export function postSubscribers(event: Pick<ActivityEvent, 'id' | 'actorEmail'> | undefined, eventId: string, comments: readonly ActivityComment[]): Set<string> {
  const people = new Set<string>()
  if (event?.actorEmail) people.add(key(event.actorEmail))
  for (const comment of comments) if (comment.eventId === eventId && comment.actorEmail) people.add(key(comment.actorEmail))
  return people
}

/** Should `me` hear about this new comment? Not for my own comment; yes when I am on the post's list. */
export function notifiesComment(
  comment: ActivityComment,
  me: string,
  events: readonly Pick<ActivityEvent, 'id' | 'actorEmail'>[],
  earlierComments: readonly ActivityComment[],
): boolean {
  if (!me || key(comment.actorEmail) === key(me)) return false
  const event = events.find((item) => item.id === comment.eventId)
  return postSubscribers(event, comment.eventId, earlierComments).has(key(me))
}

/** Should `me` hear about this new post? Anything new in my feed that someone else did. */
export function notifiesEvent(event: Pick<ActivityEvent, 'actorEmail'>, me: string): boolean {
  return key(event.actorEmail) !== key(me)
}
