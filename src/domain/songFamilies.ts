import { ValidationError } from './errors.ts'

/** Upper bound for one track. Kept in sync with firestore.rules (`durationSeconds`). */
export const MAX_DURATION_SECONDS = 3 * 60 * 60

const HEX = /^#[0-9a-f]{6}$/
const FAMILY_ID = /^[A-Za-z0-9_-]{1,80}$/

export interface SongFamily {
  id: string
  name: string
  color: string
}

/** Warm swatches that sit with the sage, blush, and gold already used in the app. */
export const FAMILY_PALETTE = [
  { id: 'sage', color: '#3e6b54', label: 'ירוק מרווה' },
  { id: 'blush', color: '#c4897b', label: 'ורוד עתיק' },
  { id: 'gold', color: '#b08968', label: 'זהב' },
  { id: 'plum', color: '#5c4d78', label: 'שזיף' },
  { id: 'dusk', color: '#3d6e8a', label: 'כחול ערב' },
  { id: 'terra', color: '#8d5a44', label: 'טרקוטה' },
  { id: 'olive', color: '#6b7c4a', label: 'זית' },
  { id: 'berry', color: '#a35d6a', label: 'פירות יער' },
  { id: 'honey', color: '#c4a35a', label: 'דבש' },
  { id: 'wine', color: '#7a4a62', label: 'יין' },
] as const

export const UNASSIGNED_FAMILY_ID = 'unassigned'
export const UNASSIGNED_FAMILY_NAME = 'ללא משפחה'
export const UNASSIGNED_FAMILY_COLOR = '#8d8378'

const MAX_FAMILIES = 24
const MAX_NAME = 40

export function isSongFamilyId(value: unknown): value is string {
  return typeof value === 'string' && FAMILY_ID.test(value)
}

export function isFamilyColor(value: string): boolean {
  return HEX.test(value)
}

export function nextFamilyColor(existing: readonly { color: string }[]): string {
  const used = new Set(existing.map((family) => family.color))
  const free = FAMILY_PALETTE.find((swatch) => !used.has(swatch.color))
  return free?.color ?? FAMILY_PALETTE[existing.length % FAMILY_PALETTE.length].color
}

export function createSongFamily(name: string, existing: readonly SongFamily[]): SongFamily {
  return {
    id: `f_${crypto.randomUUID()}`,
    name: name.trim().replace(/\s+/g, ' '),
    color: nextFamilyColor(existing),
  }
}

export function normalizeSongFamilies(value: readonly SongFamily[]): SongFamily[] {
  if (value.length > MAX_FAMILIES) throw new ValidationError(['song-families'])
  const seen = new Set<string>()
  const next: SongFamily[] = []
  for (const family of value) {
    const name = family.name.trim().replace(/\s+/g, ' ')
    const color = family.color.trim().toLowerCase()
    if (!isSongFamilyId(family.id) || seen.has(family.id)) throw new ValidationError(['song-families'])
    if (!name || name.length > MAX_NAME || !isFamilyColor(color)) throw new ValidationError(['song-families'])
    seen.add(family.id)
    next.push({ id: family.id, name, color })
  }
  return next
}

/** Drop broken entries instead of hiding every family when one old record is odd. */
export function readSongFamilies(value: unknown): SongFamily[] {
  if (!Array.isArray(value)) return []
  const parsed: SongFamily[] = []
  const seen = new Set<string>()
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const record = entry as Record<string, unknown>
    const id = typeof record.id === 'string' ? record.id.trim() : ''
    const name = typeof record.name === 'string' ? record.name.trim().replace(/\s+/g, ' ') : ''
    const color = typeof record.color === 'string' ? record.color.trim().toLowerCase() : ''
    if (!isSongFamilyId(id) || seen.has(id) || !name || name.length > MAX_NAME || !isFamilyColor(color)) continue
    seen.add(id)
    parsed.push({ id, name, color })
    if (parsed.length >= MAX_FAMILIES) break
  }
  return parsed
}

export function readDurationSeconds(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) return null
  if (value < 1 || value > MAX_DURATION_SECONDS) return null
  return value
}

export function secondsFromMillis(millis: number): number | null {
  if (!Number.isFinite(millis) || millis <= 0) return null
  return readDurationSeconds(Math.round(millis / 1000))
}

/**
 * Empty input and 0:00 clear the duration.
 * Accepts `m:ss`, `h:mm:ss`, or digits typed on a phone keypad (`345` is 3:45).
 */
