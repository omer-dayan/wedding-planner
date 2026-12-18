import { describe, expect, it } from 'vitest'
import { canEditSong, normalizeSong, normalizeSongUrl, parseStoredSong, sameSongTitleArtist, spotifyTrackId } from './songs.ts'

const blank = { artworkUrl: '', previewUrl: '', moment: null, familyId: null, durationSeconds: null, notes: '' }

describe('songs', () => {
  it('requires a title and accepts only http(s) links', () => {
    expect(normalizeSongUrl('')).toBe('')
    expect(normalizeSongUrl('https://open.spotify.com/track/abc')).toBe('https://open.spotify.com/track/abc')
    expect(() => normalizeSongUrl('spotify:track:abc')).toThrow(/invalid-url/)
    expect(() => normalizeSong({ title: '  ', artist: '', url: '', ...blank })).toThrow(/title-required/)
    expect(normalizeSong({
      title: '  שיר  ',
      artist: 'אמן',
      url: 'http://youtu.be/x',
      artworkUrl: '',
      previewUrl: 'https://audio.example/preview.m4a',
      moment: 'dancing',
      familyId: 'f_edot',
      durationSeconds: 225,
      notes: '',
    })).toMatchObject({
      title: 'שיר',
      url: 'http://youtu.be/x',
      previewUrl: 'https://audio.example/preview.m4a',
      moment: 'dancing',
      familyId: 'f_edot',
      durationSeconds: 225,
    })
    expect(() => normalizeSong({ title: 'שיר', artist: '', url: '', ...blank, durationSeconds: 3.5 })).toThrow(/duration/)
    expect(() => normalizeSong({ title: 'שיר', artist: '', url: '', ...blank, familyId: 'not an id' })).toThrow(/family/)
  })

  it('keeps an older song that has no family or duration', () => {
    const stored = parseStoredSong({
      id: 'song-1',
      title: 'שיר ישן',
      artist: 'אמן',
      url: '',
      moment: 'dancing',
      notes: '',
      addedByEmail: 'owner@example.com',
      addedByName: 'בעלים',
      addedByRole: 'groom',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    expect(stored).toMatchObject({ id: 'song-1', familyId: null, durationSeconds: null, moment: 'dancing' })
    expect(parseStoredSong({
      id: 'song-2',
      title: 'שיר',
      artist: '',
      url: '',
      familyId: 'not an id',
      durationSeconds: -4,
      notes: '',
    })).toMatchObject({ familyId: null, durationSeconds: null })
  })

  it('treats the same title and artist as one song', () => {
    expect(sameSongTitleArtist({ title: '  מלכת   הדור ', artist: 'Omer Adam' }, { title: 'מלכת הדור', artist: 'omer adam' })).toBe(true)
    expect(sameSongTitleArtist({ title: 'מלכת הדור', artist: 'Omer Adam' }, { title: 'מלכת הדור', artist: 'אחר' })).toBe(false)
  })

  it('reads the track id from a pasted Spotify link', () => {
    expect(spotifyTrackId('https://open.spotify.com/track/abc123?si=xyz')).toBe('abc123')
  })

  it('lets the author, the couple, and the owner edit a song', () => {
    const wedding = {
      ownerEmail: 'owner@example.com',
      memberRoles: {
        'owner@example.com': 'groom',
        'bride@example.com': 'bride',
        'moti@example.com': 'groom_brother',
      },
    }
    const song = { addedByEmail: 'moti@example.com' }
    expect(canEditSong(wedding, 'moti@example.com', song)).toBe(true)
    expect(canEditSong(wedding, 'other@example.com', song)).toBe(false)
    expect(canEditSong(wedding, 'bride@example.com', song)).toBe(true)
    expect(canEditSong(wedding, 'owner@example.com', song)).toBe(true)
    expect(canEditSong(null, null, song)).toBe(true)
  })
})
