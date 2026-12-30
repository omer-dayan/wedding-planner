import { useEffect, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import { useAppServices } from '../../app/useAppServices.ts'
import { budgetPlan, type Planned, type PlannedDraft } from '../../domain/budgetPlan.ts'
import { formatShekels, parseShekels, shekelsInputValue } from '../../domain/expenses.ts'
import { FAMILY_PALETTE } from '../../domain/songFamilies.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { messageFrom } from '../../ui/messageFrom.ts'
import { OverflowMenu } from '../../ui/OverflowMenu.tsx'

const COLORS = FAMILY_PALETTE.map((swatch) => swatch.color)
const SIZE = 260
const CENTER = SIZE / 2
const RADIUS = 92
const HOLE = 56

function point(angle: number, radius: number, center = CENTER): [number, number] {
  // 0 is at the top, going clockwise.
  const radians = ((angle - 90) * Math.PI) / 180
  return [center + radius * Math.cos(radians), center + radius * Math.sin(radians)]
}

/** A ring segment from one angle to another, in degrees. */
function wedge(from: number, to: number, outer = RADIUS, inner = HOLE): string {
  const sweep = Math.min(to - from, 359.99)
  const end = from + sweep
  const large = sweep > 180 ? 1 : 0
  const [x1, y1] = point(from, outer)
  const [x2, y2] = point(end, outer)
  const [x3, y3] = point(end, inner)
  const [x4, y4] = point(from, inner)
  return `M${x1} ${y1} A${outer} ${outer} 0 ${large} 1 ${x2} ${y2} L${x3} ${y3} A${inner} ${inner} 0 ${large} 0 ${x4} ${y4} Z`
}

/**
 * Planning what is still free in the budget: the pie is the budget minus what is committed, split among
 * planned costs. A cost bigger than what is left sticks out of the pie, because it does not fit.
 */
export function PlanningPanel({ target, committed, manage }: { target: number; committed: number; manage: boolean }) {
  const app = useAppServices()
  const [items, setItems] = useState<Planned[] | null>(null)
  const [editing, setEditing] = useState<Planned | 'new' | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => app.plans.subscribe(setItems, (failure) => setError(messageFrom(failure))), [app.plans])

  const plan = budgetPlan(target, committed, items ?? [])
  const colorOf = new Map(plan.slices.map((slice, index) => [slice.item.id, COLORS[index % COLORS.length]]))

  // The fitting items, then the free money, fill the ring. Items that do not fit are drawn pushed out of it.
  let angle = 0
  const ring: { key: string; path: string; color: string; label: string }[] = []
  for (const slice of plan.slices) {
    if (!slice.fits || plan.available === 0) continue
    const sweep = (slice.item.amount / plan.available) * 360
    ring.push({ key: slice.item.id, path: wedge(angle, angle + sweep), color: colorOf.get(slice.item.id)!, label: slice.item.title })
    angle += sweep
  }
  const freeStart = angle
  const outside = plan.slices.filter((slice) => !slice.fits)
  let outsideAngle = freeStart
  const popped = outside.map((slice, index) => {
    const share = plan.available > 0 ? slice.item.amount / plan.available : 0.25
    const sweep = Math.max(14, Math.min(share, 0.5) * 360)
    const from = outsideAngle
    outsideAngle += sweep
    const mid = from + sweep / 2
    const [dx, dy] = point(mid, 22 + index * 6, 0)
    return { key: slice.item.id, path: wedge(from, from + sweep, RADIUS + 6, HOLE + 10), dx, dy, color: colorOf.get(slice.item.id)!, label: slice.item.title }
  })

  async function save(draft: PlannedDraft) {
    if (editing && editing !== 'new') await app.plans.update(editing.id, draft)
    else await app.plans.create(draft, app.user?.email ?? '')
    setEditing(null)
  }

  async function remove(item: Planned) {
    setError(null)
    try {
      await app.plans.remove(item.id)
    } catch (failure) {
      setError(messageFrom(failure))
    }
  }

  return (
    <section className="planning">
      {target === 0 ? (
        <p className="hint">קבעו קודם תקציב למעלה. העוגה מראה כמה ממנו עוד פנוי אחרי מה שכבר התחייבתם אליו.</p>
      ) : (
        <div className="plan-chart">
          <svg viewBox={`-16 -16 ${SIZE + 32} ${SIZE + 32}`} role="img" aria-label={`פנויים לתכנון ${formatShekels(plan.available)}`}>
            <circle cx={CENTER} cy={CENTER} r={(RADIUS + HOLE) / 2} fill="none" stroke="var(--fill)" strokeWidth={RADIUS - HOLE} />
            {ring.map((part) => (
              <path key={part.key} d={part.path} fill={part.color}><title>{part.label}</title></path>
            ))}
            {popped.map((part) => (
              <g key={part.key} transform={`translate(${part.dx} ${part.dy})`} className="plan-popped">
                <path d={part.path} fill={part.color} />
                <path d={part.path} fill="url(#plan-hatch)" stroke="var(--no)" strokeWidth="2" strokeDasharray="5 4"><title>{`${part.label} – לא נכנס`}</title></path>
              </g>
            ))}
            <defs>
              <pattern id="plan-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="8" height="8" fill="rgba(255,255,255,0.35)" />
                <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(141,48,56,0.55)" strokeWidth="3" />
              </pattern>
            </defs>
            <text x={CENTER} y={CENTER - 6} textAnchor="middle" className="plan-center-label">{plan.available === 0 ? 'אין כסף פנוי' : 'עוד פנוי'}</text>
            <text x={CENTER} y={CENTER + 18} textAnchor="middle" className="plan-center-value">{formatShekels(plan.free)}</text>
          </svg>
          <dl className="plan-figures">
            <div><dt>תקציב</dt><dd>{formatShekels(target)}</dd></div>
            <div><dt>כבר התחייבנו</dt><dd>{formatShekels(committed)}</dd></div>
            <div className="is-total"><dt>נשאר לתכנן</dt><dd>{formatShekels(plan.available)}</dd></div>
            {plan.overflow > 0 && <div className="is-over"><dt>לא נכנס</dt><dd>{formatShekels(plan.overflow)}</dd></div>}
          </dl>
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="plan-list-head">
        <h2>הוצאות מתוכננות</h2>
        {manage && <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>הוספה</button>}
      </div>
      {items === null ? (
        <p className="hint">טוען…</p>
      ) : items.length === 0 ? (
        <p className="hint">עוד אין הוצאות מתוכננות. הוסיפו למשל שמלת כלה או טבעות, ותראו אם הן נכנסות בתקציב.</p>
      ) : (
        <ul className="plan-list">
          {plan.slices.map(({ item, fits }) => (
            <li key={item.id} className={fits ? 'plan-item' : 'plan-item is-out'} style={{ '--slice': colorOf.get(item.id) } as CSSProperties}>
              <span className="plan-dot" aria-hidden="true" />
              <div className="plan-copy">
                <strong>{item.title}</strong>
                <span>
                  {fits
                    ? plan.available > 0 ? `${Math.round((item.amount / plan.available) * 100)}% ממה שנשאר` : ''
                    : `לא נכנס · חסרים ${formatShekels(item.amount - plan.free)}`}
                </span>
              </div>
              <strong className="plan-amount">{formatShekels(item.amount)}</strong>
              {manage && (
                <OverflowMenu label={`פעולות עבור ${item.title}`}>
                  <button type="button" role="menuitem" onClick={() => setEditing(item)}>עריכה</button>
                  <button type="button" role="menuitem" className="menu-danger" onClick={() => void remove(item)}>מחיקה</button>
                </OverflowMenu>
              )}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={editing !== null} title={editing && editing !== 'new' ? 'עריכת הוצאה מתוכננת' : 'הוצאה מתוכננת'} onClose={() => setEditing(null)}>
        {editing && <PlannedForm key={editing === 'new' ? 'new' : editing.id} item={editing === 'new' ? null : editing} onCancel={() => setEditing(null)} onSubmit={save} />}
      </Dialog>
    </section>
  )
}

function PlannedForm({ item, onCancel, onSubmit }: { item: Planned | null; onCancel: () => void; onSubmit: (draft: PlannedDraft) => Promise<void> }) {
  const [title, setTitle] = useState(item?.title ?? '')
  const [amount, setAmount] = useState(item ? shekelsInputValue(item.amount) : '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseShekels(amount)
    if (parsed === null) {
      setError('יש להזין סכום בשקלים, גדול מאפס.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await onSubmit({ title, amount: parsed })
    } catch (failure) {
      setError(messageFrom(failure))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="stack-form" onSubmit={(event) => void handleSubmit(event)}>
      <label className="field">
        <span>על מה</span>
        <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="למשל שמלת כלה" autoFocus />
      </label>
      <label className="field">
        <span>כמה מתכננים (₪)</span>
        <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" dir="ltr" className="ltr-field" />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>ביטול</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'שומר…' : 'שמירה'}</button>
      </div>
    </form>
  )
}