export function parseDurationInput(value: string): number | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  if (/^\d{1,4}$/.test(trimmed)) return finishDuration(compactDigits(trimmed))
  const parts = trimmed.split(':').map((part) => part.trim())
  if (parts.length < 2 || parts.length > 3 || parts.some((part) => !/^\d{1,4}$/.test(part))) {
    throw new ValidationError(['duration'])
  }
  const numbers = parts.map((part) => Number(part))
  if (numbers.length === 2) {
    const [minutes, secs] = numbers
    if (secs > 59) throw new ValidationError(['duration'])
    return finishDuration(minutes * 60 + secs)
  }
  const [hours, minutes, secs] = numbers
  if (minutes > 59 || secs > 59) throw new ValidationError(['duration'])
  return finishDuration(hours * 3600 + minutes * 60 + secs)
}

function compactDigits(digits: string): number {
  if (digits.length <= 2) return Number(digits)
  const secs = Number(digits.slice(-2))
  const minutes = Number(digits.slice(0, -2))
  if (secs > 59) throw new ValidationError(['duration'])
  return minutes * 60 + secs
}

function finishDuration(seconds: number): number | null {
  if (seconds === 0) return null
  if (seconds > MAX_DURATION_SECONDS) throw new ValidationError(['duration'])
  return seconds
}

