import { describe, expect, it } from 'vitest'
import { countdownParts, weddingMoment } from './countdown.ts'

describe('countdown', () => {
  it('targets 19:30 on the wedding day', () => {
    const moment = weddingMoment('2027-06-10')
    expect([moment?.getHours(), moment?.getMinutes(), moment?.getDate()]).toEqual([19, 30, 10])
    expect(weddingMoment('2027-02-30')).toBeNull()
    expect(weddingMoment('nope')).toBeNull()
  })

  it('splits the time left into months, days, hours, minutes and seconds', () => {
    const now = new Date(2026, 11, 3, 10, 0, 0)
    expect(countdownParts(new Date(2027, 5, 10, 19, 30, 0), now)).toEqual({ months: 6, days: 7, hours: 9, minutes: 30, seconds: 0, past: false })
    expect(countdownParts(new Date(2026, 11, 3, 10, 0, 5), now)).toMatchObject({ months: 0, days: 0, seconds: 5 })
    expect(countdownParts(new Date(2026, 11, 1), now).past).toBe(true)
  })
})
