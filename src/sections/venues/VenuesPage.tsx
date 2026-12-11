import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useAppServices } from '../../app/useAppServices.ts'
import {
  canManageVenues,
  compareVenues,
  createVenueOffer,
  normalizeTikTokUrl,
  normalizeVenue,
  offerTitle,
  tiktokAppSearchUrl,
  tiktokVideoId,
  tiktokWebVideoSearchUrl,
  VENUE_STATUSES,
  venueStatusLabel,
  venueVideoQuery,
  type Venue,
  type VenueDraft,
  type VenueOffer,
  type VenueStatusId,
} from '../../domain/venues.ts'
import { basePrice, formatMoney } from '../../domain/venuePrice.ts'
import { distanceKm, formatDistance, type FamilyPlace } from '../../domain/geo.ts'
import { geocodeInIsrael } from '../../data/geocode.ts'
import { blockedOn, type BlockedDate } from '../../domain/blockedDates.ts'
import { BlockedDatesPanel } from './BlockedDatesPanel.tsx'
import { VenueMap } from './VenueMap.tsx'
import type { PriceTier } from '../../domain/pricing.ts'
import { pricePartOf, type VenueQuestion } from '../../domain/venueQuestions.ts'
import { compressImageFile } from '../../ui/compressImage.ts'
import { Fab } from '../../ui/Fab.tsx'
import { OverflowMenu } from '../../ui/OverflowMenu.tsx'
import { messageFrom } from '../../ui/messageFrom.ts'
import { Dialog } from '../../ui/Dialog.tsx'