export function durationInputValue(seconds: number | null): string {
  if (seconds == null || seconds <= 0) return ''
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const secs = seconds % 60
  const pad = (value: number) => String(value).padStart(2, '0')
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(secs)}`
  return `${minutes}:${pad(secs)}`
}

/**
 * Short tracks stay mm:ss. Longer totals use Hebrew minutes and hours,
 * rounded to the nearest minute so a family reads as `24 דק׳` or `1 שעה 12 דק׳`.
 */
export function formatMusicDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '0:00'
  const exact = Math.max(0, Math.round(totalSeconds))
  if (exact < 10 * 60) {
    const minutes = Math.floor(exact / 60)
    const secs = exact % 60
    return `${minutes}:${String(secs).padStart(2, '0')}`
  }
  const roundedMinutes = Math.round(exact / 60)
  const hours = Math.floor(roundedMinutes / 60)
  const minutes = roundedMinutes % 60
  if (hours === 0) return `${minutes} דק׳`
  const hourLabel = hours === 1 ? '1 שעה' : hours === 2 ? 'שעתיים' : `${hours} שעות`
  if (minutes === 0) return hourLabel
  if (minutes === 1) return `${hourLabel} ודקה`
  return `${hourLabel} ${minutes} דק׳`
}

export function formatSharePercent(percent: number | null): string {
  if (percent == null || !Number.isFinite(percent)) return '—'
  return `${Math.round(percent)}%`
}

export interface FamilyShare {
  id: string
  name: string
  color: string
  songCount: number
  missingCount: number
  seconds: number
  /** Null when no song in the library has a duration, so the UI never shows NaN or a fake 0%. */
  percent: number | null
}

export interface MusicDistribution {
  shares: FamilyShare[]
  totalSeconds: number
  songCount: number
  missingCount: number
  timedCount: number
}

interface TimedSong {
  familyId: string | null
  durationSeconds: number | null
}

/** Time shares follow track length. Songs with no duration stay in the count and out of the percent. */
export function musicDistribution(families: readonly SongFamily[], songs: readonly TimedSong[]): MusicDistribution {
  const known = new Set(families.map((family) => family.id))
  const buckets = new Map<string, { seconds: number; songCount: number; missingCount: number }>()
  const bucketFor = (id: string) => {
    const current = buckets.get(id)
    if (current) return current
    const created = { seconds: 0, songCount: 0, missingCount: 0 }
    buckets.set(id, created)
    return created
  }
  for (const song of songs) {
    const id = song.familyId && known.has(song.familyId) ? song.familyId : UNASSIGNED_FAMILY_ID
    const bucket = bucketFor(id)
    bucket.songCount += 1
    const duration = song.durationSeconds
    if (typeof duration === 'number' && Number.isFinite(duration) && duration > 0) bucket.seconds += duration
    else bucket.missingCount += 1
  }
  const ids = [...families.map((family) => family.id), ...(buckets.has(UNASSIGNED_FAMILY_ID) ? [UNASSIGNED_FAMILY_ID] : [])]
  const rows = ids.map((id) => {
    const family = families.find((item) => item.id === id)
    const bucket = buckets.get(id) ?? { seconds: 0, songCount: 0, missingCount: 0 }
    return {
      id,
      name: family?.name ?? UNASSIGNED_FAMILY_NAME,
      color: family?.color ?? UNASSIGNED_FAMILY_COLOR,
      songCount: bucket.songCount,
      missingCount: bucket.missingCount,
      seconds: bucket.seconds,
    }
  })
  const totalSeconds = rows.reduce((sum, row) => sum + row.seconds, 0)
  const percents = sharePercents(rows.map((row) => row.seconds))
  const shares = rows.map((row, index) => ({ ...row, percent: percents[index] ?? null }))
  const missingCount = shares.reduce((sum, share) => sum + share.missingCount, 0)
  return {
    shares,
    totalSeconds,
    songCount: songs.length,
    missingCount,
    timedCount: songs.length - missingCount,
  }
}

/** Integer percents of timed music. They sum to 100 whenever any duration exists, and are null otherwise. */
export function sharePercents(seconds: readonly number[]): Array<number | null> {
  const safe = seconds.map((value) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0))
  const total = safe.reduce((sum, value) => sum + value, 0)
  if (!(total > 0)) return safe.map(() => null)
  const exact = safe.map((value) => (value / total) * 100)
  const floors = exact.map((value) => Math.floor(value))
  let leftover = 100 - floors.reduce((sum, value) => sum + value, 0)
  const order = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .filter((item) => safe[item.index] > 0)
    .sort((left, right) => right.fraction - left.fraction || safe[right.index] - safe[left.index])
  const result = [...floors]
  for (const item of order) {
    if (leftover <= 0) break
    result[item.index] += 1
    leftover -= 1
  }
  return result.map((value, index) => (safe[index] > 0 ? value : 0))
}

export interface DonutArc {
  id: string
  start: number
  end: number
}

/** Clockwise arcs from 12 o'clock, with a small gap so neighboring families stay distinct. */
export function donutArcs(shares: readonly { id: string; seconds: number }[], gapDegrees = 2.4): DonutArc[] {
  const active = shares.filter((share) => share.seconds > 0 && Number.isFinite(share.seconds))
  const total = active.reduce((sum, share) => sum + share.seconds, 0)
  if (!(total > 0)) return []
  const gap = active.length > 1 ? gapDegrees : 0
  const budget = 360 - gap * active.length
  let cursor = 0
  return active.map((share) => {
    const sweep = (share.seconds / total) * budget
    const arc = { id: share.id, start: cursor, end: cursor + sweep }
    cursor += sweep + gap
    return arc
  })
}

export function donutSlicePath(cx: number, cy: number, outer: number, inner: number, start: number, end: number): string {
  const sweep = end - start
  if (!(sweep > 0) || !Number.isFinite(sweep)) return ''
  if (sweep >= 359.99) {
    return `${ringSector(cx, cy, outer, inner, start, start + 180)} ${ringSector(cx, cy, outer, inner, start + 180, start + 360)}`
  }
  return ringSector(cx, cy, outer, inner, start, end)
}

function ringSector(cx: number, cy: number, outer: number, inner: number, start: number, end: number): string {
  const large = end - start > 180 ? 1 : 0
  const [x1, y1] = polar(cx, cy, outer, start)
  const [x2, y2] = polar(cx, cy, outer, end)
  const [x3, y3] = polar(cx, cy, inner, end)
  const [x4, y4] = polar(cx, cy, inner, start)
  return `M ${num(x1)} ${num(y1)} A ${num(outer)} ${num(outer)} 0 ${large} 1 ${num(x2)} ${num(y2)} L ${num(x3)} ${num(y3)} A ${num(inner)} ${num(inner)} 0 ${large} 0 ${num(x4)} ${num(y4)} Z`
}

function polar(cx: number, cy: number, radius: number, degrees: number): [number, number] {
  const radians = ((degrees - 90) * Math.PI) / 180
  return [cx + radius * Math.cos(radians), cy + radius * Math.sin(radians)]
}

function num(value: number): string {
  return (Math.round(value * 100) / 100).toString()
}

export function songCountLabel(count: number): string {
  if (count === 1) return 'שיר אחד'
  return `${count} שירים`
}

export function missingDurationLabel(count: number): string {
  if (count <= 0) return ''
  if (count === 1) return 'שיר אחד בלי משך לא נכלל באחוזים'
  return `${count} שירים בלי משך לא נכללים באחוזים`
}
