import { useEffect, useRef, useState } from 'react'
import { sealSummary } from '../data/widgetFeed.ts'
import type { Expense } from '../domain/expenses.ts'
import { isCoupleOrOwner } from '../domain/roles.ts'
import type { Supplier } from '../domain/suppliers.ts'
import type { Task } from '../domain/tasks.ts'
import type { Guest } from '../domain/types.ts'
import type { Venue } from '../domain/venues.ts'
import { widgetSummary } from '../domain/widgetSummary.ts'
import { useAppServices } from './useAppServices.ts'

const SETTLE_MS = 1500

/** Keeps the encrypted widget summary current while one of the couple has the app open. Renders nothing. */
export function WidgetPublisher() {
  const app = useAppServices()
  if (!app.wedding || !app.widgetFeeds || app.widgetKeys.length === 0) return null
  if (!isCoupleOrOwner(app.wedding, app.user?.email ?? null)) return null
  return <Publisher key={app.wedding.id} />
}

function Publisher() {
  const app = useAppServices()
  const [guests, setGuests] = useState<Guest[] | null>(null)
  const [tasks, setTasks] = useState<Task[] | null>(null)
  const [venues, setVenues] = useState<Venue[] | null>(null)
  const [expenses, setExpenses] = useState<Expense[] | null>(null)
  const [suppliers, setSuppliers] = useState<Supplier[] | null>(null)
  const sent = useRef(new Map<string, string>())

  // A list that cannot be read stays null, and then nothing is published rather than wrong totals.
  useEffect(() => app.guests.subscribe(setGuests, () => setGuests(null)), [app.guests])
  useEffect(() => app.tasks.subscribe(setTasks, () => setTasks(null)), [app.tasks])
  useEffect(() => app.venues.subscribe(setVenues, () => setVenues(null)), [app.venues])
  useEffect(() => app.expenses.subscribe(setExpenses, () => setExpenses(null)), [app.expenses])
  useEffect(() => app.suppliers.subscribe(setSuppliers, () => setSuppliers(null)), [app.suppliers])

  const ready = guests && tasks && venues && expenses && suppliers
  const summary = ready
    ? widgetSummary({ weddingDate: app.weddingDate, budgetTarget: app.budgetTarget, venueQuestions: app.venueQuestions, guests, tasks, venues, expenses, suppliers })
    : null
  const text = summary ? JSON.stringify(summary) : ''
  const keys = app.widgetKeys.join(' ')
  const feeds = app.widgetFeeds

  useEffect(() => {
    if (!text || !feeds) return
    // Several lists change together, so wait until they settle and write once.
    const timer = window.setTimeout(() => {
      for (const key of keys.split(' ')) {
        if (sent.current.get(key) === text) continue
        sent.current.set(key, text)
        void sealSummary(JSON.parse(text), key).then((sealed) => feeds.save(key, sealed)).catch((error: unknown) => {
          sent.current.delete(key)
          console.warn('Widget summary was not published', error)
        })
      }
    }, SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [text, keys, feeds])

  return null
}