/** The venues list. Inside the suppliers page it drops its own title, since the suppliers tabs name it. */
export function VenuesPage({ embedded = false }: { embedded?: boolean }) {
  const app = useAppServices()
  const [venues, setVenues] = useState<Venue[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [status, setStatus] = useState<VenueStatusId | 'all'>('all')
  const [editing, setEditing] = useState<Venue | 'new' | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [picking, setPicking] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<Venue | null>(null)
  const [choosing, setChoosing] = useState<Venue | null>(null)
  const [mapView, setMapView] = useState(false)
  const [datesView, setDatesView] = useState(false)
  const [placingId, setPlacingId] = useState<string | null>(null)
  const [focus, setFocus] = useState<{ lat: number; lng: number } | null>(null)
  const manage = canManageVenues(app.wedding, app.user?.email ?? null)
  const locating = useRef(new Set<string>())
  const moveVenue = useCallback(async (venue: Venue, lat: number, lng: number) => {
    try {
      await app.venues.update(venue.id, { ...venue, lat, lng })
    } catch (failure) {
      setError(messageFrom(failure))
    }
  }, [app.venues])
  const placeSelected = useCallback(async (lat: number, lng: number) => {
    const venue = (venues ?? []).find((item) => item.id === placingId)
    if (!venue) return
    await moveVenue(venue, lat, lng)
  }, [venues, placingId, moveVenue])
  const startPlacing = useCallback(async (venue: Venue) => {
    setMapView(true)
    setPlacingId(venue.id)
    setError(null)
    if (venue.lat != null && venue.lng != null) {
      setFocus({ lat: venue.lat, lng: venue.lng })
      return
    }
    const found = await geocodeInIsrael([venue.city, venue.name].filter(Boolean).join(' '))
    if (found) setFocus({ lat: found.lat, lng: found.lng })
  }, [])

  useEffect(() => {
    if (!manage || !venues) return
    let cancelled = false
    async function locate() {
      for (const venue of venues ?? []) {
        if (cancelled || venue.lat != null || locating.current.has(venue.id)) continue
        locating.current.add(venue.id)
        const place = await geocodeInIsrael([venue.name, venue.city].filter(Boolean).join(' '))
        if (!place || cancelled) continue
        try {
          await app.venues.update(venue.id, { ...venue, lat: place.lat, lng: place.lng })
        } catch (failure) {
          if (!cancelled) setError(messageFrom(failure))
        }
      }
    }
    void locate()
    return () => { cancelled = true }
  }, [venues, manage, app.venues])

  useEffect(() => {
    return app.venues.subscribe(
      (next) => {
        setVenues(next)
        setLoadError(null)
      },
      (failure) => setLoadError(messageFrom(failure)),
    )
  }, [app.venues])

  const visible = useMemo(
    () => (venues ?? []).filter((venue) => status === 'all' || venue.status === status).sort(compareVenues),
    [venues, status],
  )
  const counts = useMemo(() => {
    const next = new Map<VenueStatusId | 'all', number>([['all', venues?.length ?? 0]])
    for (const item of VENUE_STATUSES) next.set(item.id, 0)
    for (const venue of venues ?? []) next.set(venue.status, (next.get(venue.status) ?? 0) + 1)
    return next
  }, [venues])

  async function save(draft: VenueDraft) {
    setSaving(true)
    setError(null)
    try {
      if (editing && editing !== 'new') await app.venues.update(editing.id, draft)
      else await app.venues.create(draft, app.user?.email ?? '')
      setEditing(null)
    } catch (failure) {
      setError(messageFrom(failure))
      throw failure
    } finally {
      setSaving(false)
    }
  }

  async function changeStatus(venue: Venue, next: VenueStatusId, chosenOfferId = venue.chosenOfferId) {
    setPicking(null)
    // Choosing a venue with several offers asks which offer was taken; one offer is taken as is.
    if (next === 'chosen' && venue.offers.length > 1 && !venue.offers.some((offer) => offer.id === chosenOfferId)) {
      setChoosing(venue)
      return
    }
    const offerId = next === 'chosen' ? (venue.offers.length === 1 ? venue.offers[0].id : chosenOfferId) : ''
    if (next === venue.status && offerId === venue.chosenOfferId) return
    setError(null)
    try {
      await app.venues.update(venue.id, { ...venue, status: next, chosenOfferId: offerId })
    } catch (failure) {
      setError(messageFrom(failure))
    }
  }

  async function remove(venue: Venue) {
    setError(null)
    try {
      await app.venues.remove(venue.id)
    } catch (failure) {
      setError(messageFrom(failure))
    }
  }

  return (
    <section className={`${embedded ? 'venues-embedded' : 'page'}${mapView ? ' page-map' : ''}`}>
      {datesView && (
        <BlockedDatesPanel
          dates={app.blockedDates}
          manage={manage}
          onSave={app.onSetBlockedDates}
          onBack={() => setDatesView(false)}
        />
      )}
      {mapView && venues && (
        <div className="venue-map-screen">
          <VenueMap
            venues={venues}
            places={app.familyPlaces}
            manage={manage}
            placing={placingId !== null}
            focus={focus}
            onMove={(venue, lat, lng) => void moveVenue(venue, lat, lng)}
            onPlace={(lat, lng) => void placeSelected(lat, lng)}
          />
          {manage && (
            <div className="map-place-bar">
              <p>{placingId ? `לחצו על המפה כדי לסמן את ${venues.find((item) => item.id === placingId)?.name ?? 'האולם'}.` : 'בחרו אולם, ואז לחצו על המפה במקום שלו.'}</p>
              <div className="chip-row">
                {venues.map((venue) => (
                  <button
                    key={venue.id}
                    type="button"
                    className={placingId === venue.id ? 'chip chip-on' : 'chip'}
                    aria-pressed={placingId === venue.id}
                    onClick={() => void startPlacing(venue)}
                  >
                    {venue.name}{venue.lat == null ? '' : ' ✓'}
                  </button>
                ))}
              </div>
            </div>
          )}
          {error && <p className="form-error map-banner" role="alert">{error}</p>}
        </div>
      )}
      {mapView && venues === null && <p className="hint">{loadError ?? 'טוען אולמות…'}</p>}
      {!mapView && !datesView && (
        <>
      <header className={embedded ? 'venues-toolbar' : 'page-header'}>
        {!embedded && (
          <div>
            <h1>אולמות</h1>
          </div>
        )}
        <button type="button" className="btn btn-ghost" onClick={() => setDatesView(true)}>
          תאריכים חסומים{app.blockedDates.length > 0 ? ` (${app.blockedDates.length})` : ''}
        </button>
      </header>
      {loadError && <p className="form-error" role="alert">{loadError}</p>}
      {error && !editing && <p className="form-error" role="alert">{error}</p>}
      {!manage && <p className="hint">צפייה בלבד. הוספה ועריכה שמורות לחתן, לכלה ולבעלים.</p>}
      {venues === null ? (
        <p className="hint">טוען אולמות…</p>
      ) : (
        <>
          <div className="chip-row" role="tablist" aria-label="סינון לפי סטטוס">
            <FilterChip active={status === 'all'} count={counts.get('all') ?? 0} onClick={() => setStatus('all')}>הכל</FilterChip>
            {VENUE_STATUSES.map((item) => (
              <FilterChip key={item.id} active={status === item.id} count={counts.get(item.id) ?? 0} onClick={() => setStatus(item.id)}>
                {item.label}
              </FilterChip>
            ))}
          </div>
          {venues.length === 0 ? (
            <div className="empty">
              <h2>עדיין אין אולמות</h2>
              <p>הוסיפו את המקום הראשון שתרצו לבקר.</p>
            </div>
          ) : visible.length === 0 ? (
            <div className="empty">
              <h2>אין אולמות בסטטוס הזה</h2>
            </div>
          ) : (
            <ul className="venue-list">
              {visible.map((venue) => (
                <VenueCard
                  key={venue.id}
                  venue={venue}
                  questions={app.venueQuestions}
                  places={app.familyPlaces}
                  blockedDates={app.blockedDates}
                  manage={manage}
                  picking={picking === venue.id}
                  onToggleStatus={() => setPicking((current) => current === venue.id ? null : venue.id)}
                  onStatus={(next) => (next === 'chosen' && venue.status === 'chosen' && venue.offers.length > 1 ? (setPicking(null), setChoosing(venue)) : void changeStatus(venue, next))}
                  onEdit={() => setEditing(venue)}
                  onDelete={() => setDeleting(venue)}
                  onPlace={() => void startPlacing(venue)}
                  onSaveOffers={async (offers) => {
                    await app.venues.update(venue.id, {
                      ...venue,
                      offers,
                      answers: offers[0]?.answers ?? {},
                    })
                  }}
                />
              ))}
            </ul>
          )}
        </>
      )}
        </>
      )}
      {!datesView && <button type="button" className="map-fab" aria-pressed={mapView} onClick={() => {
        setMapView((current) => !current)
        setPlacingId(null)
      }}>
        {mapView ? <ListIcon /> : <MapIcon />}
        <span>{mapView ? 'רשימה' : 'תצוגת מפה'}</span>
      </button>}
      {manage && !mapView && !datesView && <Fab label="הוספת אולם" onClick={() => setEditing('new')} />}
      <Dialog open={choosing !== null} title="איזו הצעה בחרנו?" onClose={() => setChoosing(null)}>
        {choosing && (
          <div className="stack-form">
            <p>בחרו את ההצעה של {choosing.name} שסגרתם. התאריך שלה יופיע בספירה לאחור בעמוד הבית.</p>
            <div className="offer-choices">
              {choosing.offers.map((offer) => (
                <button key={offer.id} type="button" className={offer.id === choosing.chosenOfferId ? 'chip chip-on' : 'chip'}
                  onClick={() => { const venue = choosing; setChoosing(null); void changeStatus({ ...venue, chosenOfferId: '' }, 'chosen', offer.id) }}>
                  {offerTitle(offer)}
                </button>
              ))}
            </div>
            <button type="button" className="btn btn-ghost" onClick={() => setChoosing(null)}>ביטול</button>
          </div>
        )}
      </Dialog>
      <Dialog open={deleting !== null} title="מחיקת אולם" onClose={() => setDeleting(null)}>
        {deleting && (
          <div className="stack-form">
            <p>למחוק את {deleting.name}?</p>
            <div className="form-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setDeleting(null)}>ביטול</button>
              <button type="button" className="btn btn-danger" onClick={() => { void remove(deleting); setDeleting(null) }}>מחיקה</button>
            </div>
          </div>
        )}
      </Dialog>
      <Dialog open={editing !== null} title={editing && editing !== 'new' ? 'עריכת אולם' : 'הוספת אולם'} onClose={() => setEditing(null)}>
        {editing && (
          <VenueForm
            key={editing === 'new' ? 'new' : editing.id}
            venue={editing === 'new' ? null : editing}
            saving={saving}
            onCancel={() => setEditing(null)}
            onSubmit={save}
          />
        )}
      </Dialog>
    </section>
  )
}

function VenueCard({
  venue,
  questions,
  places,
  blockedDates,
  manage,
  picking,
  onToggleStatus,
  onStatus,
  onEdit,
  onDelete,
  onSaveOffers,
  onPlace,
}: {
  venue: Venue
  questions: readonly VenueQuestion[]
  places: readonly FamilyPlace[]
  blockedDates: readonly BlockedDate[]
  manage: boolean
  picking: boolean
  onToggleStatus: () => void
  onStatus: (status: VenueStatusId) => void
  onEdit: () => void
  onDelete: () => void
  onSaveOffers: (offers: VenueOffer[]) => Promise<void>
  onPlace: () => void
}) {
  const [open, setOpen] = useState(false)
  const [offers, setOffers] = useState<VenueOffer[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const prices = venue.offers
    .map((offer) => basePrice(questions, offer.answers))
    .filter((price): price is number => price !== null)
  const chosenOffer = venue.offers.find((offer) => offer.id === venue.chosenOfferId)
  const blockedOffers = venue.offers.filter((offer) => blockedOn(blockedDates, offer.date)).length
  const lowest = prices.length > 0 ? Math.min(...prices) : null

  function toggle() {
    setOpen((current) => {
      const next = !current
      if (next) {
        setOffers(venue.offers.map((offer) => ({ ...offer, answers: { ...offer.answers } })))
        setError(null)
      }
      return next
    })
  }

  function updateOffer(id: string, patch: Partial<VenueOffer>) {
    setOffers((current) => current.map((offer) => (offer.id === id ? { ...offer, ...patch } : offer)))
  }

  async function saveOffers() {
    setSaving(true)
    setError(null)
    try {
      await onSaveOffers(offers)
    } catch (failure) {
      setError(messageFrom(failure))
    } finally {
      setSaving(false)
    }
  }

  return (
    <li className={`venue-card venue-row venue-${venue.status}${open ? ' venue-row-open' : ''}`}>
      <div className={`venue-photo venue-cover-${venue.status}`}>
        {venue.imageUrl ? (
          <img src={venue.imageUrl} alt="" />
        ) : (
          <span>{venue.name.trim().slice(0, 1) || 'א'}</span>
        )}
      </div>
      <div className="venue-body">
        <div className="venue-title-row">
          <button type="button" className="venue-open" aria-expanded={open} onClick={toggle}>
            <h2 className={venue.status === 'rejected' ? 'is-struck' : undefined}>{venue.name}</h2>
            {venue.city && <p className="venue-city">{venue.city}</p>}
            <VenueDistances venue={venue} places={places} />
          </button>
          {manage && (
            <button type="button" className="icon-btn" aria-label={venue.lat == null ? 'סימון מיקום במפה' : 'עדכון מיקום במפה'} onClick={onPlace}>
              <PinIcon filled={venue.lat != null} />
            </button>
          )}
          <button type="button" className="icon-btn" aria-label={`טיקטוק של ${venue.name}`} onClick={() => openTikTokVideos(venue.name, venue.city)}>
            <TikTokIcon />
          </button>
          {manage && (
            <OverflowMenu label={`פעולות עבור ${venue.name}`}>
              <button type="button" role="menuitem" onClick={onEdit}>עריכה</button>
              <button type="button" role="menuitem" className="menu-danger" onClick={onDelete}>מחיקה</button>
            </OverflowMenu>
          )}
        </div>
        <div className="status-wrap">
          <button
            type="button"
            className={`status-chip status-${venue.status}`}
            disabled={!manage}
            aria-expanded={picking}
            onClick={onToggleStatus}
          >
            {venue.status === 'chosen' ? '♥ ' : ''}
            {venueStatusLabel(venue.status)}
            {venue.status === 'chosen' && chosenOffer ? ` · ${offerTitle(chosenOffer)}` : ''}
            {venue.status === 'scheduled' && venue.visitDate ? ` · ${formatVisit(venue.visitDate)}` : ''}
          </button>
          {picking && (
            <div className="status-picker" role="listbox">
              {VENUE_STATUSES.map((item) => (
                <button key={item.id} type="button" role="option" aria-selected={item.id === venue.status} onClick={() => onStatus(item.id)}>
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
        {open ? (
          <div className="venue-questions">
            {offers.length === 0 && <p className="hint">עדיין אין הצעות לאולם הזה.</p>}
            {offers.map((offer) => {
              const blocked = blockedOn(blockedDates, offer.date)
              return (
                <article key={offer.id} className={blocked ? 'venue-offer venue-offer-blocked' : 'venue-offer'}>
                  <label className="field">
                    <span>תאריך החתונה בהצעה</span>
                    <input
                      type="date"
                      value={offer.date}
                      disabled={!manage}
                      onChange={(event) => updateOffer(offer.id, { date: event.target.value })}
                    />
                  </label>
                  {blocked && (
                    <p className="venue-offer-warning" role="alert">
                      התאריך הזה חסום{blocked.reason ? `: ${blocked.reason}` : ''}
                    </p>
                  )}
                  <h3>{offerTitle(offer)}</h3>
                  {questions.map((question) => (
                    <QuestionField
                      key={question.id}
                      question={question}
                      value={offer.answers[question.id] ?? ''}
                      disabled={!manage}
                      onChange={(value) => updateOffer(offer.id, { answers: { ...offer.answers, [question.id]: value } })}
                    />
                  ))}
                  <ContractEditor offer={offer} questions={questions} manage={manage} onChange={(patch) => updateOffer(offer.id, patch)} />
                  {manage && offers.length > 1 && (
                    <button type="button" className="btn btn-ghost btn-small" onClick={() => setOffers((current) => current.filter((item) => item.id !== offer.id))}>
                      מחיקת הצעה
                    </button>
                  )}
                </article>
              )
            })}
            {manage && (
              <div className="form-actions">
                <button type="button" className="btn btn-ghost" disabled={offers.length >= 12} onClick={() => setOffers((current) => [...current, createVenueOffer()])}>
                  הצעה נוספת
                </button>
                <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void saveOffers()}>
                  {saving ? 'שומר…' : 'שמירת הצעות'}
                </button>
              </div>
            )}
            {error && <p className="form-error" role="alert">{error}</p>}
            <VenueVideos urls={venue.tiktokUrls} />
          </div>
        ) : (
          <button type="button" className="venue-summary" onClick={toggle}>
            <strong>{lowest !== null ? `${prices.length > 1 ? 'מ־' : ''}${formatMoney(lowest)} ₪ לראש` : 'אין עדיין הצעה'}</strong>
            {venue.offers.length > 0 && (
              <span className={blockedOffers > 0 ? 'venue-summary-blocked' : undefined}>
                {venue.offers.length === 1 ? offerTitle(venue.offers[0]) : `${venue.offers.length} הצעות`}
                {blockedOffers > 0 && (venue.offers.length === 1 ? ' · תאריך חסום' : ` · ${blockedOffers} בתאריך חסום`)}
              </span>
            )}
          </button>
        )}
      </div>
    </li>
  )
}

function openTikTokVideos(name: string, city: string) {
  const query = venueVideoQuery(name, city)
  const web = tiktokWebVideoSearchUrl(query)
  let left = false
  const markLeft = () => {
    if (document.hidden) left = true
  }
  document.addEventListener('visibilitychange', markLeft)
  window.location.href = tiktokAppSearchUrl(query)
  window.setTimeout(() => {
    document.removeEventListener('visibilitychange', markLeft)
    if (left || document.hidden) return
    const tab = window.open(web, '_blank', 'noopener')
    if (!tab) window.location.assign(web)
  }, 1500)
}

function VenueVideos({ urls }: { urls: readonly string[] }) {
  if (urls.length === 0) return null
  return (
    <details className="venue-videos">
      <summary>סרטונים ({urls.length})</summary>
      <div className="tiktok-list">
        {urls.map((url) => {
          const id = tiktokVideoId(url)
          return id ? (
            <iframe
              key={url}
              className="tiktok-frame"
              src={`https://www.tiktok.com/embed/v2/${id}`}
              title="סרטון טיקטוק"
              loading="lazy"
              allow="fullscreen"
              referrerPolicy="strict-origin-when-cross-origin"
            />
          ) : (
            <a key={url} href={url} target="_blank" rel="noopener noreferrer">{url}</a>
          )
        })}
      </div>
    </details>
  )
}

function VenueDistances({ venue, places }: { venue: Venue; places: readonly FamilyPlace[] }) {
  if (venue.lat == null || venue.lng == null) {
    return <p className="venue-distances">עדיין בלי נקודה על המפה</p>
  }
  if (places.length === 0 || venue.lat == null || venue.lng == null) return null
  const origin = { lat: venue.lat, lng: venue.lng }
  const line = places.map((place) => `${place.name} ${formatDistance(distanceKm(origin, place))}`).join(' · ')
  return <p className="venue-distances">{line}</p>
}

/**
 * The offer's per-person contract. The offer's price per person is the base; each price point applies
 * either to the guests from its number on, or, once that many guests come, to every guest.
 */
function ContractEditor({ offer, questions, manage, onChange }: {
  offer: VenueOffer
  questions: readonly VenueQuestion[]
  manage: boolean
  onChange: (patch: Partial<VenueOffer>) => void
}) {
  const tiers = offer.pricing === 'flat' ? [] : offer.tiers
  const setTiers = (next: PriceTier[]) => onChange({ tiers: next, pricing: next.length > 0 ? 'tiers' : 'flat' })
  const setTier = (index: number, patch: Partial<PriceTier>) => setTiers(tiers.map((tier, at) => (at === index ? { ...tier, ...patch } : tier)))
  const number = (value: string) => (value.trim() === '' ? Number.NaN : Number(value))
  const commitment = questions.find((question) => pricePartOf(question) === 'guests')
  return (
    <div className="venue-contract">
      <span className="venue-contract-label">מדרגות מחיר</span>
      {commitment ? (
        <p className="hint">ההתחייבות לאולם נלקחת מהשדה "{commitment.label}": משלמים לפחות על מספר האורחים שבו, גם אם מגיעים פחות.</p>
      ) : (
        <p className="hint">כדי להגדיר התחייבות למספר אורחים, הוסיפו בהגדרות שאלת מספר בשם "מינימום אורחים".</p>
      )}
      {tiers.length === 0 && <p className="hint">בלי מדרגות, כל אורח במחיר לראש שלמעלה.</p>}
      {tiers.length > 0 && (
        <p className="hint">
          המחיר לראש שלמעלה חל עד המדרגה הראשונה. למשל התחייבות ל־265 ב־500 ₪: מהאורח ה־266 ב־485 ₪ לאורחים הנוספים, ומ־300 אורחים 480 ₪ לכל האורחים.
        </p>
      )}
      {tiers.map((tier, index) => (
        <div key={index} className="venue-tier">
          <div className="sim-tier">
            <label className="field">
              <span>מאורח מספר</span>
              <input type="number" inputMode="numeric" min={2} max={5000} disabled={!manage} value={Number.isFinite(tier.from) ? tier.from : ''}
                onChange={(event) => setTier(index, { from: number(event.target.value) })} />
            </label>
            <label className="field">
              <span>מחיר לראש (₪)</span>
              <input inputMode="decimal" disabled={!manage} value={Number.isFinite(tier.price) ? tier.price : ''}
                onChange={(event) => setTier(index, { price: number(event.target.value) })} />
            </label>
            {manage && <button type="button" className="icon-btn" aria-label="הסרת המדרגה" onClick={() => setTiers(tiers.filter((_, at) => at !== index))}>×</button>}
          </div>
          <div className="segment" role="radiogroup" aria-label="על מי חל המחיר">
            <button type="button" role="radio" aria-checked={tier.scope === 'next'} className={tier.scope === 'next' ? 'segment-on' : undefined} disabled={!manage} onClick={() => setTier(index, { scope: 'next' })}>
              לאורחים הנוספים
            </button>
            <button type="button" role="radio" aria-checked={tier.scope === 'all'} className={tier.scope === 'all' ? 'segment-on' : undefined} disabled={!manage} onClick={() => setTier(index, { scope: 'all' })}>
              לכל האורחים
            </button>
          </div>
        </div>
      ))}
      {manage && (
        <button type="button" className="btn btn-ghost btn-small" disabled={tiers.length >= 10}
          onClick={() => setTiers([...tiers, { from: Number.NaN, price: Number.NaN, scope: 'next' }])}>
          + הוספת מדרגה
        </button>
      )}
    </div>
  )
}

function FilterChip({ active, count, onClick, children }: { active: boolean; count: number; onClick: () => void; children: string }) {
  return (
    <button type="button" className={active ? 'chip chip-on' : 'chip'} aria-pressed={active} onClick={onClick}>
      {children}<span>{count}</span>
    </button>
  )
}

function QuestionField({ question, value, onChange, disabled = false }: { question: VenueQuestion; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  if (question.type === 'yesno') {
    return (
      <div className="field">
        <span>{question.label}</span>
        <div className="segment" role="group" aria-label={question.label}>
          <button type="button" className={value === 'yes' ? 'segment-on' : undefined} disabled={disabled} onClick={() => onChange(value === 'yes' ? '' : 'yes')}>כן</button>
          <button type="button" className={value === 'no' ? 'segment-on' : undefined} disabled={disabled} onClick={() => onChange(value === 'no' ? '' : 'no')}>לא</button>
        </div>
      </div>
    )
  }
  if (question.type === 'long') {
    return (
      <label className="field">
        <span>{question.label}</span>
        <textarea value={value} rows={3} disabled={disabled} onChange={(event) => onChange(event.target.value)} />
      </label>
    )
  }
  return (
    <label className="field">
      <span>{question.label}</span>
      <input
        value={value}
        disabled={disabled}
        inputMode={question.type === 'number' ? 'decimal' : 'text'}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}

function formatVisit(value: string): string {
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })
}

function PinIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21s6-5.2 6-10a6 6 0 1 0-12 0c0 4.8 6 10 6 10z" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" />
      <circle cx="12" cy="11" r="2.1" fill={filled ? '#fffdf8' : 'currentColor'} />
    </svg>
  )
}

function MapIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6.5 9 4l6 2.5L20 4v13.5L15 20l-6-2.5L4 20z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><path d="M9 4v13.5M15 6.5V20" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
}

function ListIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 7h11M8 12h11M8 17h11" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /><circle cx="4.5" cy="7" r="1.2" fill="currentColor" /><circle cx="4.5" cy="12" r="1.2" fill="currentColor" /><circle cx="4.5" cy="17" r="1.2" fill="currentColor" /></svg>
}

function TikTokIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4c.4 2.4 1.8 4 4 4.4v2.2c-1.4 0-2.7-.4-4-1.2v6.2a5.6 5.6 0 1 1-5.6-5.6c.3 0 .6 0 .9.1v2.4a3.2 3.2 0 1 0 2.3 3.1V4z" fill="currentColor" /></svg>
}

function VenueForm({
  venue,
  saving,
  onCancel,
  onSubmit,
}: {
  venue: Venue | null
  saving: boolean
  onCancel: () => void
  onSubmit: (draft: VenueDraft) => Promise<void>
}) {
  const [name, setName] = useState(venue?.name ?? '')
  const [city, setCity] = useState(venue?.city ?? '')
  const [phone, setPhone] = useState(venue?.phone ?? '')
  const [website, setWebsite] = useState(venue?.website ?? '')
  const [priceNotes, setPriceNotes] = useState(venue?.priceNotes ?? '')
  const [status, setStatus] = useState<VenueStatusId>(venue?.status ?? 'want')
  const [visitDate, setVisitDate] = useState(venue?.visitDate ?? '')
  const [notes, setNotes] = useState(venue?.notes ?? '')
  const [imageUrl, setImageUrl] = useState(venue?.imageUrl ?? '')
  const [tiktokUrls, setTiktokUrls] = useState<string[]>(venue?.tiktokUrls ?? [])
  const [videoUrl, setVideoUrl] = useState('')
  const [error, setError] = useState<string | null>(null)

  function addVideo() {
    try {
      const url = normalizeTikTokUrl(videoUrl)
      setTiktokUrls((current) => (current.includes(url) ? current : [...current, url]))
      setVideoUrl('')
      setError(null)
    } catch (failure) {
      setError(messageFrom(failure))
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    try {
      const draft = normalizeVenue({
        name,
        city,
        phone,
        website,
        priceNotes,
        status,
        visitDate,
        notes,
        tiktokUrls,
        answers: venue?.answers ?? {},
        offers: venue?.offers ?? [],
        chosenOfferId: venue?.chosenOfferId ?? '',
        deposit: venue?.deposit ?? 0,
        imageUrl,
        lat: venue?.lat ?? null,
        lng: venue?.lng ?? null,
      })
      await onSubmit(draft)
    } catch (failure) {
      setError(messageFrom(failure))
    }
  }

  return (
    <form className="stack-form" onSubmit={(event) => void handleSubmit(event)}>
      <label className="field">
        <span>תמונה</span>
        {imageUrl && <img className="venue-form-photo" src={imageUrl} alt="" />}
        <input
          type="file"
          accept="image/*"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            void compressImageFile(file).then(setImageUrl).catch(() => setError('לא הצלחנו לקרוא את התמונה.'))
          }}
        />
        {imageUrl && (
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setImageUrl('')}>הסרת תמונה</button>
        )}
      </label>
      <label className="field">
        <span>שם האולם</span>
        <input value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label className="field">
        <span>עיר או אזור</span>
        <input value={city} onChange={(event) => setCity(event.target.value)} />
      </label>
      <label className="field">
        <span>טלפון</span>
        <input value={phone} onChange={(event) => setPhone(event.target.value)} dir="ltr" className="ltr-field" inputMode="tel" />
      </label>
      <label className="field">
        <span>אתר</span>
        <input value={website} onChange={(event) => setWebsite(event.target.value)} dir="ltr" className="ltr-field" inputMode="url" placeholder="https://" />
      </label>
      <label className="field">
        <span>הערות מחיר</span>
        <input value={priceNotes} onChange={(event) => setPriceNotes(event.target.value)} />
      </label>
      <label className="field">
        <span>סטטוס</span>
        <select value={status} onChange={(event) => setStatus(event.target.value as VenueStatusId)}>
          {VENUE_STATUSES.map((item) => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>תאריך ביקור</span>
        <input type="date" value={visitDate} onChange={(event) => setVisitDate(event.target.value)} />
      </label>
      <label className="field">
        <span>הערות</span>
        <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} />
      </label>
      <div className="field">
        <span>סרטוני טיקטוק</span>
        <div className="member-add">
          <input
            value={videoUrl}
            onChange={(event) => setVideoUrl(event.target.value)}
            dir="ltr"
            className="ltr-field"
            placeholder="https://www.tiktok.com/@user/video/123"
          />
          <button type="button" className="btn btn-ghost" onClick={addVideo}>הוספה</button>
        </div>
        <ul className="contact-list">
          {tiktokUrls.map((url) => (
            <li key={url} className="contact-row">
              <span className="ltr-inline" dir="ltr">{url}</span>
              <button type="button" className="btn btn-danger btn-small" onClick={() => setTiktokUrls((current) => current.filter((item) => item !== url))}>
                הסרה
              </button>
            </li>
          ))}
        </ul>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>ביטול</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'שומר…' : 'שמירה'}</button>
      </div>
    </form>
  )
}
