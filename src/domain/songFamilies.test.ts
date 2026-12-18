import { describe, expect, it } from 'vitest'
import {
  createSongFamily,
  donutArcs,
  donutSlicePath,
  formatMusicDuration,
  formatSharePercent,
  musicDistribution,
  nextFamilyColor,
  normalizeSongFamilies,
  parseDurationInput,
  readSongFamilies,
  secondsFromMillis,
  sharePercents,
  UNASSIGNED_FAMILY_ID,
  type SongFamily,
} from './songFamilies.ts'

const family = (id: string, name: string, color = '#3e6b54'): SongFamily => ({ id, name, color })

describe('song family duration', () => {
  it('parses mm:ss and clears an empty or zero value', () => {
    expect(parseDurationInput('')).toBeNull()
    expect(parseDurationInput('  ')).toBeNull()
    expect(parseDurationInput('0:00')).toBeNull()
    expect(parseDurationInput('3:45')).toBe(225)
    expect(parseDurationInput('03:05')).toBe(185)
    expect(parseDurationInput('1:02:03')).toBe(3723)
    expect(parseDurationInput('345')).toBe(225)
    expect(parseDurationInput('4500')).toBe(45 * 60)
    expect(secondsFromMillis(225_000)).toBe(225)
    expect(secondsFromMillis(0)).toBeNull()
    expect(parseDurationInput('90')).toBe(90)
    expect(() => parseDurationInput('3:60')).toThrow(/duration/)
    expect(() => parseDurationInput('999')).toThrow(/duration/)
    expect(() => parseDurationInput('4:00:00')).toThrow(/duration/)
  })

  it('formats short tracks as mm:ss and longer totals in Hebrew', () => {
    expect(formatMusicDuration(0)).toBe('0:00')
    expect(formatMusicDuration(42)).toBe('0:42')
    expect(formatMusicDuration(90)).toBe('1:30')
    expect(formatMusicDuration(9 * 60 + 5)).toBe('9:05')
    expect(formatMusicDuration(10 * 60)).toBe('10 דק׳')
    expect(formatMusicDuration(24 * 60)).toBe('24 דק׳')
    expect(formatMusicDuration(24 * 60 + 40)).toBe('25 דק׳')
    expect(formatMusicDuration(60 * 60)).toBe('1 שעה')
    expect(formatMusicDuration(60 * 60 + 12 * 60)).toBe('1 שעה 12 דק׳')
    expect(formatMusicDuration(2 * 60 * 60)).toBe('שעתיים')
    expect(formatMusicDuration(Number.NaN)).toBe('0:00')
    expect(formatSharePercent(null)).toBe('—')
    expect(formatSharePercent(Number.NaN)).toBe('—')
    expect(formatSharePercent(42)).toBe('42%')
  })
})

describe('song families', () => {
  it('keeps a cohesive default color and rejects a broken list on save', () => {
    expect(nextFamilyColor([])).toBe('#3e6b54')
    expect(nextFamilyColor([{ color: '#3e6b54' }])).toBe('#c4897b')
    const created = createSongFamily('  עדתיים  ', [])
    expect(created.name).toBe('עדתיים')
    expect(created.color).toBe('#3e6b54')
    expect(created.id.startsWith('f_')).toBe(true)
    expect(normalizeSongFamilies([family('f_a', 'פסקולים', '#C4897B')])).toEqual([
      { id: 'f_a', name: 'פסקולים', color: '#c4897b' },
    ])
    expect(() => normalizeSongFamilies([family('f_a', '   ')])).toThrow(/song-families/)
    expect(() => normalizeSongFamilies([family('bad id', 'עדתיים')])).toThrow(/song-families/)
  })

  it('reads stored families and skips junk without dropping the rest', () => {
    expect(readSongFamilies(undefined)).toEqual([])
    expect(readSongFamilies([
      { id: 'f_a', name: 'קלאסיקות', color: '#B08968' },
      { nope: true },
      { id: 'f_a', name: 'כפול', color: '#3e6b54' },
      { id: 'f_b', name: '', color: '#3e6b54' },
    ])).toEqual([{ id: 'f_a', name: 'קלאסיקות', color: '#b08968' }])
  })
})

describe('music distribution', () => {
  const families = [family('f_a', 'עדתיים', '#3e6b54'), family('f_b', 'פסקולים', '#c4897b')]

  it('weights families by duration and leaves songs without a duration out of the percent', () => {
    const result = musicDistribution(families, [
      { familyId: 'f_a', durationSeconds: 60 },
      { familyId: 'f_a', durationSeconds: null },
      { familyId: 'f_a', durationSeconds: Number.NaN },
      { familyId: 'f_b', durationSeconds: 120 },
      { familyId: null, durationSeconds: 180 },
      { familyId: 'missing', durationSeconds: 60 },
    ])
    expect(result.totalSeconds).toBe(420)
    expect(result.songCount).toBe(6)
    expect(result.missingCount).toBe(2)
    expect(result.timedCount).toBe(4)
    const byId = Object.fromEntries(result.shares.map((share) => [share.id, share]))
    expect(byId.f_a).toMatchObject({ songCount: 3, missingCount: 2, seconds: 60, percent: 14 })
    expect(byId.f_b).toMatchObject({ songCount: 1, seconds: 120, percent: 29 })
    expect(byId[UNASSIGNED_FAMILY_ID]).toMatchObject({ name: 'ללא משפחה', songCount: 2, seconds: 240, percent: 57 })
    const timed = result.shares.filter((share) => share.seconds > 0)
    expect(timed.reduce((sum, share) => sum + (share.percent ?? 0), 0)).toBe(100)
    expect(result.shares.every((share) => share.percent === null || Number.isInteger(share.percent))).toBe(true)
    expect(result.shares.some((share) => Number.isNaN(share.percent))).toBe(false)
  })

  it('does not invent a percent when every song is missing a duration', () => {
    const result = musicDistribution(families, [
      { familyId: 'f_a', durationSeconds: null },
      { familyId: null, durationSeconds: 0 },
    ])
    expect(result.totalSeconds).toBe(0)
    expect(result.missingCount).toBe(2)
    expect(result.shares.map((share) => share.percent)).toEqual([null, null, null])
    expect(formatSharePercent(result.shares[0]?.percent ?? null)).toBe('—')
    expect(sharePercents([0, Number.NaN])).toEqual([null, null])
  })

  it('keeps an empty custom family visible and draws a gap only between real slices', () => {
    const result = musicDistribution(families, [{ familyId: 'f_b', durationSeconds: 90 }])
    expect(result.shares.map((share) => share.id)).toEqual(['f_a', 'f_b'])
    expect(result.shares[0]).toMatchObject({ songCount: 0, percent: 0, seconds: 0 })
    const arcs = donutArcs(result.shares)
    expect(arcs).toHaveLength(1)
    expect(arcs[0]).toMatchObject({ id: 'f_b', start: 0, end: 360 })
    const split = donutArcs([
      { id: 'f_a', seconds: 50 },
      { id: 'f_b', seconds: 50 },
    ])
    expect(split[0]?.end).toBeCloseTo(177.6)
    expect(split[1]?.start).toBeCloseTo(180)
    expect(donutSlicePath(100, 100, 80, 52, 0, 360)).toContain('A')
    expect(donutSlicePath(100, 100, 80, 52, 0, 0)).toBe('')
    expect(donutArcs([])).toEqual([])
  })
})
