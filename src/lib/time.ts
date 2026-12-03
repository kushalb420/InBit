export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const pad = (n: number) => String(n).padStart(2, '0')

export const toDateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export function fromDateKey(key: string) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(key: string, n: number) {
  const d = fromDateKey(key)
  d.setDate(d.getDate() + n)
  return toDateKey(d)
}

export const daysBetween = (a: string, b: string) =>
  Math.round((fromDateKey(b).getTime() - fromDateKey(a).getTime()) / 86_400_000)

export const weekdayOf = (key: string) => (fromDateKey(key).getDay() + 6) % 7

let hour12 = false

export function setHour12(value: boolean) {
  hour12 = value
}

/** A time of day in the student's chosen clock style. */
export function clock(min: number) {
  const hour = Math.floor(min / 60) % 24
  const minutes = pad(min % 60)
  if (!hour12) return `${pad(hour)}:${minutes}`
  return `${hour % 12 || 12}:${minutes} ${hour < 12 ? 'AM' : 'PM'}`
}

export function span(min: number) {
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  if (!h) return `${m} min`
  return m ? `${h}h ${m}m` : `${h}h`
}

export const formatDate = (key: string, opts: Intl.DateTimeFormatOptions) =>
  fromDateKey(key).toLocaleDateString('en-GB', opts)

export function relativeDay(key: string, today: string) {
  const diff = daysBetween(today, key)
  if (diff === 0) return 'today'
  if (diff === 1) return 'tomorrow'
  if (diff === -1) return 'yesterday'
  if (diff > 1 && diff < 7) return DAY_NAMES[weekdayOf(key)]
  return formatDate(key, { day: 'numeric', month: 'short' })
}

// A day may run past midnight. Its end, and anything after midnight, is then
// counted past 1440: 1:00 AM at the end of Monday is Monday, minute 1500.

/** The end of a day that starts at `start` and finishes at the given clock time. */
export function endAfter(start: number, time: number) {
  const t = time % 1440
  return t > start ? t : t + 1440
}

/** A clock time as minutes of the day it belongs to. */
export const intoDay = (time: number, dayEnd: number) => (time < dayEnd - 1440 ? time + 1440 : time)

/** Until the day ends, the early hours still count as the day before. */
export const logicalNow = (date: string, minute: number, dayEnd: number) =>
  minute < dayEnd - 1440 ? { date: addDays(date, -1), minute: minute + 1440 } : { date, minute }

export const uid = () => Math.random().toString(36).slice(2, 10)
