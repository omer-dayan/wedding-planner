import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useAppServices } from '../../app/useAppServices.ts'
import { assignedRole, roleLabel } from '../../domain/roles.ts'
import { lookupItunesSong, searchItunesSongs, type ItunesSong } from '../../domain/itunes.ts'
import {
  durationInputValue,
  formatMusicDuration,
  musicDistribution,
  parseDurationInput,
  secondsFromMillis,
  songCountLabel,
  type SongFamily,
} from '../../domain/songFamilies.ts'
import {
  canEditSong,
  momentLabel,
  normalizeSong,
  sameSongTitleArtist,
  SONG_MOMENTS,
  type Song,
  type SongDraft,
  type SongMomentId,
} from '../../domain/songs.ts'
import { Fab } from '../../ui/Fab.tsx'
import { OverflowMenu } from '../../ui/OverflowMenu.tsx'
import { messageFrom } from '../../ui/messageFrom.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { SongFamiliesView } from './SongFamiliesView.tsx'

type MomentFilter = SongMomentId | 'all' | 'none'

export function MusicPage() {
  const app = useAppServices()
  const [songs, setSongs] = useState<Song[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [moment, setMoment] = useState<MomentFilter>('all')
  const [editing, setEditing] = useState<Song | null | 'new'>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null)
  const [deleting, setDeleting] = useState<Song | null>(null)
  const [view, setView] = useState<'moments' | 'families'>('moments')
  const [presetFamilyId, setPresetFamilyId] = useState<string | null>(null)
  const [covers, setCovers] = useState<Record<string, { artworkUrl: string; previewUrl: string }>>({})
  const player = usePreviewPlayer()
  const lookedUp = useRef(new Set<string>())
  const songsRef = useRef<Song[]>([])
  const chains = useRef(new Map<string, Promise<unknown>>())

  useEffect(() => {
    return app.songs.subscribe(
      (next) => {
        setSongs(next)
        setLoadError(null)
      },
      (failure) => setLoadError(messageFrom(failure)),
    )
  }, [app.songs])

  useEffect(() => {
    if (!songs) return
    const previous = new Map(songsRef.current.map((song) => [song.id, song]))
    songsRef.current = songs.map((song) => {
      const known = previous.get(song.id)
      return known && known.updatedAt > song.updatedAt ? known : song
    })
  }, [songs])

  useEffect(() => {
    if (!toast) return
    const handle = window.setTimeout(() => setToast(null), 2500)
    return () => window.clearTimeout(handle)
  }, [toast])

  const visible = useMemo(
    () => filterSongs(songs ?? [], search, moment, app.songFamilies),
    [songs, search, moment, app.songFamilies],
  )
  const totals = useMemo(() => musicDistribution(app.songFamilies, songs ?? []), [app.songFamilies, songs])
  const groups = useMemo(() => groupSongs(visible, moment), [visible, moment])

  const updateSong = useCallback((id: string, change: (current: Song) => SongDraft): Promise<void> => {
    const prev = chains.current.get(id) ?? Promise.resolve()
    const run = prev.catch(() => undefined).then(async () => {
      const current = songsRef.current.find((item) => item.id === id)
      if (!current) return
      const saved = await app.songs.update(id, change(current))
      songsRef.current = songsRef.current.map((item) => (item.id === id ? saved : item))
    })
    chains.current.set(id, run)
    return run
  }, [app.songs])

  function openNew(familyId: string | null) {
    setPresetFamilyId(familyId)
    setEditing('new')
  }

  useEffect(() => {
    if (!songs) return
    let cancelled = false
    const missing = songs.filter((song) => (
      !lookedUp.current.has(song.id) && (!song.artworkUrl || !song.previewUrl || song.durationSeconds == null)
    ))
    void (async () => {
      for (const song of missing) {
        if (cancelled) return
        lookedUp.current.add(song.id)
        const found = await lookupItunesSong(song.title, song.artist).catch(() => null)
        if (cancelled) return
        const latest = songsRef.current.find((item) => item.id === song.id) ?? song
        const artworkUrl = latest.artworkUrl || found?.artworkUrl100 || ''
        const previewUrl = latest.previewUrl || found?.previewUrl || ''
        const durationSeconds = latest.durationSeconds ?? (found ? secondsFromMillis(found.trackTimeMillis) : null)
        setCovers((current) => ({ ...current, [song.id]: { artworkUrl, previewUrl } }))
        if (!found || !canEditSong(app.wedding, app.user?.email ?? null, latest)) continue
        if (artworkUrl === latest.artworkUrl && previewUrl === latest.previewUrl && durationSeconds === latest.durationSeconds) continue
        await updateSong(latest.id, (current) => ({
          ...current,
          artworkUrl,
          previewUrl,
          durationSeconds: current.durationSeconds ?? durationSeconds,
        })).catch(() => undefined)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [songs, app.songs, app.wedding, app.user, updateSong])

  function mediaFor(song: Song) {
    const extra = covers[song.id]
    return {
      artworkUrl: song.artworkUrl || extra?.artworkUrl || '',
      previewUrl: song.previewUrl || extra?.previewUrl || '',
    }
  }

  function author() {
    return {
      email: app.user?.email ?? '',
      name: app.user ? app.user.displayName.trim() || app.user.email : 'מכשיר זה',
      role: app.user ? assignedRole(app.wedding, app.user.email) : null,
    }
  }

  async function save(draft: SongDraft) {
    setSaving(true)
    setError(null)
    try {
      if (editing && editing !== 'new') await app.songs.update(editing.id, draft)
      else await app.songs.create(draft, author())
      setEditing(null)
    } catch (failure) {
      setError(messageFrom(failure))
      throw failure
    } finally {
      setSaving(false)
    }
  }

  async function addFromSearch(draft: SongDraft) {
    setError(null)
    await app.songs.create(draft, author())
    setToast({ id: Date.now(), text: 'השיר נוסף לרשימה' })
  }

  async function updateMoment(song: Song, next: SongMomentId | null) {
    setError(null)
    await updateSong(song.id, (current) => ({ ...current, moment: next }))
  }

  async function updateFamily(song: Song, familyId: string | null) {
    setError(null)
    await updateSong(song.id, (current) => ({ ...current, familyId }))
  }

  async function remove(song: Song) {
    setError(null)
    try {
      await app.songs.remove(song.id)
      setEditing(null)
    } catch (failure) {
      setError(messageFrom(failure))
    }
  }

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h1>מוזיקה</h1>
          {songs && (
            <p className="song-count">
              {songCountLabel(songs.length)}
              {totals.totalSeconds > 0 ? ` · ${formatMusicDuration(totals.totalSeconds)}` : ''}
            </p>
          )}
        </div>
      </header>
      {loadError && <p className="form-error" role="alert">{loadError}</p>}
      {error && !editing && <p className="form-error" role="alert">{error}</p>}
      {toast && !editing && <p className="toast" role="status">{toast.text}</p>}
      {songs === null ? (
        <p className="hint">טוען את השירים…</p>
      ) : (
        <>
          <div className="segmented" role="tablist" aria-label="תצוגת מוזיקה">
            <button type="button" role="tab" aria-selected={view === 'moments'} onClick={() => setView('moments')}>לפי רגע</button>
            <button type="button" role="tab" aria-selected={view === 'families'} onClick={() => setView('families')}>משפחות שירים</button>
          </div>
          {view === 'families' ? (
            <SongFamiliesView
              songs={songs}
              families={app.songFamilies}
              canEditSong={(song) => canEditSong(app.wedding, app.user?.email ?? null, song)}
              canManageFamilies={app.onSetSongFamilies !== null}
              onSaveFamilies={(next) => app.onSetSongFamilies?.(next) ?? Promise.resolve()}
              onPatchSong={(song, patch) => updateSong(song.id, (current) => ({ ...current, ...patch }))}
              onAddSong={openNew}
              onEditSong={setEditing}
            />
          ) : (
          <>
          <div className="toolbar">
            <label className="search-pill">
              <SearchIcon />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="שם שיר, אמן או הערה" aria-label="חיפוש" />
            </label>
            <div className="chip-row" role="tablist" aria-label="סינון לפי רגע">
              <button type="button" className={moment === 'all' ? 'chip chip-on' : 'chip'} aria-pressed={moment === 'all'} onClick={() => setMoment('all')}>הכל</button>
              <button type="button" className={moment === 'none' ? 'chip chip-on' : 'chip'} aria-pressed={moment === 'none'} onClick={() => setMoment('none')}>ללא רגע</button>
              {SONG_MOMENTS.map((item) => (
                <button key={item.id} type="button" className={moment === item.id ? 'chip chip-on' : 'chip'} aria-pressed={moment === item.id} onClick={() => setMoment(item.id)}>
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          {songs.length === 0 ? (
            <div className="empty">
              <p className="empty-note" aria-hidden="true">♪</p>
              <h2>עדיין אין שירים</h2>
              <p>לחצו על + והוסיפו את השיר הראשון.</p>
            </div>
          ) : visible.length === 0 ? (
            <div className="empty">
              <h2>אין שירים שתואמים לחיפוש</h2>
            </div>
          ) : (
            groups.map((group) => (
              <section key={group.id} className="track-group">
                <h2>{group.label}</h2>
                <ul className="track-list">
                  {group.songs.map((song) => {
                    const media = mediaFor(song)
                    return (
                      <li key={song.id}>
                        <TrackRow
                          title={song.title}
                          artist={song.artist}
                          artworkUrl={media.artworkUrl}
                          previewUrl={media.previewUrl}
                          playing={player.playingId === song.id}
                          progress={player.playingId === song.id ? player.progress : 0}
                          onToggle={() => player.toggle(song.id, media.previewUrl)}
                          meta={
                            <>
                              {song.moment && <span className="moment-chip">{momentLabel(song.moment)}</span>}
                              {song.durationSeconds != null && <span className="moment-chip">{durationInputValue(song.durationSeconds)}</span>}
                              {familyChip(app.songFamilies, song)}
                              <span>נוסף על ידי {song.addedByName || 'לא ידוע'}{song.addedByRole ? ` · ${roleLabel(song.addedByRole)}` : ''}</span>
                            </>
                          }
                          end={canEditSong(app.wedding, app.user?.email ?? null, song) ? (
                            <OverflowMenu label={`פעולות עבור ${song.title}`}>
                              <button type="button" role="menuitem" onClick={() => setEditing(song)}>עריכה</button>
                              <button type="button" role="menuitem" className="menu-danger" onClick={() => setDeleting(song)}>מחיקה</button>
                            </OverflowMenu>
                          ) : null}
                        />
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))
          )}
          </>
          )}
        </>
      )}
      {view === 'moments' && <Fab label="הוספת שיר" onClick={() => openNew(null)} />}
      <Dialog open={deleting !== null} title="מחיקת שיר" onClose={() => setDeleting(null)}>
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
      <Dialog
        open={editing !== null}
        title={editing && editing !== 'new' ? 'עריכת שיר' : 'הוספת שיר'}
        onClose={() => {
          player.stop()
          setEditing(null)
          setToast(null)
        }}
      >
        {editing && (
          <SongForm
            key={editing === 'new' ? 'new' : editing.id}
            song={editing === 'new' ? null : editing}
            songs={songs ?? []}
            families={app.songFamilies}
            presetFamilyId={presetFamilyId}
            saving={saving}
            toast={toast?.text ?? null}
            canEdit={(song) => canEditSong(app.wedding, app.user?.email ?? null, song)}
            onCancel={() => setEditing(null)}
            onSubmit={save}
            onQuickAdd={addFromSearch}
            onSetMoment={updateMoment}
            onSetFamily={updateFamily}
            player={player}
          />
        )}
      </Dialog>
    </section>
  )
}

function SongForm({
  song,
  songs,
  families,
  presetFamilyId,
  saving,
  toast,
  canEdit,
  onCancel,
  onSubmit,
  onQuickAdd,
  onSetMoment,
  onSetFamily,
  player,
}: {
  song: Song | null
  songs: readonly Song[]
  families: readonly SongFamily[]
  presetFamilyId: string | null
  saving: boolean
  toast: string | null
  canEdit: (song: Song) => boolean
  onCancel: () => void
  onSubmit: (draft: SongDraft) => Promise<void>
  onQuickAdd: (draft: SongDraft) => Promise<void>
  onSetMoment: (song: Song, moment: SongMomentId | null) => Promise<void>
  onSetFamily: (song: Song, familyId: string | null) => Promise<void>
  player: PreviewPlayer
}) {
  const knownFamily = song?.familyId && families.some((family) => family.id === song.familyId) ? song.familyId : ''
  const [title, setTitle] = useState(song?.title ?? '')
  const [artist, setArtist] = useState(song?.artist ?? '')
  const [artworkUrl] = useState(song?.artworkUrl ?? '')
  const [previewUrl] = useState(song?.previewUrl ?? '')
  const [url, setUrl] = useState(song?.url ?? '')
  const [moment, setMoment] = useState<SongMomentId | ''>(song?.moment ?? '')
  const [familyId, setFamilyId] = useState(knownFamily || (song ? '' : presetFamilyId && families.some((family) => family.id === presetFamilyId) ? presetFamilyId : ''))
  const [duration, setDuration] = useState(durationInputValue(song?.durationSeconds ?? null))
  const [notes, setNotes] = useState(song?.notes ?? '')
  const [manual, setManual] = useState(song !== null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<ItunesSong[]>([])
  const [searching, setSearching] = useState(false)
  const [addingId, setAddingId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const term = query.trim()
    if (term.length < 2) return
    let active = true
    const handle = window.setTimeout(() => {
      setSearching(true)
      void searchItunesSongs(term)
        .then((found) => {
          if (active) setResults(found)
        })
        .catch(() => {
          if (active) setResults([])
        })
        .finally(() => {
          if (active) setSearching(false)
        })
    }, 350)
    return () => {
      active = false
      window.clearTimeout(handle)
    }
  }, [query])
  const visibleResults = query.trim().length < 2 ? [] : results
  const showSearching = query.trim().length >= 2 && searching

  async function addResult(result: ItunesSong) {
    const listed = songs.find((item) => sameSongTitleArtist(item, { title: result.trackName, artist: result.artistName }))
    if (listed || addingId !== null) return
    player.stop()
    setAddingId(result.trackId)
    setError(null)
    try {
      await onQuickAdd({
        title: result.trackName,
        artist: result.artistName,
        url: '',
        artworkUrl: result.artworkUrl100,
        previewUrl: result.previewUrl,
        moment: null,
        familyId: familyId || null,
        durationSeconds: secondsFromMillis(result.trackTimeMillis),
        notes: '',
      })
    } catch (failure) {
      setError(messageFrom(failure))
    } finally {
      setAddingId(null)
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!manual) return
    player.stop()
    try {
      const draft = normalizeSong({
        title,
        artist,
        url,
        artworkUrl,
        previewUrl,
        moment: moment || null,
        familyId: familyId || null,
        durationSeconds: parseDurationInput(duration),
        notes,
      })
      await onSubmit(draft)
    } catch (failure) {
      setError(messageFrom(failure))
    }
  }

  return (
    <form className="stack-form" onSubmit={(event) => void handleSubmit(event)}>
      {toast && <p className="toast" role="status">{toast}</p>}
      {!song && (
        <label className="field">
          <span>חיפוש שיר</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="שם שיר או אמן" enterKeyHint="search" />
        </label>
      )}
      {showSearching && <p className="hint">מחפשים…</p>}
      {visibleResults.length > 0 && (
        <ul className="track-list track-search">
          {visibleResults.map((result) => {
            const listed = songs.find((item) => sameSongTitleArtist(item, { title: result.trackName, artist: result.artistName }))
            return (
              <li key={result.trackId}>
                <TrackRow
                  title={result.trackName}
                  artist={result.artistName}
                  artworkUrl={result.artworkUrl100}
                  previewUrl={result.previewUrl}
                  playing={player.playingId === `itunes-${result.trackId}`}
                  progress={player.playingId === `itunes-${result.trackId}` ? player.progress : 0}
                  onToggle={() => player.toggle(`itunes-${result.trackId}`, result.previewUrl)}
                  onActivate={listed || addingId !== null ? undefined : () => void addResult(result)}
                  meta={
                    <>
                      {result.collectionName && <span>{result.collectionName}</span>}
                      {secondsFromMillis(result.trackTimeMillis) != null && (
                        <span>{durationInputValue(secondsFromMillis(result.trackTimeMillis))}</span>
                      )}
                    </>
                  }
                  end={listed ? (
                    <span className="already-badge">כבר ברשימה</span>
                  ) : (
                    <button type="button" className="btn btn-primary add-song" disabled={addingId !== null} onClick={() => void addResult(result)}>
                      {addingId === result.trackId ? 'מוסיף…' : '+ הוסף'}
                    </button>
                  )}
                />
                {listed && canEdit(listed) && (
                  <label className="field itunes-moment">
                    <span>רגע</span>
                    <select
                      aria-label={`רגע עבור ${listed.title}`}
                      value={listed.moment ?? ''}
                      onChange={(event) => {
                        const next = (event.target.value || null) as SongMomentId | null
                        void onSetMoment(listed, next).catch((failure: unknown) => setError(messageFrom(failure)))
                      }}
                    >
                      <option value="">ללא רגע</option>
                      {SONG_MOMENTS.map((item) => (
                        <option key={item.id} value={item.id}>{item.label}</option>
                      ))}
                    </select>
                  </label>
                )}
                {listed && canEdit(listed) && families.length > 0 && (
                  <label className="field itunes-moment">
                    <span>משפחה</span>
                    <select
                      aria-label={`משפחה עבור ${listed.title}`}
                      value={families.some((family) => family.id === listed.familyId) ? listed.familyId ?? '' : ''}
                      onChange={(event) => {
                        void onSetFamily(listed, event.target.value || null).catch((failure: unknown) => setError(messageFrom(failure)))
                      }}
                    >
                      <option value="">ללא משפחה</option>
                      {families.map((family) => (
                        <option key={family.id} value={family.id}>{family.name}</option>
                      ))}
                    </select>
                  </label>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {!song && !manual && (
        <button type="button" className="text-button" onClick={() => setManual(true)}>
          לא מצאתם? הקלידו ידנית
        </button>
      )}
      {manual && (
        <>
          <label className="field">
            <span>שם השיר</span>
            <input value={title} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <label className="field">
            <span>אמן</span>
            <input value={artist} onChange={(event) => setArtist(event.target.value)} />
          </label>
          <label className="field">
            <span>קישור</span>
            <input value={url} onChange={(event) => setUrl(event.target.value)} dir="ltr" className="ltr-field" inputMode="url" placeholder="https:// או Spotify" />
          </label>
          <label className="field">
            <span>רגע</span>
            <select value={moment} onChange={(event) => setMoment(event.target.value as SongMomentId | '')}>
              <option value="">ללא רגע</option>
              {SONG_MOMENTS.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>משפחה</span>
            <select value={familyId} onChange={(event) => setFamilyId(event.target.value)}>
              <option value="">ללא משפחה</option>
              {families.map((family) => (
                <option key={family.id} value={family.id}>{family.name}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>משך</span>
            <input value={duration} onChange={(event) => setDuration(event.target.value)} dir="ltr" className="ltr-field" inputMode="numeric" placeholder="3:45" />
          </label>
          <p className="hint">דקות:שניות, למשל 3:45. אפשר גם להקליד 345.</p>
          <label className="field">
            <span>הערה</span>
            <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} />
          </label>
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={() => { player.stop(); onCancel() }} disabled={saving || addingId !== null}>ביטול</button>
        {manual && <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'שומר…' : 'שמירה'}</button>}
      </div>
    </form>
  )
}

type PreviewPlayer = ReturnType<typeof usePreviewPlayer>

function usePreviewPlayer() {
  const audio = useRef<HTMLAudioElement | null>(null)
  const [playingId, setPlayingId] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    const player = new Audio()
    audio.current = player
    const onTime = () => setProgress(player.duration ? player.currentTime / player.duration : 0)
    const onEnded = () => {
      setPlayingId(null)
      setProgress(0)
    }
    const onHide = () => {
      if (!document.hidden) return
      player.pause()
      setPlayingId(null)
    }
    player.addEventListener('timeupdate', onTime)
    player.addEventListener('ended', onEnded)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      player.pause()
      player.removeEventListener('timeupdate', onTime)
      player.removeEventListener('ended', onEnded)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [])

  function toggle(id: string, url: string) {
    const player = audio.current
    if (!player || !url) return
    if (playingId === id && !player.paused) {
      player.pause()
      setPlayingId(null)
      return
    }
    if (player.src !== url) player.src = url
    setPlayingId(id)
    setProgress(0)
    void player.play()
  }

  function stop() {
    audio.current?.pause()
    setPlayingId(null)
    setProgress(0)
  }

  return { playingId, progress, toggle, stop }
}

function TrackRow({
  title,
  artist,
  artworkUrl,
  previewUrl,
  playing,
  progress,
  onToggle,
  onActivate,
  meta,
  end,
}: {
  title: string
  artist: string
  artworkUrl: string
  previewUrl: string
  playing: boolean
  progress: number
  onToggle: () => void
  onActivate?: () => void
  meta: ReactNode
  end: ReactNode
}) {
  const dash = 100.5
  return (
    <div className="track-row">
      <button
        type="button"
        className="track-art"
        disabled={!previewUrl}
        aria-label={previewUrl ? (playing ? `השהיית ${title}` : `השמעת קטע מ-${title}`) : title}
        onClick={previewUrl ? onToggle : undefined}
      >
        {artworkUrl ? <img src={artworkUrl} alt="" /> : <span className="track-placeholder" aria-hidden="true">♪</span>}
        {previewUrl && <span className="track-play" aria-hidden="true">{playing ? '❚❚' : '▶'}</span>}
        {playing && (
          <svg className="track-ring" viewBox="0 0 36 36" aria-hidden="true">
            <circle cx="18" cy="18" r="16" />
            <circle cx="18" cy="18" r="16" style={{ strokeDasharray: dash, strokeDashoffset: dash * (1 - progress) }} />
          </svg>
        )}
      </button>
      {onActivate ? (
        <button type="button" className="track-copy" onClick={onActivate}>
          <strong>{title}</strong>
          {artist && <span className="track-artist">{artist}</span>}
          <span className="track-meta">{meta}</span>
        </button>
      ) : (
        <div className="track-copy">
          <strong>{title}</strong>
          {artist && <span className="track-artist">{artist}</span>}
          <span className="track-meta">{meta}</span>
        </div>
      )}
      {end}
    </div>
  )
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M10.5 4a6.5 6.5 0 0 1 5.1 10.5l4 4-1.4 1.4-4-4A6.5 6.5 0 1 1 10.5 4zm0 2a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z" fill="currentColor" />
    </svg>
  )
}

function familyChip(families: readonly SongFamily[], song: Song) {
  const family = families.find((item) => item.id === song.familyId)
  if (!family) return null
  return (
    <span className="family-mini">
      <i style={{ background: family.color }} aria-hidden="true" />
      {family.name}
    </span>
  )
}

function filterSongs(songs: readonly Song[], search: string, moment: MomentFilter, families: readonly SongFamily[]): Song[] {
  const needle = search.trim().toLocaleLowerCase('he')
  return songs.filter((song) => {
    if (moment === 'none' && song.moment !== null) return false
    if (moment !== 'all' && moment !== 'none' && song.moment !== moment) return false
    if (!needle) return true
    const familyName = families.find((family) => family.id === song.familyId)?.name ?? ''
    return `${song.title} ${song.artist} ${song.notes} ${song.addedByName} ${familyName}`.toLocaleLowerCase('he').includes(needle)
  })
}

function groupSongs(songs: readonly Song[], moment: MomentFilter): Array<{ id: string; label: string; songs: Song[] }> {
  const order: Array<SongMomentId | null> =
    moment === 'all' ? [...SONG_MOMENTS.map((item) => item.id), null] : [moment === 'none' ? null : moment]
  return order
    .map((id) => ({
      id: id ?? 'none',
      label: momentLabel(id),
      songs: songs
        .filter((song) => song.moment === id)
        .slice()
        .sort((a, b) => a.title.localeCompare(b.title, 'he')),
    }))
    .filter((group) => group.songs.length > 0)
}
