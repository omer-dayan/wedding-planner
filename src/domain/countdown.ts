import { isRealDate } from './blockedDates.ts'

export interface CountdownParts {
  months: number
  days: number
  hours: number
  minutes: number
  seconds: number
  /** True once the target has passed. */
  past: boolean
}

/** The wedding moment: the given day at 19:30 local time, or null for an invalid date. */
export function weddingMoment(date: string): Date | null {
  if (!isRealDate(date)) return null
  const [year, month, day] = date.split('-').map(Number)
  return new Date(year, month - 1, day, 19, 30, 0, 0)
}

/** Whole calendar months first, then the days, hours, minutes and seconds left over. */
export function countdownParts(target: Date, now: Date): CountdownParts {
  if (target.getTime() <= now.getTime()) return { months: 0, days: 0, hours: 0, minutes: 0, seconds: 0, past: true }
  let months = (target.getFullYear() - now.getFullYear()) * 12 + target.getMonth() - now.getMonth()
  const shifted = (count: number) => {
    const day = new Date(now)
    day.setMonth(now.getMonth() + count)
    // A month without that day (e.g. 31 Jan + 1 month) ends on its last day instead of spilling over.
    if (day.getDate() !== now.getDate()) day.setDate(0)
    return day
  }
  while (months > 0 && shifted(months).getTime() > target.getTime()) months -= 1
  let rest = Math.floor((target.getTime() - shifted(months).getTime()) / 1000)
  const days = Math.floor(rest / 86400)
  rest -= days * 86400
  const hours = Math.floor(rest / 3600)
  rest -= hours * 3600
  const minutes = Math.floor(rest / 60)
  return { months, days, hours, minutes, seconds: rest - minutes * 60, past: false }
}
