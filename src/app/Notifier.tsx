import { useEffect, useRef, useState } from 'react'
import { describeActivity, type ActivityEvent } from '../domain/activity.ts'
import type { ActivityComment } from '../domain/activityComments.ts'
import { notifiesComment, notifiesEvent } from '../domain/notifications.ts'
import { isCoupleOrOwner } from '../domain/roles.ts'
import { useAppServices } from './useAppServices.ts'

interface Toast {
  id: number
  title: string
  body: string
}

/**
 * Pops up new feed posts and replies while the app is open. In a background tab it uses the
 * browser's notifications when they are allowed; otherwise it shows a banner at the top.
 * There is no server, so nothing arrives while the app is fully closed.
 */
export function Notifier() {
  const app = useAppServices()
  const me = (app.user?.email ?? '').trim().toLowerCase()
  const couple = isCoupleOrOwner(app.wedding, app.user?.email ?? null)
  const [toast, setToast] = useState<Toast | null>(null)
  const events = useRef<ActivityEvent[]>([])
  const seenEvents = useRef<Set<string> | null>(null)
  const seenComments = useRef<Set<string> | null>(null)
  const comments = useRef<ActivityComment[]>([])

  function notify(title: string, body: string) {
    if (document.hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        const shown = new Notification(title, { body, icon: `${import.meta.env.BASE_URL}icon-192.png`, tag: `${title}:${body}`.slice(0, 64) })
        shown.onclick = () => {
          window.focus()
          window.location.hash = '#/home'
          shown.close()
        }
        return
      } catch {
        // Some phones only allow notifications from a service worker; fall back to the banner.
      }
    }
    setToast({ id: Date.now(), title, body })
  }

  useEffect(() => {
    if (!me) return
    seenEvents.current = null
    return app.activity.subscribe((page) => {
      events.current = page.events
      const known = seenEvents.current
      seenEvents.current = new Set([...(known ?? []), ...page.events.map((event) => event.id)])
      if (!known) return
      const fresh = page.events.filter((event) => !known.has(event.id) && notifiesEvent(event, me))
      if (fresh.length === 1) notify('עדכון חדש בחתונה', describeActivity(fresh[0]))
      else if (fresh.length > 1) notify('עדכונים חדשים בחתונה', `${fresh.length} עדכונים חדשים`)
    }, () => undefined)
  }, [app.activity, me])

  useEffect(() => {
    if (!me || !couple) return
    seenComments.current = null
    return app.activityComments.subscribe((next) => {
      const known = seenComments.current
      const earlier = comments.current
      comments.current = next
      seenComments.current = new Set(next.map((comment) => comment.id))
      if (!known) return
      for (const comment of next) {
        if (known.has(comment.id) || !notifiesComment(comment, me, events.current, earlier)) continue
        notify(`${comment.actorName.split(/\s+/)[0] || 'מישהו'} הגיב/ה`, comment.text)
      }
    }, () => undefined)
  }, [app.activityComments, me, couple])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 6000)
    return () => window.clearTimeout(timer)
  }, [toast])

  if (!toast) return null
  return (
    <button
      type="button"
      className="notify-toast"
      role="status"
      onClick={() => {
        setToast(null)
        window.location.hash = '#/home'
      }}
    >
      <strong>{toast.title}</strong>
      <span>{toast.body}</span>
    </button>
  )
}
