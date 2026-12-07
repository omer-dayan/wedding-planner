import { useEffect, useRef, useState } from 'react'
import { useAppServices } from '../app/useAppServices.ts'
import { useHashSection } from '../app/useHashSection.ts'
import { sections } from '../sections/registry.tsx'
import { readLastSeen } from '../sections/home/seen.ts'
import { applyPalette } from '../domain/palette.ts'
import { Notifier } from '../app/Notifier.tsx'

const TAB_IDS = ['home', 'guests', 'music', 'suppliers', 'expenses', 'tasks'] as const

export function AppShell() {
  const app = useAppServices()
  const section = useHashSection()
  // Everyone has a home page; members who are not the couple see only the updates meant for them.
  const canSeeFeed = true
  const tabs = sections.filter((item) => TAB_IDS.includes(item.id as (typeof TAB_IDS)[number]) && (item.id !== 'home' || canSeeFeed))
  const current = sections.find((item) => item.id === (section === 'home' && !canSeeFeed ? 'guests' : section)) ?? sections[0]
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    applyPalette(app.palette)
  }, [app.palette])

  useEffect(() => {
    // Venues moved under suppliers; old #/venues links open that tab.
    if (window.location.hash.startsWith('#/venues')) {
      try {
        localStorage.setItem('wedding-planner.supplierTab', 'venues')
      } catch {
        // Only a convenience.
      }
      window.location.hash = '#/suppliers'
      return
    }
    if (!window.location.hash) {
      window.location.hash = canSeeFeed ? '#/home' : '#/guests'
      return
    }
    if (section === 'home' && !canSeeFeed) window.location.hash = '#/guests'
  }, [canSeeFeed, section])

  useEffect(() => {
    if (!canSeeFeed) return
    const scope = app.wedding?.id ?? 'local'
    const email = app.user?.email ?? 'local'
    let latest = 0
    // Counts every unseen update, not only the page of the feed that is loaded.
    const refresh = () => {
      if (window.location.hash.startsWith('#/home') || window.location.hash === '#home') {
        setUnread(0)
        return
      }
      const call = ++latest
      void app.activity.countSince(readLastSeen(scope, email)).then((count) => {
        if (call === latest) setUnread(count)
      }, () => undefined)
    }
    const stop = app.activity.subscribe(() => refresh())
    const onSeen = () => refresh()
    window.addEventListener('activity-seen', onSeen)
    return () => {
      stop()
      window.removeEventListener('activity-seen', onSeen)
    }
  }, [app.activity, app.user?.email, app.wedding?.id, canSeeFeed])

  if (!current) return null
  const Section = current.Component

  return (
    <div className="app-shell">
      <a className="skip-link" href="#content">דילוג לתוכן</a>
      <aside className="sidebar">
        <div className="sidebar-top">
          <div className="brand">
            <img className="brand-photo" src={`${import.meta.env.BASE_URL}couple.png`} alt="" />
            <p className="brand-title">{app.wedding?.name ?? 'החתונה שלנו'}</p>
          </div>
          <AccountMenu />
        </div>
        <nav className="nav" aria-label="ניווט ראשי">
          {sections.filter((item) => item.id !== 'home' || canSeeFeed).map((item) => (
            <a
              key={item.id}
              className={item.id === 'settings' ? 'nav-settings' : 'nav-section'}
              href={`#/${item.id}`}
              aria-current={item.id === current.id ? 'page' : undefined}
            >
              {item.label}
              {item.id === 'home' && unread > 0 && <span className="tab-badge">{unread > 9 ? '9+' : unread}</span>}
            </a>
          ))}
        </nav>
      </aside>
      <Notifier />
      <main className="content" id="content">
        <Section />
      </main>
      <nav className="section-tabs" aria-label="מעבר בין חלקי האפליקציה" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
        {tabs.map((item) => (
          <a key={item.id} href={`#/${item.id}`} aria-current={item.id === current.id ? 'page' : undefined}>
            <TabIcon id={item.id} />
            <span>{item.label}</span>
            {item.id === 'home' && unread > 0 && <span className="tab-badge">{unread > 9 ? '9+' : unread}</span>}
          </a>
        ))}
      </nav>
    </div>
  )
}

function AccountMenu() {
  const app = useAppServices()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const name = app.user?.displayName || 'ח'
  const initials = name.includes('@')
    ? name.slice(0, 1).toUpperCase()
    : name.trim().split(/\s+/).slice(0, 2).map((part) => part.slice(0, 1)).join('')

  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  return (
    <div className="account" ref={ref}>
      <button type="button" className="avatar-button" aria-label="תפריט חשבון" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {app.user?.photoUrl ? <img src={app.user.photoUrl} alt="" /> : <span>{initials || 'ח'}</span>}
      </button>
      {open && (
        <div className="account-menu" role="menu">
          <a href="#/settings" role="menuitem" onClick={() => setOpen(false)}>הגדרות</a>
          <p className="account-email">{app.mode === 'local' ? 'שמירה מקומית במכשיר זה' : app.user?.email}</p>
          {app.onSignOut && (
            <button type="button" role="menuitem" onClick={() => void app.onSignOut?.()}>התנתקות</button>
          )}
        </div>
      )}
    </div>
  )
}

function TabIcon({ id }: { id: string }) {
  if (id === 'home') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z" fill="currentColor" /></svg>
  if (id === 'music') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 17.5a2.5 2.5 0 1 1-2-2.45V6.2l10-2v9.35a2.5 2.5 0 1 1-2-2.45V6.8l-6 1.2v9.5z" fill="currentColor" /></svg>
  if (id === 'suppliers') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6a2 2 0 0 1 2 2v1h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h2V6a2 2 0 0 1 2-2zm0 3h6V6H9zm-4 5v2h14v-2z" fill="currentColor" /></svg>
  if (id === 'tasks') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm2.3 7.3-1.4 1.4L9 15.8l6.1-6.1-1.4-1.4L9 13z" fill="currentColor" /></svg>
  if (id === 'expenses') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm1 4h10v2H7zm0 4h6v2H7zm8 1.2 1.4 1.4 2.6-2.6 1.2 1.2-3.8 3.8-2.6-2.6z" fill="currentColor" /></svg>
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 11a3 3 0 1 1 0-6 3 3 0 0 1 0 6zm8 1a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5zM3 19c0-2.5 2.2-4 5-4s5 1.5 5 4v1H3zm11 .5c.2-1.6 1.4-3 3.2-3.5 1.6.3 2.8 1.5 2.8 3.5V20h-6z" fill="currentColor" /></svg>
}
