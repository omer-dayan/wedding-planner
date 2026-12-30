import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useAppServices } from '../../app/useAppServices.ts'
import { formatShekels } from '../../domain/expenses.ts'
import { isCoupleOrOwner } from '../../domain/roles.ts'
import {
  allSupplierTypes,
  BUILT_IN_SUPPLIER_TYPES,
  MAKEUP_PACKAGES,
  MAKEUP_TYPE,
  GETREADY_TYPE,
  getReadyLabel,
  getReadyPrice,
  packageLabel,
  type MakeupPackageId,
  compareSuppliers,
  createSupplierType,
  normalizeSupplier,
  SUPPLIER_STATUSES,
  supplierStatusLabel,
  type Supplier,
  type SupplierDraft,
  type SupplierStatusId,
  type SupplierType,
} from '../../domain/suppliers.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { Fab } from '../../ui/Fab.tsx'
import { messageFrom } from '../../ui/messageFrom.ts'
import { OverflowMenu } from '../../ui/OverflowMenu.tsx'
import { useAction } from '../../ui/useAction.ts'
import { VenuesPage } from '../venues/VenuesPage.tsx'
import { DealFiles } from '../../ui/DealFiles.tsx'

/** Venues are a built-in supplier type with their own richer page; they cannot be renamed or deleted. */
export const VENUES_TAB = 'venues'

const TAB_KEY = 'wedding-planner.supplierTab'

