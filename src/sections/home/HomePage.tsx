import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useAppServices } from '../../app/useAppServices.ts'
import { describeActivity, groupActivityByDay, relativeTime, type ActivityEvent } from '../../domain/activity.ts'
import { commentsForEvent, type ActivityComment } from '../../domain/activityComments.ts'
import { summarizeGuests } from '../../domain/stats.ts'
import type { Guest } from '../../domain/types.ts'
import { SideSplit } from '../guests/SideSplit.tsx'
import { isCoupleOrOwner, sideForRole } from '../../domain/roles.ts'
import { messageFrom } from '../../ui/messageFrom.ts'
import { markActivitySeen } from './seen.ts'
import { countdownParts, weddingMoment } from '../../domain/countdown.ts'
import { chosenWeddingDate, type Venue } from '../../domain/venues.ts'
import { formatDateHe } from '../../domain/blockedDates.ts'

export function HomePage() {
  const app = useAppServices()
  const [events, setEvents] = useState<ActivityEvent[] | null>(null)
  const [comments, setComments] = useState<ActivityComment[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [guests, setGuests] = useState(0)
  const [guestRows, setGuestRows] = useState<Guest[]>([])
  const [confirmed, setConfirmed] = useState(0)
  const [pending, setPending] = useState(0)
  const [declined, setDeclined] = useState(0)
  const [songs, setSongs] = useState(0)
  const [venueList, setVenueList] = useState<Venue[]>([])
  const [error, setError] = useState<string | null>(null)
  const [commentsError, setCommentsError] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)

  useEffect(() => app.activity.subscribe((page) => {
    setEvents(page.events)
    setHasMore(page.hasMore)
    setError(null)
  }, (failure) => setError(messageFrom(failure))), [app.activity])

  useEffect(() => (!isCoupleOrOwner(app.wedding, app.user?.email ?? null) ? undefined : app.activityComments.subscribe((next) => {
    setComments(next)
    setCommentsError(null)
  }, () => setCommentsError('התגובות לא נטענו. החשבון מחובר לחתונה, אבל כללי Firebase עדיין לא מאפשרים תגובות.'))), [app.activityComments, app.wedding, app.user?.email])

  useEffect(() => app.guests.subscribe((next) => {
    const stats = summarizeGuests(next)
    setGuestRows(next)
    setGuests(stats.overall.people)
    setConfirmed(stats.overall.attending)
    setPending(stats.overall.pending)
    setDeclined(stats.overall.declined)
  }), [app.guests])
  useEffect(() => app.songs.subscribe((next) => setSongs(next.length)), [app.songs])
  const [weddingDay, setWeddingDay] = useState('')
  useEffect(() => app.venues.subscribe((next) => {
    setVenueList(next)
    setWeddingDay(chosenWeddingDate(next))
  }), [app.venues])
  const venueImages = useMemo(() => new Map(venueList.map((venue) => [venue.id, venue.imageUrl])), [venueList])

  // Infinite scroll: when the end of the feed comes into view, load the next page.
  const sentinel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = sentinel.current
    if (!element || !hasMore) return
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting) || loadingMore) return
      setLoadingMore(true)
      void app.activity.loadMore().finally(() => setLoadingMore(false))
    }, { rootMargin: '400px 0px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [app.activity, hasMore, loadingMore, events])

  useEffect(() => {
    const newest = events?.[0]?.createdAt
    if (!newest) return
    markActivitySeen(app.wedding?.id ?? 'local', app.user?.email ?? 'local', newest)
  }, [app.user?.email, app.wedding?.id, events])

  const groups = useMemo(() => groupActivityByDay(events ?? []), [events])
  const countdownDate = weddingDay || app.weddingDate
  const myEmail = (app.user?.email ?? '').trim().toLowerCase()
  const couple = isCoupleOrOwner(app.wedding, app.user?.email ?? null)

  return (
    <section className="page home-page">
      <WeddingCountdown date={countdownDate} />
      {couple && (
      <div className="home-overview">
        <article className="panel home-guests" aria-label="מוזמנים">
          <h2>מוזמנים</h2>
          <dl>
            <div><dt>הוזמנו</dt><dd>{guests}</dd></div>
            <div className="is-yes"><dt>מגיעים</dt><dd>{confirmed}</dd></div>
            <div className="is-wait"><dt>ממתינים</dt><dd>{pending}</dd></div>
            <div className="is-no"><dt>לא מגיעים</dt><dd>{declined}</dd></div>
          </dl>
          <p className="home-guests-more">{songs} שירים · {venueList.length} אולמות</p>
        </article>
        <SideSplit guests={guestRows} stacked />
      </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      {commentsError && <p className="form-error" role="alert">{commentsError}</p>}
      <h2 className="home-feed-title">עדכונים</h2>
      {events === null ? (
        <p className="hint">טוען את העדכונים…</p>
      ) : events.length === 0 ? (
        <div className="empty">
          <h2>עדיין אין עדכונים</h2>
          <p>{couple ? 'כשמישהו מוסיף מוזמן, שיר או אולם, זה יופיע כאן.' : 'כאן יופיעו עדכונים על המשימות שאתם משויכים אליהן.'}</p>
        </div>
      ) : (
        groups.map((group) => (
          <section key={group.id} className="feed-day">
            <h3>{group.label}</h3>
            <ul className="feed-list">
              {group.events.map((event) => {
                const image = postImage(event, venueImages)
                return (
                  <li key={event.id} className="feed-post">
                    <header className="post-head">
                      <Avatar name={event.actorName} photoUrl={event.actorPhotoUrl} role={event.actorRole} />
                      <div>
                        <strong>{displayName(event.actorName)}</strong>
                        <p className="feed-meta">
                          <time dateTime={event.createdAt}>{relativeTime(event.createdAt)}</time>
                          <span aria-hidden="true">·</span>
                          <FeedIcon type={event.type} />
                        </p>
                      </div>
                    </header>
                    {image ? (
                      <>
                        <p className="post-text">{describeActivity(event)}</p>
                        <img className="post-image" src={image} alt="" loading="lazy" />
                      </>
                    ) : (
                      <div className={`post-color post-color-${event.entity}`}>
                        <p>{describeActivity(event)}</p>
                      </div>
                    )}
                    {couple && <FeedComments
                      eventId={event.id}
                      comments={commentsForEvent(comments, event.id)}
                      myEmail={myEmail}
                      onAdd={(text) => app.activityComments.add(event.id, text)}
                      onRemove={(id) => app.activityComments.remove(id)}
                    />}
                  </li>
                )
              })}
            </ul>
          </section>
        ))
      )}
      <div ref={sentinel} className="feed-sentinel" aria-hidden="true" />
      {loadingMore && <p className="hint feed-loading">טוען עוד עדכונים…</p>}
    </section>
  )
}

/** The picture that goes with a post: the venue's photo or the song's cover, when there is one. */
function postImage(event: ActivityEvent, venueImages: ReadonlyMap<string, string>): string {
  if (event.entity === 'venue') return venueImages.get(event.entityId) ?? ''
  if (event.type === 'song_added' || event.type === 'song_deleted') return event.details.artworkUrl.replace('100x100', '600x600')
  return ''
}

function FeedComments({
  eventId,
  comments,
  myEmail,
  onAdd,
  onRemove,
}: {
  eventId: string
  comments: ActivityComment[]
  myEmail: string
  onAdd: (text: string) => Promise<unknown>
  onRemove: (id: string) => Promise<void>
}) {
  const [draft, setDraft] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const open = expanded || comments.length > 0

  async function submit(event?: FormEvent) {
    event?.preventDefault()
    const text = draft.trim()
    if (busy || text === '') return
    setBusy(true)
    setError(null)
    setDraft('')
    try {
      await onAdd(text)
      setExpanded(true)
    } catch (failure) {
      setDraft(text)
      const detail = messageFrom(failure)
      setError(detail.includes('שותפים')
        ? 'התגובה לא נשמרה. אתם מחוברים, אבל צריך לפרסם את כללי Firebase כדי שתגובות יעבדו.'
        : detail)
    } finally {
      setBusy(false)
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      event.currentTarget.form?.requestSubmit()
    }
  }

  return (
    <div className="feed-comments" data-event={eventId}>
      <div className="feed-actions">
        <button
          type="button"
          className="text-button feed-action"
          onClick={() => {
            setExpanded(true)
            queueMicrotask(() => inputRef.current?.focus())
          }}
        >
          תגובה{comments.length > 0 ? ` · ${comments.length}` : ''}
        </button>
      </div>
      {open && (
        <>
          {comments.length > 0 && (
            <ul className="comment-list">
              {comments.map((comment) => (
                <li key={comment.id} className="comment-row">
                  <Avatar name={comment.actorName} photoUrl={comment.actorPhotoUrl} role={comment.actorRole} size="sm" />
                  <div className="comment-bubble">
                    <div className="comment-head">
                      <strong>{displayName(comment.actorName)}</strong>
                      <time dateTime={comment.createdAt}>{relativeTime(comment.createdAt)}</time>
                    </div>
                    <p className="comment-text">{comment.text}</p>
                    {(myEmail === '' || comment.actorEmail === myEmail) && (
                      <button
                        type="button"
                        className="text-button comment-delete"
                        onClick={() => {
                          void onRemove(comment.id).catch((failure) => setError(messageFrom(failure)))
                        }}
                      >
                        מחיקה
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <form className="comment-composer" onSubmit={(event) => void submit(event)}>
            <label className="sr-only" htmlFor={`comment-${eventId}`}>כתבו תגובה</label>
            <textarea
              id={`comment-${eventId}`}
              ref={inputRef}
              rows={1}
              value={draft}
              placeholder="כתבו תגובה…"
              disabled={busy}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
            />
            <button type="submit" className="btn btn-primary btn-small" disabled={busy || draft.trim() === ''}>
              {busy ? 'שולח…' : 'פרסום'}
            </button>
          </form>
          {error && <p className="form-error" role="alert">{error}</p>}
        </>
      )}
    </div>
  )
}

function Avatar({
  name,
  photoUrl,
  role,
  size = 'md',
}: {
  name: string
  photoUrl: string
  role: ActivityEvent['actorRole']
  size?: 'md' | 'sm'
}) {
  const initials = name.trim().includes('@')
    ? (name.split('@')[0]?.slice(0, 1) ?? '?')
    : name.trim().split(/\s+/).slice(0, 2).map((part) => part.slice(0, 1)).join('')
  const tone = role && sideForRole(role) === 'bride' ? 'bride' : 'groom'
  const className = `avatar${size === 'sm' ? ' avatar-sm' : ''} avatar-${tone}`
  if (photoUrl) return <img className={`avatar${size === 'sm' ? ' avatar-sm' : ''}`} src={photoUrl} alt="" />
  return <span className={className} aria-hidden="true">{initials || '?'}</span>
}

function displayName(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) return 'מישהו'
  if (trimmed.includes('@')) return trimmed.split('@')[0] || trimmed
  return trimmed.split(/\s+/)[0] || trimmed
}

function FeedIcon({ type }: { type: ActivityEvent['type'] }) {
  const label = type.startsWith('song') ? 'שיר' : type.startsWith('venue') ? 'אולם' : type.startsWith('member') || type === 'role_changed' ? 'שותף' : 'מוזמן'
  return <span className={`feed-icon feed-icon-${type.split('_')[0]}`} aria-label={label}>{iconFor(type)}</span>
}

function iconFor(type: ActivityEvent['type']): string {
  if (type.startsWith('song')) return '♪'
  if (type.startsWith('venue')) return '⌂'
  if (type === 'member_added' || type === 'role_changed') return '☺'
  if (type === 'rsvp_changed') return '✓'
  if (type === 'guests_imported') return '↓'
  if (type.endsWith('deleted')) return '×'
  return '+'
}

/** Months, days, hours, minutes and seconds until 19:30 on the wedding day, ticking every second. */
function WeddingCountdown({ date }: { date: string }) {
  const target = weddingMoment(date)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    if (!target) return
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [target?.getTime()])
  if (!target) return null
  const parts = countdownParts(target, now)
  const units = [
    ['months', 'חודשים'],
    ['days', 'ימים'],
    ['hours', 'שעות'],
    ['minutes', 'דקות'],
    ['seconds', 'שניות'],
  ] as const
  return (
    <section className="countdown-bar" aria-label={`ספירה לאחור לחתונה, ${formatDateHe(date)} ב־19:30`}>
      {parts.past ? (
        <p className="countdown-bar-past">מזל טוב! החתונה כבר הייתה</p>
      ) : (
        <>
          <span className="countdown-bar-title">עד החתונה</span>
          <ol className="countdown-bar-units" role="timer" aria-live="off">
            {units.map(([key, label]) => (
              <li key={key}>
                <strong>{String(parts[key]).padStart(2, '0')}</strong>
                <span>{label}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  )
}
