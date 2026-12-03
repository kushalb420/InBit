import { dayFrame } from './scheduler'
import { addDays } from './time'
import type { AppData, Category } from './types'

export interface DayStat {
  date: string
  focused: number
  /** Time that was open once classes, events and meals were taken out. */
  open: number
}

export function weekStats(data: AppData, today: string) {
  const days: DayStat[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6)
    const focused = data.logs.filter((l) => l.date === date).reduce((s, l) => s + l.minutes, 0)
    // Logged time is carved out of the frame's free list, so add it back.
    const open = dayFrame(data, date).free.reduce((s, f) => s + (f.end - f.start), 0) + focused
    return { date, focused, open }
  })

  const byCategory = new Map<Category, number>()
  for (const l of data.logs) {
    if (l.date >= days[0].date && l.date <= today) byCategory.set(l.category, (byCategory.get(l.category) ?? 0) + l.minutes)
  }

  const focused = days.reduce((s, d) => s + d.focused, 0)
  const open = days.reduce((s, d) => s + d.open, 0)

  // Today does not break a streak until it is over.
  let cursor = data.logs.some((l) => l.date === today) ? today : addDays(today, -1)
  let streak = 0
  while (data.logs.some((l) => l.date === cursor)) {
    streak++
    cursor = addDays(cursor, -1)
  }

  return {
    days,
    focused,
    open,
    used: open ? Math.round((focused / open) * 100) : 0,
    byCategory: [...byCategory].sort((a, b) => b[1] - a[1]),
    streak,
  }
}
