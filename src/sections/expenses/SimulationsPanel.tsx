import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useAppServices } from '../../app/useAppServices.ts'
import { blockedOn } from '../../domain/blockedDates.ts'
import { formatShekels } from '../../domain/expenses.ts'
import {
  createExtra,
  paidExtras,
  emptySimulation,
  normalizeSimulation,
  simulate,
  type Simulation,
  type SimulationDraft,
  type SimulationExtra,
  type SimulationResult,
} from '../../domain/simulations.ts'
import { formatPortionPrice, portionQuote } from '../../domain/venuePrice.ts'
import { offerTitle, type Venue } from '../../domain/venues.ts'
import type { Guest } from '../../domain/types.ts'
import { allSupplierTypes, compareSuppliers, type Supplier } from '../../domain/suppliers.ts'
import { Fab } from '../../ui/Fab.tsx'
import type { Planned } from '../../domain/budgetPlan.ts'
import { messageFrom } from '../../ui/messageFrom.ts'
import { useAction } from '../../ui/useAction.ts'

/** People expected at the wedding: everyone not declined, children included. */
function expectedGuests(guests: readonly Guest[]): number {
  return guests
    .filter((guest) => guest.rsvp !== 'declined')
    .reduce((sum, guest) => sum + guest.partySize + guest.childrenSmall + guest.childrenOlder, 0)
}

/** Planned costs from the planning tab, as simulation lines. */
function plannedExtras(items: readonly Planned[]): SimulationExtra[] {
  return items
    .slice()
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
    .map((item) => ({ id: `plan_${item.id}`, label: `${item.title} (מתוכנן)`, amount: item.amount }))
}

const toShekels = (agorot: number) => (agorot ? String(agorot / 100) : '')
const toAgorot = (shekels: string) => (shekels.trim() === '' ? 0 : Math.round(Number(shekels.replace(/[,₪\s]/g, '')) * 100))

