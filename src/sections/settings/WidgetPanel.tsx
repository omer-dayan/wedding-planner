import { useEffect, useRef, useState } from 'react'
import { useAppServices } from '../../app/useAppServices.ts'
import { MAX_WIDGET_KEYS, widgetCode, widgetKeyFromHash } from '../../domain/widgetKeys.ts'
import { useAction } from '../../ui/useAction.ts'

/** Links a Home Screen widget: the widget opens this page with its public key, and the couple approve it. */
export function WidgetPanel() {
  const app = useAppServices()
  const [pending, setPending] = useState(() => widgetKeyFromHash(window.location.hash))
  const [linked, setLinked] = useState(false)
  const { busy, error, run } = useAction()
  const panel = useRef<HTMLDivElement>(null)
  const save = app.onSetWidgetKeys
  const feeds = app.widgetFeeds

  useEffect(() => {
    const onChange = () => {
      const key = widgetKeyFromHash(window.location.hash)
      if (key) {
        setPending(key)
        setLinked(false)
      }
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])

  useEffect(() => {
    if (pending) panel.current?.scrollIntoView({ block: 'center' })
  }, [pending])

  if (!save || !feeds) return null

  function close() {
    setPending(null)
    window.history.replaceState(null, '', '#/settings')
  }

  const known = pending !== null && app.widgetKeys.includes(pending)
  const full = app.widgetKeys.length >= MAX_WIDGET_KEYS

  return (
    <div className="panel stack-form" ref={panel}>
      <h2>ווידג׳ט למסך הבית</h2>
      <p>הווידג׳ט מקבל תאריך, סיכומי הגעה, משימות פתוחות ותקציב, בלי שמות מוזמנים. הנתונים מוצפנים, ורק הווידג׳ט שאישרתם יכול לפתוח אותם. הם מתעדכנים כשהאפליקציה פתוחה אצל אחד מבני הזוג.</p>
      {pending && !known && (
        <>
          <p>לחבר את הווידג׳ט? ודאו שהקוד בווידג׳ט הוא <strong dir="ltr">{widgetCode(pending)}</strong>. אם לא לחצתם עכשיו על ״חיבור״ בווידג׳ט, בטלו.</p>
          {full && <p className="form-error" role="alert">כבר מחוברים {MAX_WIDGET_KEYS} ווידג׳טים. נתקו אחד כדי לחבר חדש.</p>}
          <div className="member-add">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || full}
              onClick={() => void run(() => save([...app.widgetKeys, pending])).then((ok) => {
                if (!ok) return
                setLinked(true)
                close()
              })}
            >
              {busy ? 'מחבר…' : 'חיבור'}
            </button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>ביטול</button>
          </div>
        </>
      )}
      {(linked || known) && <p className="hint" role="status">הווידג׳ט מחובר. השאירו את האפליקציה פתוחה כמה שניות, ואז רעננו את הווידג׳ט.</p>}
      {app.widgetKeys.length === 0 && !pending && <p className="hint">כדי לחבר, לחצו על ״חיבור״ בווידג׳ט.</p>}
      {app.widgetKeys.length > 0 && (
        <ul className="member-list">
          {app.widgetKeys.map((key) => (
            <li key={key} className="member-row">
              <span className="ltr-inline" dir="ltr">{widgetCode(key)}</span>
              <button
                type="button"
                className="btn btn-ghost btn-small"
                disabled={busy}
                aria-label={`ניתוק ווידג׳ט ${widgetCode(key)}`}
                onClick={() => {
                  setLinked(false)
                  // The key goes first, so no open app can publish again after the summary is deleted.
                  void run(async () => {
                    await save(app.widgetKeys.filter((item) => item !== key))
                    await feeds.remove(key)
                  })
                }}
              >
                ניתוק
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="form-error" role="alert">{error} אם זו ההתקנה הראשונה, ודאו שכללי Firestore המעודכנים פורסמו.</p>}
    </div>
  )
}