export function SuppliersPage() {
  const app = useAppServices()
  const manage = isCoupleOrOwner(app.wedding, app.user?.email ?? null)
  // The couple's own types, which they can rename and delete, and all types including the built-in ones.
  const storedTypes = app.supplierTypes
  const types = allSupplierTypes(storedTypes)
  const [suppliers, setSuppliers] = useState<Supplier[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [tab, setTab] = useState(() => {
    try {
      return localStorage.getItem(TAB_KEY) ?? ''
    } catch {
      return ''
    }
  })
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Supplier | null>(null)
  const [picking, setPicking] = useState<string | null>(null)
  const [typeDialog, setTypeDialog] = useState<SupplierType | 'new' | null>(null)
  const { busy, error, setError, run } = useAction()
  const [venueCount, setVenueCount] = useState(0)
  useEffect(() => app.venues.subscribe((next) => setVenueCount(next.length)), [app.venues])

  useEffect(() => app.suppliers.subscribe(
    (next) => {
      setSuppliers(next)
      setLoadError(null)
    },
    (failure) => setLoadError(messageFrom(failure)),
  ), [app.suppliers])

  const showVenues = tab === VENUES_TAB || !types.some((type) => type.id === tab)
  const active = showVenues ? null : types.find((type) => type.id === tab) ?? null
  const visible = useMemo(
    () => (suppliers ?? []).filter((supplier) => supplier.typeId === active?.id).sort(compareSuppliers),
    [suppliers, active],
  )
  const countFor = (typeId: string) => (suppliers ?? []).filter((supplier) => supplier.typeId === typeId).length

  function choose(id: string) {
    setTab(id)
    try {
      localStorage.setItem(TAB_KEY, id)
    } catch {
      // Remembering the tab is only a convenience.
    }
  }

  async function saveType(label: string) {
    if (!app.onSetSupplierTypes) return
    const save = app.onSetSupplierTypes
    return run(async () => {
      if (typeDialog === 'new') {
        const created = createSupplierType(label)
        await save([...storedTypes, created])
        choose(created.id)
      } else if (typeDialog) {
        await save(storedTypes.map((type) => (type.id === typeDialog.id ? { ...type, label } : type)))
      }
      setTypeDialog(null)
    })
  }

  async function removeType(type: SupplierType) {
    if (!app.onSetSupplierTypes) return
    if (countFor(type.id) > 0) {
      setError(`יש ספקים בסוג ${type.label}. מחקו או העבירו אותם קודם.`)
      return
    }
    const save = app.onSetSupplierTypes
    await run(() => save(storedTypes.filter((item) => item.id !== type.id)))
  }

  async function changeStatus(supplier: Supplier, status: SupplierStatusId) {
    setPicking(null)
    if (status === supplier.status) return
    const ok = await run(() => app.suppliers.update(supplier.id, { ...supplier, status }))
    // Choosing a place to get ready in needs the stay and the real number of companions, to know the final price.
    if (ok && status === 'chosen' && supplier.typeId === GETREADY_TYPE) setEditing({ ...supplier, status })
  }

  async function saveSupplier(draft: SupplierDraft) {
    const ok = await run(async () => {
      if (editing && editing !== 'new') await app.suppliers.update(editing.id, draft)
      else await app.suppliers.create(draft, app.user?.email ?? '')
    })
    if (ok) setEditing(null)
  }

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h1>ספקים</h1>
          <p>כל הספקים שאנחנו בודקים, לפי סוג ולפי שלב.</p>
        </div>
      </header>
      {loadError && <p className="form-error" role="alert">{loadError}</p>}
      {error && !editing && !typeDialog && <p className="form-error" role="alert">{error}</p>}
      {!manage && <p className="hint">צפייה בלבד. הוספה ועריכה שמורות לחתן, לכלה ולבעלים.</p>}

      <div className="supplier-tabs">
        <div className="chip-row" role="tablist" aria-label="סוגי ספקים">
          <button type="button" role="tab" aria-selected={showVenues} className={showVenues ? 'chip chip-on' : 'chip'} onClick={() => choose(VENUES_TAB)}>
            אולמות<span>{venueCount}</span>
          </button>
          {types.map((type) => (
            <button key={type.id} type="button" role="tab" aria-selected={type.id === active?.id} className={type.id === active?.id ? 'chip chip-on' : 'chip'} onClick={() => choose(type.id)}>
              {type.label}<span>{countFor(type.id)}</span>
            </button>
          ))}
          {manage && <button type="button" className="chip chip-add" onClick={() => setTypeDialog('new')}>+ סוג ספק</button>}
        </div>
        {manage && active && !BUILT_IN_SUPPLIER_TYPES.some((type) => type.id === active.id) && (
          <OverflowMenu label={`פעולות על ${active.label}`}>
            <button type="button" role="menuitem" onClick={() => setTypeDialog(active)}>שינוי שם</button>
            <button type="button" role="menuitem" className="menu-danger" onClick={() => void removeType(active)}>מחיקת הסוג</button>
          </OverflowMenu>
        )}
      </div>

      {showVenues ? (
        <VenuesPage embedded />
      ) : suppliers === null ? (
        <p className="hint">טוען ספקים…</p>
      ) : !active ? null : visible.length === 0 ? (
        <div className="empty">
          <h2>עדיין אין ספקים ב{active.label}</h2>
          <p>הוסיפו ספק עם שם ומחיר, והזיזו אותו בין השלבים.</p>
        </div>
      ) : (
        SUPPLIER_STATUSES.slice().sort((a, b) => order(a.id) - order(b.id)).map((status) => {
          const inStatus = visible.filter((supplier) => supplier.status === status.id)
          if (inStatus.length === 0) return null
          return (
            <section key={status.id} className="supplier-group">
              <h2>{status.label} <span>{inStatus.length}</span></h2>
              <ul className="supplier-list">
                {inStatus.map((supplier) => (
                  <li key={supplier.id} className={`supplier-card supplier-${supplier.status}`}>
                    <div className="supplier-copy">
                      <strong className={supplier.status === 'rejected' ? 'is-struck' : undefined}>{supplier.name}</strong>
                      <span>{supplier.price > 0 ? formatShekels(supplier.price) : 'בלי מחיר'}{supplier.typeId === MAKEUP_TYPE ? ` · ${packageLabel(supplier.package)}` : ''}{supplier.typeId === GETREADY_TYPE && supplier.status === 'chosen' ? ` · ${getReadyLabel(supplier.getReady)}` : ''}{supplier.phone ? ` · ${supplier.phone}` : ''}</span>
                      {supplier.typeId === MAKEUP_TYPE && <PackageSummary supplier={supplier} />}
                      {supplier.typeId === GETREADY_TYPE && <GetReadySummary supplier={supplier} />}
                      {supplier.status === 'chosen' && <DealFiles owner={{ type: 'supplier', id: supplier.id }} add={['contract']} manage={manage} />}
                      {supplier.notes && <span className="cell-note">{supplier.notes}</span>}
                    </div>
                    <div className="status-wrap">
                      <button type="button" className={`status-chip status-${supplier.status}`} disabled={!manage} aria-expanded={picking === supplier.id} onClick={() => setPicking((current) => (current === supplier.id ? null : supplier.id))}>
                        {supplier.status === 'chosen' ? '♥ ' : ''}{supplierStatusLabel(supplier.status)}
                      </button>
                      {picking === supplier.id && (
                        <div className="status-picker" role="listbox">
                          {SUPPLIER_STATUSES.map((item) => (
                            <button key={item.id} type="button" role="option" aria-selected={item.id === supplier.status} onClick={() => void changeStatus(supplier, item.id)}>
                              {item.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    {manage && (
                      <OverflowMenu label={`פעולות עבור ${supplier.name}`}>
                        <button type="button" role="menuitem" onClick={() => setEditing(supplier)}>עריכה</button>
                        <button type="button" role="menuitem" className="menu-danger" onClick={() => setDeleting(supplier)}>מחיקה</button>
                      </OverflowMenu>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )
        })
      )}

      {manage && active && <Fab label="הוספת ספק" onClick={() => { setError(null); setEditing('new') }} />}

      <Dialog open={editing !== null} title={editing && editing !== 'new' ? 'עריכת ספק' : `ספק חדש${active ? ` · ${active.label}` : ''}`} onClose={() => setEditing(null)}>
        {editing && active && (
          <SupplierForm
            key={editing === 'new' ? 'new' : editing.id}
            supplier={editing === 'new' ? null : editing}
            typeId={editing === 'new' ? active.id : editing.typeId}
            types={types}
            busy={busy}
            error={error}
            onCancel={() => setEditing(null)}
            onSubmit={saveSupplier}
          />
        )}
      </Dialog>

      <Dialog open={typeDialog !== null} title={typeDialog === 'new' ? 'סוג ספק חדש' : 'שינוי שם הסוג'} onClose={() => setTypeDialog(null)}>
        {typeDialog && (
          <TypeForm
            key={typeDialog === 'new' ? 'new' : typeDialog.id}
            initial={typeDialog === 'new' ? '' : typeDialog.label}
            busy={busy}
            error={error}
            onCancel={() => setTypeDialog(null)}
            onSubmit={saveType}
          />
        )}
      </Dialog>

      <Dialog open={deleting !== null} title="מחיקת ספק" onClose={() => setDeleting(null)}>
        {deleting && (
          <div className="stack-form">
            <p>למחוק את {deleting.name}?</p>
            <div className="form-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setDeleting(null)}>ביטול</button>
              <button type="button" className="btn btn-danger" onClick={() => { void run(() => app.suppliers.remove(deleting.id)); setDeleting(null) }}>מחיקה</button>
            </div>
          </div>
        )}
      </Dialog>
    </section>
  )
}

const ORDER: Record<SupplierStatusId, number> = { chosen: 0, liked: 1, scheduled: 2, want: 3, rejected: 4 }
const order = (status: SupplierStatusId) => ORDER[status]

function TypeForm({ initial, busy, error, onCancel, onSubmit }: {
  initial: string
  busy: boolean
  error: string | null
  onCancel: () => void
  onSubmit: (label: string) => Promise<unknown>
}) {
  const [label, setLabel] = useState(initial)
  return (
    <form className="stack-form" onSubmit={(event) => { event.preventDefault(); void onSubmit(label) }}>
      <label className="field">
        <span>שם הסוג</span>
        <input value={label} maxLength={40} autoFocus placeholder="למשל דיג׳יי, צלם, שמלת כלה" onChange={(event) => setLabel(event.target.value)} />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={busy || !label.trim()}>שמירה</button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>ביטול</button>
      </div>
    </form>
  )
}

function SupplierForm({ supplier, typeId, types, busy, error, onCancel, onSubmit }: {
  supplier: Supplier | null
  typeId: string
  types: readonly SupplierType[]
  busy: boolean
  error: string | null
  onCancel: () => void
  onSubmit: (draft: SupplierDraft) => Promise<void>
}) {
  const [name, setName] = useState(supplier?.name ?? '')
  const [type, setType] = useState(typeId)
  const [price, setPrice] = useState(supplier && supplier.price ? String(supplier.price / 100) : '')
  const shekels = (agorot: number) => (agorot ? String(agorot / 100) : '')
  const [packages, setPackages] = useState<Record<MakeupPackageId, string>>({
    base: shekels(supplier?.packages.base ?? 0),
    chuppah: shekels(supplier?.packages.chuppah ?? 0),
    full: shekels(supplier?.packages.full ?? 0),
  })
  const [chosenPackage, setChosenPackage] = useState<MakeupPackageId>(supplier?.package ?? 'base')
  const makeup = type === MAKEUP_TYPE
  const place = type === GETREADY_TYPE
  const offer = supplier?.getReady
  const [ready, setReady] = useState({
    base: shekels(offer?.base ?? 0),
    withStay: shekels(offer?.withStay ?? 0),
    included: offer?.included ? String(offer.included) : '',
    perExtra: shekels(offer?.perExtra ?? 0),
    companions: offer?.companions ? String(offer.companions) : '',
  })
  const [stay, setStay] = useState(offer?.stay ?? false)
  const [status, setStatus] = useState<SupplierStatusId>(supplier?.status ?? 'want')
  const [phone, setPhone] = useState(supplier?.phone ?? '')
  const [notes, setNotes] = useState(supplier?.notes ?? '')
  const [formError, setFormError] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const toAgorot = (value: string) => (value.trim() === '' ? 0 : Math.round(Number(value.replace(/[,₪\s]/g, '')) * 100))
    const prices = { base: toAgorot(packages.base), chuppah: toAgorot(packages.chuppah), full: toAgorot(packages.full) }
    const count = (value: string) => (value.trim() === '' ? 0 : Number(value))
    const getReady = { base: toAgorot(ready.base), withStay: toAgorot(ready.withStay), included: count(ready.included), perExtra: toAgorot(ready.perExtra), stay, companions: count(ready.companions) }
    try {
      setFormError(null)
      await onSubmit(normalizeSupplier({ name, typeId: type, price: toAgorot(price), packages: prices, package: chosenPackage, getReady, deposit: supplier?.deposit ?? 0, status, phone, notes }))
    } catch (failure) {
      setFormError(messageFrom(failure))
    }
  }

  return (
    <form className="stack-form" onSubmit={(event) => void submit(event)}>
      <label className="field">
        <span>שם הספק</span>
        <input value={name} maxLength={120} onChange={(event) => setName(event.target.value)} />
      </label>
      {place ? (
        <GetReadyFields ready={ready} stay={stay} status={status} onChange={(patch) => setReady((current) => ({ ...current, ...patch }))} onStay={setStay} />
      ) : makeup ? (
        <fieldset className="field package-prices">
          <legend>מחירים בהצעה (₪)</legend>
          {MAKEUP_PACKAGES.map((item) => (
            <label key={item.id} className="package-row">
              <span>{item.label}</span>
              <input value={packages[item.id]} inputMode="decimal" placeholder={item.id === 'base' ? 'למשל 2500' : 'אם יש'}
                onChange={(event) => setPackages((current) => ({ ...current, [item.id]: event.target.value }))} />
            </label>
          ))}
          <span className="package-choice-label">החבילה שבחרנו</span>
          <div className="segment" role="radiogroup" aria-label="החבילה שבחרנו">
            {MAKEUP_PACKAGES.map((item) => (
              <button key={item.id} type="button" role="radio" aria-checked={chosenPackage === item.id} className={chosenPackage === item.id ? 'segment-on' : undefined} onClick={() => setChosenPackage(item.id)}>
                {item.label}
              </button>
            ))}
          </div>
          <span className="hint">המחיר של החבילה שבחרתם הוא מה שייכנס לתקציב ולסימולציה.</span>
        </fieldset>
      ) : (
        <label className="field">
          <span>מחיר (₪)</span>
          <input value={price} inputMode="decimal" placeholder="למשל 8000" onChange={(event) => setPrice(event.target.value)} />
        </label>
      )}
      <label className="field">
        <span>סוג</span>
        <select value={type} onChange={(event) => setType(event.target.value)}>
          {types.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <label className="field">
        <span>שלב</span>
        <select value={status} onChange={(event) => setStatus(event.target.value as SupplierStatusId)}>
          {SUPPLIER_STATUSES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <label className="field">
        <span>טלפון</span>
        <input value={phone} inputMode="tel" dir="ltr" maxLength={40} onChange={(event) => setPhone(event.target.value)} />
      </label>
      <label className="field">
        <span>הערות</span>
        <textarea value={notes} rows={3} onChange={(event) => setNotes(event.target.value)} />
      </label>
      {(formError || error) && <p className="form-error" role="alert">{formError || error}</p>}
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'שומר…' : 'שמירה'}</button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>ביטול</button>
      </div>
    </form>
  )
}

/** "בסיס 2,500 · חופה 3,200 · מלא 4,000" with the chosen package in bold. */
function PackageSummary({ supplier }: { supplier: Supplier }) {
  const offered = MAKEUP_PACKAGES.filter((item) => supplier.packages[item.id] > 0)
  if (offered.length === 0) return null
  return (
    <span className="package-summary">
      {offered.map((item, index) => (
        <span key={item.id} className={item.id === supplier.package ? 'is-chosen' : undefined}>
          {index > 0 ? ' · ' : ''}{item.label} {formatShekels(supplier.packages[item.id])}
        </span>
      ))}
    </span>
  )
}

type ReadyFields = { base: string; withStay: string; included: string; perExtra: string; companions: string }

/** The offer of a place to get ready in, and once it is chosen, the stay and how many companions come. */
function GetReadyFields({ ready, stay, status, onChange, onStay }: {
  ready: ReadyFields
  stay: boolean
  status: SupplierStatusId
  onChange: (patch: Partial<ReadyFields>) => void
  onStay: (stay: boolean) => void
}) {
  const agorot = (value: string) => (value.trim() === '' ? 0 : Math.round(Number(value.replace(/[,₪\s]/g, '')) * 100))
  const offer = {
    base: agorot(ready.base), withStay: agorot(ready.withStay), perExtra: agorot(ready.perExtra),
    included: Number(ready.included) || 0, companions: Number(ready.companions) || 0, stay,
  }
  const total = getReadyPrice(offer)
  const extra = Math.max(0, offer.companions - offer.included)
  const row = (key: keyof ReadyFields, label: string, placeholder: string, numeric = false) => (
    <label className="package-row">
      <span>{label}</span>
      <input value={ready[key]} inputMode={numeric ? 'numeric' : 'decimal'} placeholder={placeholder} onChange={(event) => onChange({ [key]: event.target.value })} />
    </label>
  )
  return (
    <>
      <fieldset className="field package-prices">
        <legend>ההצעה</legend>
        {row('base', 'מחיר (₪)', 'למשל 3000')}
        {row('withStay', 'מחיר עם לינה (₪)', 'אם יש')}
        {row('included', 'מלוות כלולות במחיר', 'למשל 3', true)}
        {row('perExtra', 'כל מלווה נוספת (₪)', 'למשל 200')}
      </fieldset>
      <fieldset className={status === 'chosen' ? 'field package-prices ready-choice is-chosen' : 'field package-prices ready-choice'}>
        <legend>מה שבחרנו</legend>
        {offer.withStay > 0 && (
          <div className="segment" role="radiogroup" aria-label="לינה">
            <button type="button" role="radio" aria-checked={!stay} className={!stay ? 'segment-on' : undefined} onClick={() => onStay(false)}>בלי לינה</button>
            <button type="button" role="radio" aria-checked={stay} className={stay ? 'segment-on' : undefined} onClick={() => onStay(true)}>עם לינה</button>
          </div>
        )}
        {row('companions', 'כמה מלוות בפועל', offer.included ? String(offer.included) : '0', true)}
        <p className="ready-total">
          <span>
            {stay && offer.withStay > 0 ? 'עם לינה' : 'מחיר'} {formatShekels(stay && offer.withStay > 0 ? offer.withStay : offer.base)}
            {extra > 0 && offer.perExtra > 0 ? ` + ${extra} × ${formatShekels(offer.perExtra)}` : ''}
          </span>
          <strong>{formatShekels(total)}</strong>
        </p>
        <span className="hint">המחיר הסופי הוא מה שייכנס לתקציב ולסימולציה.</span>
      </fieldset>
    </>
  )
}

/** "3,000 · עם לינה 4,500 · 3 מלוות כלולות · מלווה נוספת 200" */
function GetReadySummary({ supplier }: { supplier: Supplier }) {
  const offer = supplier.getReady
  const parts = [
    offer.base > 0 ? `מחיר ${formatShekels(offer.base)}` : '',
    offer.withStay > 0 ? `עם לינה ${formatShekels(offer.withStay)}` : '',
    offer.included > 0 ? `${offer.included} מלוות כלולות` : '',
    offer.perExtra > 0 ? `מלווה נוספת ${formatShekels(offer.perExtra)}` : '',
  ].filter(Boolean)
  if (parts.length === 0) return null
  return <span className="package-summary">{parts.join(' · ')}</span>
}
