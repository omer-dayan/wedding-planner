import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, RefObject } from 'react'
import { messageFrom } from '../../ui/messageFrom.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import type { Song } from '../../domain/songs.ts'
import {
  FAMILY_PALETTE,
  UNASSIGNED_FAMILY_ID,
  UNASSIGNED_FAMILY_NAME,
  createSongFamily,
  donutArcs,
  donutSlicePath,
  durationInputValue,
  formatMusicDuration,
  formatSharePercent,
  missingDurationLabel,
  musicDistribution,
  nextFamilyColor,
  normalizeSongFamilies,
  parseDurationInput,
  songCountLabel,
  type SongFamily,
} from '../../domain/songFamilies.ts'

export function SongFamiliesView({
  songs,
  families,
  canEditSong,
  canManageFamilies,
  onSaveFamilies,
  onPatchSong,
  onAddSong,
  onEditSong,
}: {
  songs: readonly Song[]
  families: readonly SongFamily[]
  canEditSong: (song: Song) => boolean
  canManageFamilies: boolean
  onSaveFamilies: (families: SongFamily[]) => Promise<void>
  onPatchSong: (song: Song, patch: { familyId?: string | null; durationSeconds?: number | null }) => Promise<void>
  onAddSong: (familyId: string | null) => void
  onEditSong: (song: Song) => void
}) {
  const distribution = useMemo(() => musicDistribution(families, songs), [families, songs])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editor, setEditor] = useState<{ id: string | null; name: string; color: string } | null>(null)
  const [removing, setRemoving] = useState<SongFamily | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const detailRef = useRef<HTMLElement>(null)
  const detailId = useId()
  const selected = distribution.shares.find((share) => share.id === selectedId) ?? null
  const chart = distribution.shares.filter((share) => share.seconds > 0)
  const arcs = donutArcs(chart)

  useEffect(() => {
    const node = detailRef.current
    if (!selectedId || !node) return
    const scroller = node.closest('.content')
    if (!(scroller instanceof HTMLElement)) return
    const scrollerBox = scroller.getBoundingClientRect()
    const nodeBox = node.getBoundingClientRect()
    const tab = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tab-offset')) || 0
    const visibleBottom = scrollerBox.bottom - tab - 12
    if (nodeBox.top >= scrollerBox.top + 8 && nodeBox.bottom <= visibleBottom) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const top = scroller.scrollTop + (nodeBox.top - scrollerBox.top) - 8
    scroller.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' })
  }, [selectedId])

  function toggle(id: string) {
    setSelectedId((current) => (current === id ? null : id))
  }

  function openCreate() {
    if (families.length >= 24) {
      setError('אפשר עד 24 משפחות.')
      return
    }
    setError(null)
    setEditor({ id: null, name: '', color: nextFamilyColor(families) })
  }

  function openEdit(family: SongFamily) {
    setError(null)
    setEditor({ id: family.id, name: family.name, color: family.color })
  }

  async function saveEditor(event: FormEvent) {
    event.preventDefault()
    if (!editor || busy) return
    setBusy(true)
    setError(null)
    try {
      const name = editor.name.trim().replace(/\s+/g, ' ')
      const next = editor.id
        ? families.map((family) => (family.id === editor.id ? { ...family, name, color: editor.color } : { ...family }))
        : [...families.map((family) => ({ ...family })), { ...createSongFamily(name, families), name, color: editor.color }]
      const saved = normalizeSongFamilies(next)
      await onSaveFamilies(saved)
      if (!editor.id) setSelectedId(saved[saved.length - 1]?.id ?? null)
      setEditor(null)
    } catch (failure) {
      setError(messageFrom(failure))
    } finally {
      setBusy(false)
    }
  }

  async function removeFamily(family: SongFamily) {
    setBusy(true)
    setError(null)
    try {
      const affected = songs.filter((song) => song.familyId === family.id)
      if (affected.some((song) => !canEditSong(song))) {
        setError('אפשר למחוק משפחה רק כשאפשר גם לעדכן את השירים שלה.')
        return
      }
      for (const song of affected) await onPatchSong(song, { familyId: null })
      await onSaveFamilies(families.filter((item) => item.id !== family.id).map((item) => ({ ...item })))
      if (selectedId === family.id) setSelectedId(null)
      setRemoving(null)
    } catch (failure) {
      setError(messageFrom(failure))
    } finally {
      setBusy(false)
    }
  }

  const chartLabel = chart.length === 0
    ? 'אין עדיין חלוקת זמן בין המשפחות'
    : chart.map((share) => `${share.name} ${formatSharePercent(share.percent)}`).join(', ')

  return (
    <div className="families">
      {error && <p className="form-error" role="alert">{error}</p>}
      {songs.length === 0 ? (
        <div className="empty">
          <p className="empty-note" aria-hidden="true">♪</p>
          <h2>עדיין אין שירים</h2>
          <p>הוסיפו שיר, צרו משפחה כמו עדתיים או פסקולים, ושייכו אותו אליה.</p>
          <button type="button" className="btn btn-primary" onClick={() => onAddSong(null)}>הוספת שיר</button>
          {canManageFamilies && (
            <button type="button" className="btn btn-ghost" onClick={openCreate}>משפחה חדשה</button>
          )}
        </div>
      ) : (
        <>
          <div className="families-toolbar">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onAddSong(selected && selected.id !== UNASSIGNED_FAMILY_ID ? selected.id : null)}
            >
              הוספת שיר
            </button>
            {canManageFamilies && (
              <button type="button" className="btn btn-ghost" onClick={openCreate}>משפחה חדשה</button>
            )}
          </div>
          <section className="families-hero" aria-label="חלוקת המוזיקה בין המשפחות">
            <div className={`family-donut${selected ? ' is-filtered' : ''}`}>
              <svg viewBox="0 0 200 200" role="img" aria-label={chartLabel}>
                <circle className="family-donut-track" cx="100" cy="100" r="64" fill="none" strokeWidth="28" />
                {arcs.map((arc) => {
                  const share = chart.find((item) => item.id === arc.id)
                  if (!share) return null
                  const path = donutSlicePath(100, 100, 78, 50, arc.start, arc.end)
                  if (!path) return null
                  return (
                    <path
                      key={share.id}
                      className={selectedId === share.id ? 'family-slice is-on' : 'family-slice'}
                      d={path}
                      fill={share.color}
                      tabIndex={0}
                      role="button"
                      aria-pressed={selectedId === share.id}
                      aria-label={`${share.name}, ${formatSharePercent(share.percent)}, ${formatMusicDuration(share.seconds)}, ${songCountLabel(share.songCount)}`}
                      onClick={() => toggle(share.id)}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter' && event.key !== ' ') return
                        event.preventDefault()
                        toggle(share.id)
                      }}
                    />
                  )
                })}
              </svg>
              <div className="family-donut-center">
                <strong>{distribution.totalSeconds > 0 ? formatMusicDuration(distribution.totalSeconds) : '—'}</strong>
                <span>סה״כ מוזיקה</span>
              </div>
            </div>
            <div className="family-side">
              {chart.length > 0 ? (
                <div className="family-bar" role="group" aria-label="סרגל זמן לפי משפחה">
                  {chart.map((share) => (
                    <button
                      key={share.id}
                      type="button"
                      className={selectedId === share.id ? 'is-on' : undefined}
                      style={{ flexGrow: share.seconds, background: share.color }}
                      aria-pressed={selectedId === share.id}
                      aria-label={`${share.name}, ${formatSharePercent(share.percent)}`}
                      onClick={() => toggle(share.id)}
                    />
                  ))}
                </div>
              ) : (
                <p className="family-missing-note">עדיין אין משך לשירים, ולכן אין חלוקה להציג. הקלידו זמן בפורמט 3:45 ליד כל שיר.</p>
              )}
              {distribution.missingCount > 0 && (
                <button
                  type="button"
                  className="text-button family-missing-button"
                  onClick={() => {
                    const first = distribution.shares.find((share) => share.missingCount > 0)
                    if (first) setSelectedId(first.id)
                  }}
                >
                  {missingDurationLabel(distribution.missingCount)}
                </button>
              )}
              {families.length === 0 && (
                <p className="family-missing-note">צרו משפחה — למשל עדתיים, פסקולים או קלאסיקות — ושייכו אליה שירים.</p>
              )}
            </div>
          </section>
          <div className="family-grid">
            {distribution.shares.map((share) => (
              <article
                key={share.id}
                className={selectedId === share.id ? 'family-card is-on' : 'family-card'}
                style={{ '--family': share.color } as CSSProperties}
              >
                <button
                  type="button"
                  className="family-card-main"
                  aria-pressed={selectedId === share.id}
                  aria-controls={detailId}
                  onClick={() => toggle(share.id)}
                >
                  <span className="family-card-top">
                    <span className="family-name">
                      <span className="family-dot" aria-hidden="true" />
                      {share.name}
                    </span>
                    <span className="family-percent">{formatSharePercent(share.percent)}</span>
                  </span>
                  <span className="family-card-meta">
                    {share.seconds > 0 ? formatMusicDuration(share.seconds) : 'אין משך'}
                    {' · '}
                    {songCountLabel(share.songCount)}
                  </span>
                  {share.missingCount > 0 && share.seconds > 0 && (
                    <span className="family-missing">
                      {share.missingCount === 1 ? 'חסר משך לשיר אחד' : `חסר משך ל-${share.missingCount} שירים`}
                    </span>
                  )}
                </button>
              </article>
            ))}
          </div>
          {selected && (
            <FamilyDetail
              key={selected.id}
              id={detailId}
              detailRef={detailRef}
              share={selected}
              songs={songs}
              families={families}
              canEditSong={canEditSong}
              canManageFamilies={canManageFamilies}
              onPatchSong={onPatchSong}
              onAddSong={onAddSong}
              onEditSong={onEditSong}
              onRename={() => {
                const family = families.find((item) => item.id === selected.id)
                if (family) openEdit(family)
              }}
              onDelete={() => {
                const family = families.find((item) => item.id === selected.id)
                if (family) setRemoving(family)
              }}
            />
          )}
        </>
      )}
      {songs.length === 0 && families.length > 0 && (
        <ul className="family-quiet-list">
          {families.map((family) => (
            <li key={family.id}>
              <span className="family-dot" style={{ background: family.color }} aria-hidden="true" />
              {family.name}
              {canManageFamilies && (
                <button type="button" className="text-button" onClick={() => openEdit(family)}>עריכה</button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={editor !== null} title={editor?.id ? 'עריכת משפחה' : 'משפחה חדשה'} onClose={() => setEditor(null)}>
        {editor && (
          <form className="stack-form" onSubmit={(event) => void saveEditor(event)}>
            <label className="field">
              <span>שם המשפחה</span>
              <input
                value={editor.name}
                onChange={(event) => setEditor({ ...editor, name: event.target.value })}
                placeholder="לדוגמה: עדתיים"
                maxLength={40}
                autoFocus
              />
            </label>
            <div className="field">
              <span>צבע</span>
              <div className="swatch-picker" role="radiogroup" aria-label="צבע המשפחה">
                {swatchChoices(editor.color).map((swatch) => (
                  <button
                    key={swatch.id}
                    type="button"
                    role="radio"
                    className={editor.color === swatch.color ? 'swatch-choice is-on' : 'swatch-choice'}
                    style={{ background: swatch.color }}
                    aria-checked={editor.color === swatch.color}
                    aria-label={swatch.label}
                    onClick={() => setEditor({ ...editor, color: swatch.color })}
                  />
                ))}
              </div>
            </div>
            <div className="form-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setEditor(null)} disabled={busy}>ביטול</button>
              <button type="submit" className="btn btn-primary" disabled={busy || editor.name.trim() === ''}>{busy ? 'שומר…' : 'שמירה'}</button>
            </div>
          </form>
        )}
      </Dialog>
      <Dialog open={removing !== null} title="מחיקת משפחה" onClose={() => setRemoving(null)}>
        {removing && (
          <div className="stack-form">
            <p>למחוק את המשפחה {removing.name}? השירים עצמם נשארים, פשוט בלי משפחה.</p>
            <div className="form-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setRemoving(null)} disabled={busy}>ביטול</button>
              <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void removeFamily(removing)}>מחיקה</button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  )
}

function FamilyDetail({
  id,
  detailRef,
  share,
  songs,
  families,
  canEditSong,
  canManageFamilies,
  onPatchSong,
  onAddSong,
  onEditSong,
  onRename,
  onDelete,
}: {
  id: string
  detailRef: RefObject<HTMLElement | null>
  share: ReturnType<typeof musicDistribution>['shares'][number]
  songs: readonly Song[]
  families: readonly SongFamily[]
  canEditSong: (song: Song) => boolean
  canManageFamilies: boolean
  onPatchSong: (song: Song, patch: { familyId?: string | null; durationSeconds?: number | null }) => Promise<void>
  onAddSong: (familyId: string | null) => void
  onEditSong: (song: Song) => void
  onRename: () => void
  onDelete: () => void
}) {
  const [assigning, setAssigning] = useState(false)
  const [query, setQuery] = useState('')
  const [rowError, setRowError] = useState<string | null>(null)
  const isCustom = share.id !== UNASSIGNED_FAMILY_ID
  const mine = songs
    .filter((song) => effectiveFamilyId(song, families) === share.id)
    .slice()
    .sort((left, right) => left.title.localeCompare(right.title, 'he'))
  // Assigning offers only songs without a family, so a song is not pulled out of one it already has.
  const others = songs
    .filter((song) => effectiveFamilyId(song, families) === UNASSIGNED_FAMILY_ID)
    .slice()
    .sort((left, right) => left.title.localeCompare(right.title, 'he'))
  const needle = query.trim().toLocaleLowerCase('he')
  const assignable = others.filter((song) => !needle || `${song.title} ${song.artist}`.toLocaleLowerCase('he').includes(needle))

  async function patch(song: Song, next: { familyId?: string | null; durationSeconds?: number | null }) {
    setRowError(null)
    try {
      await onPatchSong(song, next)
    } catch (failure) {
      setRowError(messageFrom(failure))
    }
  }

  return (
    <section
      id={id}
      ref={detailRef}
      className="family-detail"
      style={{ '--family': share.color } as CSSProperties}
      aria-label={share.name}
    >
      <header className="family-detail-head">
        <div>
          <h2>{share.name}</h2>
          <p>
            {formatSharePercent(share.percent)}
            {' · '}
            {share.seconds > 0 ? formatMusicDuration(share.seconds) : 'אין משך'}
            {' · '}
            {songCountLabel(share.songCount)}
          </p>
        </div>
      </header>
      {!isCustom && <p className="family-missing-note">שירים שעוד לא שויכו למשפחה.</p>}
      {share.missingCount > 0 && (
        <p className="family-missing-note">מלאו משך ליד השירים בלי זמן, כדי שהאחוז של המשפחה יהיה מלא.</p>
      )}
      <div className="family-detail-actions">
        <button type="button" className="btn btn-primary" onClick={() => onAddSong(isCustom ? share.id : null)}>הוספת שיר</button>
        {isCustom && <button type="button" className="btn btn-ghost" onClick={() => setAssigning((value) => !value)} aria-expanded={assigning}>שייך שירים</button>}
        {isCustom && canManageFamilies && <button type="button" className="btn btn-ghost" onClick={onRename}>שם וצבע</button>}
        {isCustom && canManageFamilies && <button type="button" className="btn btn-danger" onClick={onDelete}>מחיקה</button>}
      </div>
      {assigning && (
        <div className="family-assign">
          <label className="search-pill">
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="חיפוש שיר לשייך" aria-label="חיפוש שיר לשייך" />
          </label>
          {assignable.length === 0 ? (
            <p className="hint">{needle ? 'אין שיר בלי משפחה שמתאים לחיפוש.' : 'כל השירים כבר שויכו למשפחה.'}</p>
          ) : (
            <ul>
              {assignable.map((song) => {
                return (
                  <li key={song.id}>
                    <button type="button" disabled={!canEditSong(song)} onClick={() => void patch(song, { familyId: share.id })}>
                      <strong>{song.title}</strong>
                      <span>{[song.artist, song.durationSeconds ? formatMusicDuration(song.durationSeconds) : 'בלי משך'].filter(Boolean).join(' · ')}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
      {rowError && <p className="form-error" role="alert">{rowError}</p>}
      {mine.length === 0 ? (
        <p className="hint">אין עדיין שירים במשפחה הזו.</p>
      ) : (
        <ul className="family-songs">
          {mine.map((song) => {
            const editable = canEditSong(song)
            return (
              <li key={song.id} className={song.durationSeconds ? 'family-song' : 'family-song is-missing'}>
                <div className="family-song-copy">
                  <strong>{song.title}</strong>
                  {song.artist && <span>{song.artist}</span>}
                  {!song.durationSeconds && <span className="family-missing">חסר משך</span>}
                </div>
                <DurationInput
                  key={`${song.id}:${song.durationSeconds ?? 'none'}`}
                  seconds={song.durationSeconds}
                  disabled={!editable}
                  label={`משך של ${song.title}`}
                  onCommit={(durationSeconds) => void patch(song, { durationSeconds })}
                />
                <label className="family-move">
                  <span className="visually-hidden">משפחה של {song.title}</span>
                  <select
                    aria-label={`משפחה של ${song.title}`}
                    value={effectiveFamilyId(song, families) === UNASSIGNED_FAMILY_ID ? '' : song.familyId ?? ''}
                    disabled={!editable}
                    onChange={(event) => void patch(song, { familyId: event.target.value || null })}
                  >
                    <option value="">{UNASSIGNED_FAMILY_NAME}</option>
                    {families.map((family) => (
                      <option key={family.id} value={family.id}>{family.name}</option>
                    ))}
                  </select>
                </label>
                <button type="button" className="text-button" onClick={() => onEditSong(song)}>עריכה</button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function DurationInput({
  seconds,
  onCommit,
  disabled,
  label,
}: {
  seconds: number | null
  onCommit: (seconds: number | null) => void
  disabled?: boolean
  label: string
}) {
  const [text, setText] = useState(durationInputValue(seconds))
  const [invalid, setInvalid] = useState(false)

  function commit() {
    try {
      const next = parseDurationInput(text)
      setInvalid(false)
      if (next !== (seconds ?? null)) onCommit(next)
      else setText(durationInputValue(seconds))
    } catch {
      setInvalid(true)
    }
  }

  return (
    <input
      className={invalid ? 'duration-input is-invalid' : 'duration-input'}
      dir="ltr"
      inputMode="numeric"
      placeholder="3:45"
      aria-label={label}
      aria-invalid={invalid}
      title={invalid ? 'למשל 3:45' : 'דקות:שניות'}
      disabled={disabled}
      value={text}
      onChange={(event) => {
        setText(event.target.value)
        setInvalid(false)
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
      }}
    />
  )
}

function effectiveFamilyId(song: Song, families: readonly SongFamily[]): string {
  return song.familyId && families.some((family) => family.id === song.familyId) ? song.familyId : UNASSIGNED_FAMILY_ID
}

function swatchChoices(color: string) {
  if (FAMILY_PALETTE.some((swatch) => swatch.color === color)) return FAMILY_PALETTE
  return [...FAMILY_PALETTE, { id: 'current', color, label: 'צבע נוכחי' }]
}
