import {
  collection,
  doc,
  getCountFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
  type Firestore,
  type WriteBatch,
} from 'firebase/firestore'
import { emptyDetails, parseActivityEvent, type ActivityActor, type ActivityEvent, type ActivityInput } from '../domain/activity.ts'
import { timestampToIso } from './firestoreListeners.ts'
import { ACTIVITY_PAGE_SIZE, type ActivityRepository } from './activityLog.ts'

/**
 * The couple and the owner read every event. Everyone else reads only the events whose audience
 * names them, such as the tasks they are on; the security rules allow nothing more.
 */
export function createFirestoreActivityRepository(
  db: Firestore,
  weddingId: string,
  actor: () => ActivityActor,
  seesEverything: () => boolean = () => true,
): ActivityRepository {
  const activity = collection(db, 'weddings', weddingId, 'activity')
  const listeners = new Set<(page: { events: ActivityEvent[]; hasMore: boolean }) => void>()
  let shown = ACTIVITY_PAGE_SIZE
  let latest: { events: ActivityEvent[]; hasMore: boolean } = { events: [], hasMore: false }
  let stop = () => {}
  let listening = false

  function publish(events: ActivityEvent[], hasMore: boolean) {
    latest = { events, hasMore }
    for (const listener of listeners) listener(latest)
  }

  let mine: ActivityEvent[] = []
  const parse = (docs: Array<{ id: string; data: () => Record<string, unknown> }>) =>
    docs.flatMap((entry) => parseActivityEvent({ ...entry.data(), id: entry.id, createdAt: timestampToIso(entry.data().createdAt) }) ?? [])

  function restart(onError?: (error: unknown) => void) {
    stop()
    listening = true
    if (seesEverything()) {
      const page = query(activity, orderBy('createdAt', 'desc'), limit(shown))
      stop = onSnapshot(page, (snapshot) => publish(parse(snapshot.docs), snapshot.size >= shown), (error) => onError?.(error))
      return
    }
    // One member's events are few, so they are read whole and paged here; this needs no extra index.
    const email = actor().email.trim().toLowerCase()
    stop = onSnapshot(
      query(activity, where('audience', 'array-contains', email)),
      (snapshot) => {
        mine = parse(snapshot.docs).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        publish(mine.slice(0, shown), mine.length > shown)
      },
      (error) => onError?.(error),
    )
  }

  function stage(batch: WriteBatch, input: ActivityInput) {
    batch.set(doc(activity), activityFields(actor(), input))
  }

  return {
    actor,
    append(input) {
      const batch = writeBatch(db)
      stage(batch, input)
      void batch.commit()
    },
    stage,
    subscribe(listener, onError) {
      listeners.add(listener)
      listener(latest)
      if (!listening) restart(onError)
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0) {
          stop()
          listening = false
        }
      }
    },
    async loadMore() {
      shown += ACTIVITY_PAGE_SIZE
      if (!listening) return
      if (seesEverything()) restart()
      else publish(mine.slice(0, shown), mine.length > shown)
    },
    async countSince(since) {
      if (!seesEverything()) return mine.filter((event) => !since || event.createdAt > since).length
      const after = Timestamp.fromDate(since ? new Date(since) : new Date(0))
      const result = await getCountFromServer(query(activity, where('createdAt', '>', after)))
      return result.data().count
    },
  }
}

function activityFields(actor: ActivityActor, input: ActivityInput) {
  return {
    type: input.type,
    entity: input.entity,
    entityId: input.entityId,
    entityName: input.entityName.slice(0, 280),
    actorEmail: actor.email.trim().toLowerCase(),
    actorName: (actor.name.trim() || actor.email).slice(0, 180),
    actorRole: actor.role,
    actorPhotoUrl: actor.photoUrl.trim().slice(0, 900),
    createdAt: serverTimestamp(),
    details: emptyDetails(input.details),
    audience: (input.audience ?? []).map((email) => email.trim().toLowerCase()).slice(0, 40),
  }
}