export function SimulationsPanel({ manage }: { manage: boolean }) {
  const app = useAppServices()
  const [simulations, setSimulations] = useState<Simulation[] | null>(null)
  const [venues, setVenues] = useState<Venue[]>([])
  const [guestCount, setGuestCount] = useState(0)
  const [paidLines, setPaid] = useState<SimulationExtra[]>([])
  const [planned, setPlanned] = useState<SimulationExtra[]>([])
  const [open, setOpen] = useState<Simulation | 'new' | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => app.simulations.subscribe(
    (next) => {
      setSimulations(next)
      setLoadError(null)
    },
    (failure) => setLoadError(messageFrom(failure)),
  ), [app.simulations])
  useEffect(() => app.venues.subscribe(setVenues), [app.venues])
  useEffect(() => app.guests.subscribe((next) => setGuestCount(expectedGuests(next))), [app.guests])
  useEffect(() => app.expenses.subscribe((next) => setPaid(paidExtras(next))), [app.expenses])
  useEffect(() => app.plans.subscribe((next) => setPlanned(plannedExtras(next)), () => setPlanned([])), [app.plans])
  // What was paid and what is planned count in every simulation, on top of its own extras.
  const paid = useMemo(() => [...paidLines, ...planned], [paidLines, planned])

  const ordered = useMemo(
    () => (simulations ?? []).slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [simulations],
  )

  if (open) {
    return (
      <SimulationEditor
        key={open === 'new' ? 'new' : open.id}
        saved={open === 'new' ? null : open}
        venues={venues}
        paid={paid}
        guestCount={guestCount}
        manage={manage}
        onClose={() => setOpen(null)}
      />
    )
  }

  return (
    <>
      {loadError && <p className="form-error" role="alert">{loadError}</p>}
      {simulations === null ? (
        <p className="hint">טוען סימולציות…</p>
      ) : ordered.length === 0 ? (
        <div className="empty">
          <h2>עדיין אין סימולציות</h2>
          <p>בחרו הצעה מאולם או מחיר לראש, הוסיפו ספקים, ותראו כמה כל אורח צריך לשים.</p>
          {manage && <button type="button" className="btn btn-primary" onClick={() => setOpen('new')}>סימולציה חדשה</button>}
        </div>
      ) : (
        <ul className="sim-list">
          {ordered.map((sim) => {
            const result = simulate(sim, venues, app.venueQuestions, paid)
            return (
              <li key={sim.id}>
                <button type="button" className="sim-card" onClick={() => setOpen(sim)}>
                  <span className="sim-card-copy">
                    <strong>{sim.name}</strong>
                    <span>{result.venueLabel} · {sim.guests.toLocaleString('he-IL')} אורחים · {sim.extras.length + paid.length} תוספות</span>
                  </span>
                  <span className="sim-card-numbers">
                    <strong>{formatShekels(result.total)}</strong>
                    <span>{formatShekels(result.perGuestToCover * 100)} לאורח</span>
                    {result.balance !== null && (
                      <span className={result.balance < 0 ? 'balance-negative' : 'balance-positive'} dir="ltr">
                        {result.balance < 0 ? '−' : '+'}{formatShekels(Math.abs(result.balance))}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {manage && <Fab label="סימולציה חדשה" onClick={() => setOpen('new')} />}
    </>
  )
}

function SimulationEditor({
  saved,
  venues,
  paid,
  guestCount,
  manage,
  onClose,
}: {
  saved: Simulation | null
  venues: readonly Venue[]
  paid: readonly SimulationExtra[]
  guestCount: number
  manage: boolean
  onClose: () => void
}) {
  const app = useAppServices()
  const start = saved ?? { ...emptySimulation(guestCount || 100), name: `סימולציה ${new Date().toLocaleDateString('he-IL')}` }
  const [name, setName] = useState(start.name)
  const [source, setSource] = useState<SimulationDraft['source']>(saved ? saved.source : venues.some((venue) => venue.offers.length > 0) ? 'offer' : 'manual')
  const [offerKey, setOfferKey] = useState(start.venueId ? `${start.venueId}|${start.offerId}` : '')
  const [perHead, setPerHead] = useState(toShekels(start.perHead))
  const [guests, setGuests] = useState(String(start.guests))
  const [expectedGift, setExpectedGift] = useState(toShekels(start.expectedGift))
  const [extras, setExtras] = useState<Array<{ id: string; label: string; amount: string }>>(
    start.extras.map((extra) => ({ id: extra.id, label: extra.label, amount: toShekels(extra.amount) })),
  )
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  useEffect(() => app.suppliers.subscribe((next) => setSuppliers(next.filter((supplier) => supplier.status !== 'rejected').sort(compareSuppliers))), [app.suppliers])

  function addSupplier(id: string) {
    const supplier = suppliers.find((item) => item.id === id)
    if (!supplier) return
    const type = allSupplierTypes(app.supplierTypes).find((item) => item.id === supplier.typeId)?.label
    const label = (type ? `${type}: ${supplier.name}` : supplier.name).slice(0, 60)
    setExtras((current) => [...current, { ...createExtra(), label, amount: supplier.price ? String(supplier.price / 100) : '' }])
  }
  const { busy, error, run } = useAction()

  const [venueId = '', offerId = ''] = offerKey.split('|')
  const draft: SimulationDraft = {
    name,
    source,
    venueId,
    offerId,
    perHead: toAgorot(perHead),
    guests: Math.round(Number(guests)),
    expectedGift: toAgorot(expectedGift),
    extras: extras.map((extra) => ({ id: extra.id, label: extra.label, amount: toAgorot(extra.amount) })),
  }
  const valid = Number.isFinite(draft.perHead) && Number.isFinite(draft.expectedGift) && draft.guests > 0 && draft.extras.every((extra) => Number.isFinite(extra.amount))
  const result = valid ? simulate(draft, venues, app.venueQuestions, paid) : null
  const chosenOffer = venues.find((venue) => venue.id === venueId)?.offers.find((offer) => offer.id === offerId)
  const blocked = chosenOffer ? blockedOn(app.blockedDates, chosenOffer.date) : null

  function updateExtra(id: string, patch: Partial<{ label: string; amount: string }>) {
    setExtras((current) => current.map((extra) => (extra.id === id ? { ...extra, ...patch } : extra)))
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    await run(async () => {
      const clean = normalizeSimulation(draft)
      if (saved) await app.simulations.update(saved.id, clean)
      else await app.simulations.create(clean, app.user?.email ?? '')
      onClose()
    })
  }

  async function remove() {
    if (!saved) return
    await run(async () => {
      await app.simulations.remove(saved.id)
      onClose()
    })
  }

  return (
    <form className="sim-editor" onSubmit={(event) => void save(event)}>
      <button type="button" className="btn btn-ghost btn-small sim-back" onClick={onClose}>→ כל הסימולציות</button>
      <label className="field">
        <span>שם הסימולציה</span>
        <input value={name} maxLength={80} disabled={!manage} onChange={(event) => setName(event.target.value)} />
      </label>

      <section className="panel sim-section">
        <h2>אולם</h2>
        <div className="segment" role="group" aria-label="מקור מחיר האולם">
          <button type="button" className={source === 'offer' ? 'segment-on' : undefined} disabled={!manage} onClick={() => setSource('offer')}>הצעה שקיבלנו</button>
          <button type="button" className={source === 'manual' ? 'segment-on' : undefined} disabled={!manage} onClick={() => setSource('manual')}>מחיר ידני</button>
        </div>
        {source === 'offer' ? (
          <label className="field">
            <span>הצעה</span>
            <select value={offerKey} disabled={!manage} onChange={(event) => setOfferKey(event.target.value)}>
              <option value="">בחרו הצעה</option>
              {venues.map((venue) => venue.offers.length > 0 && (
                <optgroup key={venue.id} label={venue.name}>
                  {venue.offers.map((offer) => {
                    const quote = portionQuote(app.venueQuestions, offer.answers, Number(guests) || guestCount, offer)
                    const isBlocked = blockedOn(app.blockedDates, offer.date)
                    return (
                      <option key={offer.id} value={`${venue.id}|${offer.id}`}>
                        {offerTitle(offer)}{quote ? ` · ${formatPortionPrice(quote.amount)}` : ' · בלי מחיר'}{isBlocked ? ' · תאריך חסום' : ''}
                      </option>
                    )
                  })}
                </optgroup>
              ))}
            </select>
          </label>
        ) : (
          <label className="field">
            <span>מחיר לראש (₪)</span>
            <input value={perHead} inputMode="decimal" disabled={!manage} onChange={(event) => setPerHead(event.target.value)} placeholder="למשל 450" />
          </label>
        )}
        {blocked && <p className="venue-offer-warning" role="alert">התאריך של ההצעה הזו חסום{blocked.reason ? `: ${blocked.reason}` : ''}</p>}
        <label className="field">
          <span>כמה באים</span>
          <input value={guests} inputMode="numeric" type="number" min={1} max={5000} disabled={!manage} onChange={(event) => setGuests(event.target.value)} />
        </label>
        {source === 'offer' && <p className="hint">המחיר לאולם מחושב לפי ההצעה: ההתחייבות, מדרגות המחיר ומס האולם שהוגדרו בה.</p>}
        {manage && guestCount > 0 && Number(guests) !== guestCount && (
          <button type="button" className="text-button" onClick={() => setGuests(String(guestCount))}>
            לפי רשימת המוזמנים: {guestCount.toLocaleString('he-IL')}
          </button>
        )}
      </section>

      <section className="panel sim-section">
        <h2>ספקים ותוספות</h2>
        {paid.some((extra) => !extra.id.startsWith('plan_')) && (
          <>
            <ul className="sim-paid" aria-label="מה שכבר שולם">
              {paid.filter((extra) => !extra.id.startsWith('plan_')).map((extra) => (
                <li key={extra.id}><span>{extra.label}</span><strong>{formatShekels(extra.amount)}</strong></li>
              ))}
            </ul>
            <p className="hint">נלקח אוטומטית מלשונית ההוצאות. תשלומים לאולם לא נספרים כאן, כי האולם כבר מחושב למעלה.</p>
          </>
        )}
        {paid.some((extra) => extra.id.startsWith('plan_')) && (
          <>
            <ul className="sim-paid sim-planned" aria-label="הוצאות מתוכננות">
              {paid.filter((extra) => extra.id.startsWith('plan_')).map((extra) => (
                <li key={extra.id}><span>{extra.label}</span><strong>{formatShekels(extra.amount)}</strong></li>
              ))}
            </ul>
            <p className="hint">נלקח אוטומטית מלשונית התכנון.</p>
          </>
        )}
        {extras.length === 0 && <p className="hint">דיג׳יי, צלם, שמלה, חליפה, הסעות…</p>}
        {extras.map((extra) => (
          <div key={extra.id} className="sim-extra">
            <input aria-label="שם התוספת" value={extra.label} maxLength={60} disabled={!manage} placeholder="למשל דיג׳יי" onChange={(event) => updateExtra(extra.id, { label: event.target.value })} />
            <input aria-label={`סכום עבור ${extra.label || 'התוספת'}`} value={extra.amount} inputMode="decimal" disabled={!manage} placeholder="₪" onChange={(event) => updateExtra(extra.id, { amount: event.target.value })} />
            {manage && (
              <button type="button" className="icon-btn" aria-label={`הסרת ${extra.label || 'התוספת'}`} onClick={() => setExtras((current) => current.filter((item) => item.id !== extra.id))}>×</button>
            )}
          </div>
        ))}
        {manage && (
          <div className="sim-add">
            {suppliers.length > 0 && (
              <select aria-label="הוספה מרשימת הספקים" value="" disabled={extras.length >= 40} onChange={(event) => addSupplier(event.target.value)}>
                <option value="">+ מהספקים</option>
                {allSupplierTypes(app.supplierTypes).map((type) => {
                  const ofType = suppliers.filter((supplier) => supplier.typeId === type.id)
                  return ofType.length > 0 && (
                    <optgroup key={type.id} label={type.label}>
                      {ofType.map((supplier) => (
                        <option key={supplier.id} value={supplier.id}>
                          {supplier.name}{supplier.price ? ` · ${formatShekels(supplier.price)}` : ''}{supplier.status === 'chosen' ? ' · נבחר' : ''}
                        </option>
                      ))}
                    </optgroup>
                  )
                })}
              </select>
            )}
            <button type="button" className="btn btn-ghost" disabled={extras.length >= 40} onClick={() => setExtras((current) => [...current, { ...createExtra(), amount: '' }])}>
              + הוספה ידנית
            </button>
          </div>
        )}
      </section>

      <section className="panel sim-section">
        <h2>מתנות</h2>
        <label className="field">
          <span>כמה אורח ישים בממוצע בפועל (₪)</span>
          <input value={expectedGift} inputMode="decimal" disabled={!manage} placeholder="למשל 500" onChange={(event) => setExpectedGift(event.target.value)} />
        </label>
      </section>

      {result ? <SimulationSummary result={result} extras={[...paid, ...draft.extras]} guests={draft.guests} /> : <p className="form-error" role="alert">יש להזין מספרים בשקלים ומספר אורחים.</p>}

      {error && <p className="form-error" role="alert">{error}</p>}
      {manage && (
        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'שומר…' : saved ? 'שמירת שינויים' : 'שמירת סימולציה'}</button>
          {saved && !confirmDelete && <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(true)}>מחיקה</button>}
          {saved && confirmDelete && <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void remove()}>למחוק את {saved.name}?</button>}
        </div>
      )}
    </form>
  )
}

/** A money line that is green when it is zero or more and red when it is below zero. */
function SignedRow({ label, amount, strong = false }: { label: string; amount: number; strong?: boolean }) {
  return (
    <div className={`${amount < 0 ? 'is-negative' : 'is-positive'}${strong ? ' is-total' : ''}`}>
      <dt>{label}</dt>
      <dd dir="ltr">{amount < 0 ? '−' : '+'}{formatShekels(Math.abs(amount))}</dd>
    </div>
  )
}

function SimulationSummary({ result, extras, guests }: { result: SimulationResult; extras: readonly SimulationExtra[]; guests: number }) {
  const venue = result.venueTotal ?? 0
  const share = (amount: number) => (result.total > 0 ? amount / result.total : 0)
  const percent = (amount: number) => `${Math.round(share(amount) * 100)}%`
  const rows = [
    { id: 'venue', label: result.venueLabel, amount: venue, group: 'venue' as const },
    ...extras.filter((extra) => extra.amount > 0).slice().sort((a, b) => b.amount - a.amount)
      .map((extra) => ({ id: extra.id, label: extra.label, amount: extra.amount, group: 'supplier' as const })),
  ]
  const largest = Math.max(...rows.map((row) => row.amount), 1)

  return (
    <section className="sim-summary" aria-label="תוצאות הסימולציה">
      {result.venueTotal === null && <p className="hint">להצעה שנבחרה אין עדיין מחיר לראש, אז האולם לא נספר.</p>}
      {result.venueLines.length > 1 && (
        <p className="hint">
          מחיר המנות לפי החוזה: {result.venueLines.map((line) => `${line.count.toLocaleString('he-IL')} × ${formatShekels(line.price)}`).join(' + ')}
        </p>
      )}
      {result.venueLines.length === 1 && result.venueLines[0].price > 0 && (
        <p className="hint">
          מחיר המנות לפי החוזה: {result.venueLines[0].count.toLocaleString('he-IL')} × {formatShekels(result.venueLines[0].price)}
        </p>
      )}
      {result.billedGuests > guests && (
        <p className="hint">
          האולם מחייב על {result.billedGuests.toLocaleString('he-IL')} מנות, {(result.billedGuests - guests).toLocaleString('he-IL')} יותר ממי שמגיע.
        </p>
      )}

      {result.total > 0 && (
        <article className="panel budget-split">
          <h2>התפלגות ההוצאות</h2>
          <div className="budget-bar" role="img" aria-label={`אולם ${percent(venue)}, ספקים ${percent(result.extrasTotal)}`}>
            {venue > 0 && <span className="budget-venue" style={{ flexGrow: venue }} title={`אולם · ${formatShekels(venue)} · ${percent(venue)}`} />}
            {result.extrasTotal > 0 && <span className="budget-supplier" style={{ flexGrow: result.extrasTotal }} title={`ספקים · ${formatShekels(result.extrasTotal)} · ${percent(result.extrasTotal)}`} />}
          </div>
          <ul className="budget-legend">
            <li><span className="swatch budget-venue" aria-hidden="true" />אולם <strong>{percent(venue)}</strong></li>
            <li><span className="swatch budget-supplier" aria-hidden="true" />ספקים <strong>{percent(result.extrasTotal)}</strong></li>
          </ul>
          <table className="budget-rows">
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} title={`${row.label} · ${formatShekels(row.amount)} · ${percent(row.amount)}`}>
                  <th scope="row">{row.label}</th>
                  <td className="budget-track">
                    <span className={row.group === 'venue' ? 'budget-venue' : 'budget-supplier'} style={{ width: `${(row.amount / largest) * 100}%` }} />
                  </td>
                  <td className="budget-amount">{formatShekels(row.amount)}</td>
                  <td className="budget-percent">{percent(row.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      )}
      <article className="panel sim-totals" aria-label="סיכום">
        <h2>סיכום</h2>
        <dl>
          <div><dt>הוצאות אולם</dt><dd>{formatShekels(venue)}</dd></div>
          <div><dt>הוצאות נוספות</dt><dd>{formatShekels(result.extrasTotal)}</dd></div>
          <div><dt>סך המתנות</dt><dd>{result.gifts === null ? 'מלאו ממוצע מתנה' : formatShekels(result.gifts)}</dd></div>
          {result.giftsMinusVenue !== null && <SignedRow label="מתנות פחות הוצאות האולם" amount={result.giftsMinusVenue} />}
          {result.balance !== null && <SignedRow label="מאזן כולל" amount={result.balance} strong />}
        </dl>
        <p className="hint">
          כדי שהמתנות יכסו את כל האירוע, כל אורח צריך לשים {formatShekels(result.perGuestToCover * 100)} (לפי {guests.toLocaleString('he-IL')} אורחים).
        </p>
      </article>
    </section>
  )
}
