import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useAppServices } from '../../app/useAppServices.ts'
import {
  compareExpenses,
  EXPENSE_CATEGORIES,
  expenseCategoryLabel,
  expenseTotal,
  formatShekels,
  normalizeExpense,
  parseShekels,
  shekelsInputValue,
  type Expense,
  type ExpenseCategoryId,
  type ExpenseDraft,
} from '../../domain/expenses.ts'
import { assignedRole, isCoupleOrOwner } from '../../domain/roles.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { Fab } from '../../ui/Fab.tsx'
import { messageFrom } from '../../ui/messageFrom.ts'
import { OverflowMenu } from '../../ui/OverflowMenu.tsx'
import { SimulationsPanel } from './SimulationsPanel.tsx'
import { committedVenue } from '../../domain/simulations.ts'
import { budgetSummary } from '../../domain/budget.ts'
import { ContractFiles } from '../../ui/ContractFiles.tsx'
import type { Venue } from '../../domain/venues.ts'
import { allSupplierTypes, packageLabel, MAKEUP_TYPE, type Supplier } from '../../domain/suppliers.ts'

type BudgetTab = 'simulation' | 'expenses'
const TAB_KEY = 'wedding-planner.budgetTab'

export function ExpensesPage() {
  const app = useAppServices()
  const [expenses, setExpenses] = useState<Expense[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [editing, setEditing] = useState<Expense | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Expense | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const manage = isCoupleOrOwner(app.wedding, app.user?.email ?? null)
  const [tab, setTab] = useState<BudgetTab>(() => {
    try {
      return localStorage.getItem(TAB_KEY) === 'expenses' ? 'expenses' : 'simulation'
    } catch {
      return 'simulation'
    }
  })

  function chooseTab(next: BudgetTab) {
    setTab(next)
    try {
      localStorage.setItem(TAB_KEY, next)
    } catch {
      // Remembering the tab is only a convenience.
    }
  }

  useEffect(() => {
    return app.expenses.subscribe(
      (next) => {
        setExpenses(next)
        setLoadError(null)
      },
      (failure) => setLoadError(messageFrom(failure)),
    )
  }, [app.expenses])

  const ordered = useMemo(() => (expenses ?? []).slice().sort(compareExpenses), [expenses])
  const [venues, setVenues] = useState<Venue[]>([])
  useEffect(() => app.venues.subscribe(setVenues), [app.venues])
  const venueLine = useMemo(() => committedVenue(venues, app.venueQuestions), [venues, app.venueQuestions])
  // Venue payments go towards the venue line, so with a chosen venue they are not added again.
  const venuePaid = expenseTotal(ordered.filter((expense) => expense.category === 'venue')) + (venueLine?.venue.deposit ?? 0)
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  useEffect(() => app.suppliers.subscribe(setSuppliers), [app.suppliers])
  // Every chosen supplier is a committed cost, shown as a fixed line and added to the total.
  const chosenSuppliers = useMemo(
    () => suppliers.filter((supplier) => supplier.status === 'chosen').sort((a, b) => b.price - a.price),
    [suppliers],
  )
  const typeLabel = (typeId: string) => allSupplierTypes(app.supplierTypes).find((type) => type.id === typeId)?.label ?? 'ספק'
  const summary = budgetSummary({ venueAmount: venueLine?.amount ?? null, venueDeposit: venueLine?.venue.deposit ?? 0, suppliers: chosenSuppliers, expenses: ordered })

  async function saveVenueDeposit(venue: Venue, value: string) {
    const deposit = value.trim() === '' ? 0 : Math.round(Number(value.replace(/[,₪\s]/g, '')) * 100)
    if (!Number.isFinite(deposit) || deposit === venue.deposit) return
    setError(null)
    try {
      await app.venues.update(venue.id, { ...venue, deposit })
    } catch (failure) {
      setError(messageFrom(failure))
    }
  }

  async function saveDeposit(supplier: Supplier, value: string) {
    const deposit = value.trim() === '' ? 0 : Math.round(Number(value.replace(/[,₪\s]/g, '')) * 100)
    if (!Number.isFinite(deposit) || deposit === supplier.deposit) return
    setError(null)
    try {
      await app.suppliers.update(supplier.id, { ...supplier, deposit })
    } catch (failure) {
      setError(messageFrom(failure))
    }
  }

  async function save(draft: ExpenseDraft) {
    setSaving(true)
    setError(null)
    try {
      if (editing && editing !== 'new') await app.expenses.update(editing.id, draft)
      else {
        await app.expenses.create(draft, {
          email: app.user?.email ?? '',
          name: app.user?.displayName ?? '',
          role: assignedRole(app.wedding, app.user?.email ?? null),
        })
      }
      setEditing(null)
    } catch (failure) {
      setError(messageFrom(failure))
      throw failure
    } finally {
      setSaving(false)
    }
  }

  async function remove(expense: Expense) {
    setError(null)
    try {
      await app.expenses.remove(expense.id)
    } catch (failure) {
      setError(messageFrom(failure))
    }
  }

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h1>תקציב</h1>
          <p>{tab === 'simulation' ? 'כמה החתונה תעלה, וכמה כל אורח צריך לשים כדי לכסות אותה.' : 'כל מה ששולם לחתונה, בשקלים.'}</p>
        </div>
      </header>
      {expenses !== null && (
        <BudgetOverview target={app.budgetTarget} expected={summary.expected} paid={summary.paid} onSaveTarget={manage ? app.onSetBudgetTarget : null} />
      )}
      <div className="sub-tabs" role="tablist" aria-label="חלקי התקציב">
        <button type="button" role="tab" aria-selected={tab === 'simulation'} onClick={() => chooseTab('simulation')}>סימולציה</button>
        <button type="button" role="tab" aria-selected={tab === 'expenses'} onClick={() => chooseTab('expenses')}>הוצאות</button>
      </div>
      {tab === 'simulation' && <SimulationsPanel manage={manage} />}
      {tab === 'expenses' && (
        <>
      {loadError && <p className="form-error" role="alert">{loadError}</p>}
      {error && !editing && <p className="form-error" role="alert">{error}</p>}
      {!manage && <p className="hint">צפייה בלבד. הוספה ועריכה שמורות לחתן, לכלה ולבעלים.</p>}
      {expenses === null ? (
        <p className="hint">טוען הוצאות…</p>
      ) : (
        <>
          {venueLine && (
            <article className="expense-card venue-expense" aria-label="עלות האולם">
              <div className="expense-copy">
                <h2>אולם: {venueLine.venueName}</h2>
                <p>{venueLine.offerLabel || 'לא נבחרה הצעה'}{venueLine.guests > 0 ? ` · לפי התחייבות ל־${venueLine.guests.toLocaleString('he-IL')} אורחים` : ''}</p>
                {venueLine.amount === null && (
                  <p className="cell-note">
                    {!venueLine.offerLabel ? 'בחרו בעמוד האולמות איזו הצעה סגרתם.' : venueLine.guests === 0 ? 'בהצעה אין מינימום אורחים, אז אין עדיין סכום התחייבות.' : 'להצעה אין עדיין מחיר לראש.'}
                  </p>
                )}
                <label className="deposit-field">
                  <span>שילמנו מקדמה (₪)</span>
                  <input
                    key={`venue:${venueLine.venue.deposit}`}
                    defaultValue={venueLine.venue.deposit ? String(venueLine.venue.deposit / 100) : ''}
                    inputMode="decimal"
                    placeholder="0"
                    disabled={!manage}
                    onBlur={(event) => void saveVenueDeposit(venueLine.venue, event.target.value)}
                    onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
                  />
                </label>
                {venueLine.amount !== null && venuePaid > 0 && (
                  <p className="cell-note">שולם {formatShekels(venuePaid)} · נשאר {formatShekels(Math.max(0, venueLine.amount - venuePaid))}</p>
                )}
                <ContractFiles owner={{ type: 'venue', id: venueLine.venue.id, kind: 'contract' }} manage={manage} />
                <ContractFiles owner={{ type: 'venue', id: venueLine.venue.id, kind: 'receipt' }} manage={manage} />
              </div>
              <strong className="expense-amount">{venueLine.amount !== null ? formatShekels(venueLine.amount) : '—'}</strong>
            </article>
          )}
          {chosenSuppliers.map((supplier) => (
            <article key={supplier.id} className="expense-card venue-expense" aria-label={`ספק שבחרנו: ${supplier.name}`}>
              <div className="expense-copy">
                <h2>{typeLabel(supplier.typeId)}: {supplier.name}</h2>
                <p>{supplier.typeId === MAKEUP_TYPE ? `${packageLabel(supplier.package)} · ` : ''}ספק שבחרנו · מתעדכן מעמוד הספקים</p>
                {supplier.price === 0 && <p className="cell-note">לספק עדיין אין מחיר. הוסיפו אותו בעמוד הספקים.</p>}
                <label className="deposit-field">
                  <span>שילמנו מקדמה (₪)</span>
                  <input
                    key={`${supplier.id}:${supplier.deposit}`}
                    defaultValue={supplier.deposit ? String(supplier.deposit / 100) : ''}
                    inputMode="decimal"
                    placeholder="0"
                    disabled={!manage}
                    onBlur={(event) => void saveDeposit(supplier, event.target.value)}
                    onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
                  />
                </label>
                {supplier.deposit > 0 && supplier.price > 0 && <p className="cell-note">נשאר לשלם {formatShekels(Math.max(0, supplier.price - supplier.deposit))}</p>}
                <ContractFiles owner={{ type: 'supplier', id: supplier.id, kind: 'contract' }} manage={manage} />
                <ContractFiles owner={{ type: 'supplier', id: supplier.id, kind: 'receipt' }} manage={manage} />
              </div>
              <strong className="expense-amount">{supplier.price > 0 ? formatShekels(supplier.price) : '—'}</strong>
            </article>
          ))}
          {ordered.length === 0 && (venueLine || chosenSuppliers.length > 0) ? null : ordered.length === 0 ? (
            <div className="empty">
              <h2>עדיין אין הוצאות</h2>
              <p>הוסיפו את התשלום הראשון, והסכום יתעדכן.</p>
            </div>
          ) : (
            <ul className="expense-list">
              {ordered.map((expense) => (
                <li key={expense.id} className="expense-card">
                  <div className="expense-copy">
                    <h2>{expense.title}</h2>
                    <p>
                      {expenseCategoryLabel(expense.category)}
                      {expense.paidOn ? ` · ${formatPaidOn(expense.paidOn)}` : ''}
                    </p>
                    {expense.notes && <p className="cell-note">{expense.notes}</p>}
                  </div>
                  <strong className="expense-amount">{formatShekels(expense.amount)}</strong>
                  {manage && (
                    <OverflowMenu label={`פעולות עבור ${expense.title}`}>
                      <button type="button" role="menuitem" onClick={() => setEditing(expense)}>עריכה</button>
                      <button type="button" role="menuitem" className="menu-danger" onClick={() => setDeleting(expense)}>מחיקה</button>
                    </OverflowMenu>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {manage && <Fab label="הוספת הוצאה" onClick={() => setEditing('new')} />}
        </>
      )}
      <Dialog open={deleting !== null} title="מחיקת הוצאה" onClose={() => setDeleting(null)}>
        {deleting && (
          <div className="stack-form">
            <p>למחוק את {deleting.title}?</p>
            <div className="form-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setDeleting(null)}>ביטול</button>
              <button type="button" className="btn btn-danger" onClick={() => { void remove(deleting); setDeleting(null) }}>מחיקה</button>
            </div>
          </div>
        )}
      </Dialog>
      <Dialog open={editing !== null} title={editing && editing !== 'new' ? 'עריכת הוצאה' : 'הוספת הוצאה'} onClose={() => setEditing(null)}>
        {editing && (
          <ExpenseForm
            key={editing === 'new' ? 'new' : editing.id}
            expense={editing === 'new' ? null : editing}
            saving={saving}
            onCancel={() => setEditing(null)}
            onSubmit={save}
          />
        )}
      </Dialog>
    </section>
  )
}

function ExpenseForm({
  expense,
  saving,
  onCancel,
  onSubmit,
}: {
  expense: Expense | null
  saving: boolean
  onCancel: () => void
  onSubmit: (draft: ExpenseDraft) => Promise<void>
}) {
  const [title, setTitle] = useState(expense?.title ?? '')
  const [amount, setAmount] = useState(expense ? shekelsInputValue(expense.amount) : '')
  const [category, setCategory] = useState<ExpenseCategoryId>(expense?.category ?? 'other')
  const [paidOn, setPaidOn] = useState(expense?.paidOn ?? '')
  const [notes, setNotes] = useState(expense?.notes ?? '')
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseShekels(amount)
    if (parsed === null) {
      setError('יש להזין סכום בשקלים, גדול מאפס.')
      return
    }
    try {
      await onSubmit(normalizeExpense({ title, amount: parsed, category, paidOn, notes }))
    } catch (failure) {
      setError(messageFrom(failure))
    }
  }

  return (
    <form className="stack-form" onSubmit={(event) => void handleSubmit(event)}>
      <label className="field">
        <span>על מה</span>
        <input value={title} onChange={(event) => setTitle(event.target.value)} />
      </label>
      <label className="field">
        <span>סכום בשקלים</span>
        <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" dir="ltr" className="ltr-field" />
      </label>
      <label className="field">
        <span>קטגוריה</span>
        <select value={category} onChange={(event) => setCategory(event.target.value as ExpenseCategoryId)}>
          {EXPENSE_CATEGORIES.map((item) => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>תאריך תשלום</span>
        <input type="date" value={paidOn} onChange={(event) => setPaidOn(event.target.value)} />
      </label>
      <label className="field">
        <span>הערה</span>
        <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>ביטול</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'שומר…' : 'שמירה'}</button>
      </div>
    </form>
  )
}

function formatPaidOn(value: string): string {
  const [year, month, day] = value.split('-')
  if (!year || !month || !day) return value
  return `${day}.${month}.${year}`
}

/**
 * The budget the couple set, what the deals they closed will cost, and what has been paid so far,
 * as nested bars: paid sits inside expected, which sits inside the budget.
 */
function BudgetOverview({ target, expected, paid, onSaveTarget }: {
  target: number
  expected: number
  paid: number
  onSaveTarget: ((value: number) => Promise<void>) | null
}) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const scale = Math.max(target, expected, 1)
  const width = (amount: number) => `${Math.min(100, (amount / scale) * 100)}%`
  const over = target > 0 && expected > target
  const percent = (amount: number) => (target > 0 ? ` · ${Math.round((amount / target) * 100)}%` : '')

  async function save() {
    const amount = value.trim() === '' ? 0 : Math.round(Number(value.replace(/[,₪\s]/g, '')) * 100)
    if (!onSaveTarget || !Number.isFinite(amount)) return
    try {
      setError(null)
      await onSaveTarget(amount)
      setEditing(false)
    } catch (failure) {
      setError(messageFrom(failure))
    }
  }

  return (
    <section className="panel budget-overview" aria-label="התקציב">
      <div className="budget-target">
        <div>
          <span className="budget-overview-label">התקציב שלנו</span>
          {editing ? (
            <form className="budget-target-form" onSubmit={(event) => { event.preventDefault(); void save() }}>
              <input value={value} inputMode="decimal" autoFocus placeholder="למשל 250000" onChange={(event) => setValue(event.target.value)} aria-label="התקציב בשקלים" />
              <button type="submit" className="btn btn-primary btn-small">שמירה</button>
              <button type="button" className="btn btn-ghost btn-small" onClick={() => setEditing(false)}>ביטול</button>
            </form>
          ) : (
            <strong className="budget-target-value">{target > 0 ? formatShekels(target) : 'עוד לא הגדרתם'}</strong>
          )}
        </div>
        {onSaveTarget && !editing && (
          <button type="button" className="btn btn-ghost btn-small" onClick={() => { setValue(target ? String(target / 100) : ''); setEditing(true) }}>
            {target > 0 ? 'שינוי' : 'הגדרת תקציב'}
          </button>
        )}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="budget-meter" role="img" aria-label={`תקציב ${formatShekels(target)}, צפוי לצאת ${formatShekels(expected)}, שולם ${formatShekels(paid)}`}>
        <span className={`budget-meter-expected${over ? ' is-over' : ''}`} style={{ width: width(expected) }} />
        <span className="budget-meter-paid" style={{ width: width(paid) }} />
        {target > 0 && expected > target && <span className="budget-meter-target" style={{ insetInlineStart: width(target) }} />}
      </div>
      <dl className="budget-figures">
        <div><dt><span className="swatch budget-swatch-paid" />שילמנו עד עכשיו</dt><dd>{formatShekels(paid)}{percent(paid)}</dd></div>
        <div><dt><span className={`swatch budget-swatch-expected${over ? ' is-over' : ''}`} />צפוי לצאת על מה שסגרנו</dt><dd>{formatShekels(expected)}{percent(expected)}</dd></div>
        {target > 0 && (
          <div className={over ? 'is-over' : 'is-left'}>
            <dt>{over ? 'חריגה מהתקציב' : 'נשאר בתקציב'}</dt>
            <dd>{formatShekels(Math.abs(target - expected))}</dd>
          </div>
        )}
      </dl>
    </section>
  )
}
