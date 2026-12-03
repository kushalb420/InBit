import { isDone } from './scheduler'
import { addDays } from './time'
import type { AppData } from './types'

export const POINTS = { perMinute: 1, finishTask: 50, beatDeadline: 25, dailyGoal: 40 }

export const LEVELS = [
  { name: 'Seed', at: 0 },
  { name: 'Sprout', at: 300 },
  { name: 'Leafy', at: 800 },
  { name: 'Budding', at: 1600 },
  { name: 'In bloom', at: 2800 },
  { name: 'Orchard', at: 4500 },
]

export type Tone = 'pink' | 'butter' | 'sage' | 'lavender'

export interface Sticker {
  id: string
  title: string
  how: string
  tone: Tone
  have: number
  need: number
  earned: boolean
}

/**
 * Everything here is worked out from the log and task list, never stored, so
 * undoing a session also takes back what it earned.
 */
export function rewards(data: AppData, today: string) {
  const { logs, prefs } = data
  const byDay = new Map<string, number>()
  for (const l of logs) byDay.set(l.date, (byDay.get(l.date) ?? 0) + l.minutes)

  const finished = data.tasks
    .filter((t) => !t.repeat.length && isDone(data, t))
    .map((t) => {
      const lastLog = logs.filter((l) => l.taskId === t.id).map((l) => l.date).sort().pop()
      const on = t.completedAt ?? lastLog ?? today
      return { task: t, early: !!t.deadline && on <= t.deadline.date }
    })

  const goalDays = [...byDay.values()].filter((m) => m >= prefs.dailyGoal).length
  const minutes = logs.reduce((s, l) => s + l.minutes, 0)
  const earned =
    minutes * POINTS.perMinute +
    finished.length * POINTS.finishTask +
    finished.filter((f) => f.early).length * POINTS.beatDeadline +
    goalDays * POINTS.dailyGoal
  const spent = data.redeemed.reduce((s, r) => s + r.cost, 0)

  let index = 0
  while (index + 1 < LEVELS.length && earned >= LEVELS[index + 1].at) index++
  const level = LEVELS[index]
  const next = LEVELS[index + 1]

  // Longest run of consecutive days, so a streak sticker stays earned.
  let best = 0
  for (const date of byDay.keys()) {
    if (byDay.has(addDays(date, -1))) continue
    let length = 1
    while (byDay.has(addDays(date, length))) length++
    best = Math.max(best, length)
  }
  let cursor = byDay.has(today) ? today : addDays(today, -1)
  let streak = 0
  while (byDay.has(cursor)) {
    streak++
    cursor = addDays(cursor, -1)
  }

  const sticker = (id: string, title: string, how: string, tone: Tone, have: number, need: number): Sticker => ({
    id,
    title,
    how,
    tone,
    have: Math.min(have, need),
    need,
    earned: have >= need,
  })
  const count = (test: (l: AppData['logs'][number]) => boolean) => logs.filter(test).length

  const stickers = [
    sticker('first', 'First gap', 'Log your first session', 'pink', logs.length, 1),
    sticker('streak3', 'Three in a row', 'Log time three days running', 'butter', best, 3),
    sticker('streak7', 'Full week', 'Log time seven days running', 'lavender', best, 7),
    sticker('early', 'Early bird', 'Start 3 sessions before 10:00', 'butter', count((l) => l.start < 600), 3),
    sticker('night', 'Night owl', 'Start 3 sessions after 20:00', 'lavender', count((l) => l.start >= 1200), 3),
    sticker('gym', 'Strong week', 'Go to the gym on 5 days', 'sage', new Set(logs.filter((l) => l.category === 'gym').map((l) => l.date)).size, 5),
    sticker('deadline', 'Beat the clock', 'Finish 3 tasks before they are due', 'pink', finished.filter((f) => f.early).length, 3),
    sticker('goal', 'Goal getter', 'Hit your daily goal 5 times', 'sage', goalDays, 5),
    sticker('hours', 'Ten hours', 'Log 10 hours in total', 'butter', Math.floor(minutes / 60), 10),
  ]

  const todays = logs.filter((l) => l.date === today)
  const todayMinutes = byDay.get(today) ?? 0
  const quests = [
    { id: 'start', title: 'Fill one gap', have: Math.min(1, todays.length), need: 1 },
    { id: 'mix', title: 'Do two kinds of things', have: Math.min(2, new Set(todays.map((l) => l.category)).size), need: 2 },
    { id: 'goal', title: `Log ${prefs.dailyGoal} minutes`, have: Math.min(prefs.dailyGoal, todayMinutes), need: prefs.dailyGoal },
  ]

  return {
    earned,
    balance: Math.max(0, earned - spent),
    level: index + 1,
    levelName: level.name,
    nextName: next?.name,
    toNext: next ? next.at - earned : 0,
    levelProgress: next ? (earned - level.at) / (next.at - level.at) : 1,
    streak,
    todayMinutes,
    goal: prefs.dailyGoal,
    goalMet: todayMinutes >= prefs.dailyGoal,
    stickers,
    quests,
  }
}

export type Rewards = ReturnType<typeof rewards>
