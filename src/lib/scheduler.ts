import { classBuffers } from './buffers'
import { addDays, daysBetween, intoDay, logicalNow, relativeDay, span, weekdayOf } from './time'
import type { AppData, Block, Now, Pin, Preferences, Preferred, Task } from './types'

export const HORIZON = 14
/** A snooze this late keeps a task off the whole day, however late it runs. */
export const NOT_TODAY = 2880

export const PREFERRED_WINDOWS: Record<Exclude<Preferred, 'any'>, [number, number]> = {
  morning: [0, 12 * 60],
  afternoon: [12 * 60, 17 * 60],
  evening: [17 * 60, 48 * 60],
}

export interface Interval {
  start: number
  end: number
}

export interface Shortfall {
  taskId: string
  minutes: number
}

export interface Plan {
  days: Record<string, Block[]>
  /** Tasks that cannot be finished before their deadline. */
  shortfalls: Shortfall[]
}

export function subtract(free: Interval[], cut: Interval): Interval[] {
  return free.flatMap((f) => {
    if (cut.end <= f.start || cut.start >= f.end) return [f]
    const out: Interval[] = []
    if (cut.start > f.start) out.push({ start: f.start, end: cut.start })
    if (cut.end < f.end) out.push({ start: cut.end, end: f.end })
    return out
  })
}

export const loggedMinutes = (data: AppData, taskId: string, date?: string) =>
  data.logs.reduce((sum, l) => (l.taskId === taskId && (!date || l.date === date) ? sum + l.minutes : sum), 0)

export const remainingMinutes = (data: AppData, task: Task) =>
  task.completedAt ? 0 : Math.max(0, task.duration - loggedMinutes(data, task.id))

/**
 * Minutes of a repeating activity still to do on a date. One that can be split
 * stays open until the whole session is logged; scraps count as done.
 */
export function sessionLeft(data: AppData, task: Task, date: string) {
  const done = loggedMinutes(data, task.id, date)
  if (!done) return task.duration
  const left = task.duration - done
  return task.splittable && left >= 10 ? left : 0
}

export const isDone = (data: AppData, task: Task) =>
  !!task.completedAt || (task.repeat.length === 0 && remainingMinutes(data, task) === 0)

/** Everything fixed on a date, plus the free time left around it. */
export function dayFrame(data: AppData, date: string) {
  const { prefs } = data
  const fixed: Block[] = []
  let free: Interval[] = [{ start: prefs.dayStart, end: prefs.dayEnd }]

  for (const { slot: c, before, after } of classBuffers(data, date)) {
    fixed.push({ id: `c-${c.id}`, kind: 'class', title: c.title, detail: c.room, start: c.start, end: c.end, classId: c.id })
    free = subtract(free, { start: c.start - before, end: c.end + after })
  }
  for (const e of data.events) {
    if (e.date !== date) continue
    fixed.push({ id: `e-${e.id}`, kind: 'busy', title: e.title, start: e.start, end: e.end, eventId: e.id })
    free = subtract(free, { start: e.start - prefs.buffer, end: e.end + prefs.buffer })
  }
  for (const l of data.logs) {
    if (l.date !== date) continue
    const block = { start: l.start, end: l.start + l.minutes }
    fixed.push({ id: `l-${l.id}`, kind: 'done', title: l.title, category: l.category, taskId: l.taskId, ...block })
    free = subtract(free, block)
  }

  // Meals go in the first gap at or after the preferred time (within two hours).
  const meals = [
    { name: 'Breakfast', at: prefs.breakfastStart, length: prefs.breakfastLength },
    { name: 'Lunch', at: intoDay(prefs.lunchStart, prefs.dayEnd), length: prefs.lunchLength },
    { name: 'Dinner', at: intoDay(prefs.dinnerStart, prefs.dayEnd), length: prefs.dinnerLength },
  ]
  // A few minutes to clear up before getting back to work.
  const afterMeal = Math.min(10, prefs.buffer)
  for (const meal of meals) {
    if (meal.length <= 0) continue
    for (const f of free) {
      const start = Math.max(f.start, meal.at)
      if (start > meal.at + 120 || f.end - start < meal.length) continue
      const block = { start, end: start + meal.length }
      fixed.push({ id: `m-${meal.name}`, kind: 'meal', title: meal.name, ...block })
      free = subtract(free, { start, end: block.end + afterMeal })
      break
    }
  }

  fixed.sort((a, b) => a.start - b.start)
  return { fixed, free }
}

/**
 * Hand-placed sessions that still hold on a date. One is ignored once it has
 * passed, been pushed back, or no longer fits around the fixed commitments.
 */
export function livePins(data: AppData, date: string, from: Now): Pin[] {
  if (date < from.date) return []
  let { free } = dayFrame(data, date)
  const live: Pin[] = []
  for (const pin of (data.pins ?? []).filter((p) => p.date === date).sort((a, b) => a.start - b.start)) {
    const task = data.tasks.find((t) => t.id === pin.taskId)
    const end = pin.start + pin.minutes
    if (!task || task.completedAt) continue
    if (date === from.date && end <= from.minute) continue
    if (data.snoozes.some((s) => s.taskId === pin.taskId && s.date === date && pin.start < s.until)) continue
    if (!free.some((f) => f.start <= pin.start && end <= f.end)) continue
    free = subtract(free, { start: pin.start, end })
    live.push(pin)
  }
  return live
}

const pinBlock = (task: Task, pin: Pin): Block => ({
  id: `t-${task.id}-${pin.start}`,
  kind: 'task',
  title: task.title,
  category: task.category,
  taskId: task.id,
  start: pin.start,
  end: pin.start + pin.minutes,
  pinned: true,
})

interface Work {
  task: Task
  remaining: number
  /** Deadline had already passed when planning started. */
  overdue: boolean
}

/** A deadline in the small hours belongs to the day that is still running then. */
function dueInDay(task: Task, dayEnd: number): Task {
  const { deadline } = task
  return deadline ? { ...task, deadline: logicalNow(deadline.date, deadline.minute, dayEnd) } : task
}

function toWork(data: AppData, from: Now): Work[] {
  return data.tasks
    .filter((t) => !t.completedAt)
    .map((t) => dueInDay(t, data.prefs.dayEnd))
    .map((task) => ({
      task,
      remaining: task.repeat.length ? task.duration : remainingMinutes(data, task),
      overdue:
        !!task.deadline &&
        (task.deadline.date < from.date || (task.deadline.date === from.date && task.deadline.minute <= from.minute)),
    }))
    .filter((w) => w.remaining > 0)
}

export function score(task: Task, remaining: number, date: string, minute: number) {
  let value = task.priority * 12
  if (task.deadline) {
    const days = Math.max(0, daysBetween(date, task.deadline.date))
    value += 70 / (days + 0.7)
    // Large tasks with little runway need to start sooner.
    value += Math.min(30, remaining / (days + 1) / 4)
  }
  if (task.preferred !== 'any') {
    const [start, end] = PREFERRED_WINDOWS[task.preferred]
    value += minute >= start && minute < end ? 14 : -10
  }
  if (task.repeat.length) value += 8
  return value
}

/** Longest session of a task that fits into `room` minutes, or 0. */
export function fit(task: Task, remaining: number, room: number, minBlock: number, maxBlock: number) {
  if (!task.splittable) return remaining <= room ? remaining : 0
  let chunk = Math.min(remaining, maxBlock, room)
  // Avoid leaving a scrap too small to be worth scheduling later.
  const leftover = remaining - chunk
  if (leftover > 0 && leftover < minBlock) chunk = remaining <= room ? remaining : remaining - minBlock
  return chunk >= Math.min(minBlock, remaining) ? chunk : 0
}

/**
 * The earliest a new session may start at or after `at`, given the work already
 * done or planned: a short break after any session, a long one once the run of
 * work reaches about `stretch` minutes. A pause as long as the long break, for
 * whatever reason, starts a fresh run.
 */
export function rested(sessions: Interval[], at: number, prefs: Preferences) {
  const before = sessions.filter((s) => s.end <= at).sort((a, b) => b.end - a.end)
  if (!before.length) return { start: at, long: false }
  let worked = 0
  let next = before[0].end
  for (const s of before) {
    if (next > s.end && next - s.end >= prefs.longBreak) break
    worked += s.end - s.start
    next = s.start
  }
  const long = worked >= prefs.stretch - prefs.minBlock
  return { start: Math.max(at, before[0].end + (long ? prefs.longBreak : prefs.breakLength)), long }
}

/**
 * Greedy planner: walk each day's gaps in time order and give every position to
 * the highest-scoring task that fits there. Deadlines weigh into the score, so
 * urgent work lands first.
 */
export function buildPlan(data: AppData, from: Now, horizon = HORIZON): Plan {
  const { minBlock, maxBlock, breakLength } = data.prefs
  const work = toWork(data, from)
  const days: Record<string, Block[]> = {}

  // Hand-placed time is reserved first, so earlier days cannot use it up.
  const held: Record<string, Block[]> = {}
  for (let i = 0; i < horizon; i++) {
    const date = addDays(from.date, i)
    held[date] = livePins(data, date, from).flatMap((pin) => {
      const w = work.find((x) => x.task.id === pin.taskId)
      if (!w) return []
      if (w.task.repeat.length) return [pinBlock(w.task, pin)]
      const minutes = Math.min(pin.minutes, w.remaining)
      if (!minutes) return []
      w.remaining -= minutes
      return [pinBlock(w.task, { ...pin, minutes })]
    })
  }

  for (let i = 0; i < horizon; i++) {
    const date = addDays(from.date, i)
    const frame = dayFrame(data, date)
    const { fixed } = frame
    const free = held[date].reduce<Interval[]>(subtract, frame.free)
    // A day arranged by hand gets no extra, automatic sessions of that task.
    const arranged = new Set(held[date].map((b) => b.taskId))
    const earliest = i === 0 ? Math.ceil(from.minute / 5) * 5 : 0
    const gaps = free.map((f) => ({ start: Math.max(f.start, earliest), end: f.end })).filter((f) => f.end > f.start)
    const blocks = [...fixed, ...held[date]]
    const usedToday = new Map<string, number>()
    // What each repeating activity still needs on this date.
    const habits = new Map(work.filter((w) => w.task.repeat.includes(weekdayOf(date))).map((w) => [w.task.id, sessionLeft(data, w.task, date)]))

    // Everything that counts as work today, so breaks can be placed around it.
    const sessions: Interval[] = [...fixed.filter((b) => b.kind === 'done'), ...held[date]]

    gaps.forEach((gap, gapIndex) => {
      let cursor = gap.start
      let freeFrom: number | null = null
      // Leave a breather before a session that is already fixed in place.
      const meetsSession = sessions.some((s) => s.start === gap.end)
      const stop = meetsSession ? gap.end - breakLength : gap.end

      const closeFree = (end: number) => {
        if (freeFrom !== null && end > freeFrom) {
          const resting = meetsSession && end === gap.end && end - freeFrom <= breakLength
          blocks.push(
            resting
              ? { id: `b-${freeFrom}`, kind: 'break', title: 'Breather', start: freeFrom, end }
              : { id: `f-${freeFrom}`, kind: 'free', title: 'Open gap', start: freeFrom, end },
          )
        }
        freeFrom = null
      }

      while (cursor < gap.end) {
        const rest = rested(sessions, cursor, data.prefs)
        const start: number = rest.start
        let best: { w: Work; length: number; value: number } | null = null
        let wake = gap.end

        for (const w of work) {
          const { task } = w
          const isHabit = task.repeat.length > 0
          if (arranged.has(task.id)) continue
          const remaining = isHabit ? (habits.get(task.id) ?? 0) : w.remaining
          if (remaining <= 0) continue

          let limit = stop
          if (task.deadline && !w.overdue) {
            if (date > task.deadline.date) continue
            if (date === task.deadline.date) limit = Math.min(limit, task.deadline.minute)
          }

          const snooze = data.snoozes.find((s) => s.taskId === task.id && s.date === date)
          if (snooze && start < snooze.until) {
            if (snooze.until < gap.end) wake = Math.min(wake, Math.max(snooze.until, cursor + 5))
            continue
          }

          // Hold for the preferred time of day if it is still reachable today.
          if (task.preferred !== 'any') {
            const [prefStart] = PREFERRED_WINDOWS[task.preferred]
            const need = task.splittable ? Math.min(minBlock, remaining) : remaining
            const reachable =
              start < prefStart && gaps.slice(gapIndex).some((g) => g.end - Math.max(g.start, prefStart) >= need)
            if (reachable) {
              if (prefStart > cursor && prefStart < gap.end) wake = Math.min(wake, prefStart)
              continue
            }
          }

          // Spread long work across days unless the deadline demands more.
          let allowance = Infinity
          if (!isHabit) {
            const daysLeft = task.deadline ? Math.max(1, daysBetween(date, task.deadline.date) + 1) : 4
            const cap = Math.max(maxBlock * 2, Math.ceil(w.remaining / daysLeft))
            allowance = cap - (usedToday.get(task.id) ?? 0)
            if (allowance < Math.min(minBlock, w.remaining)) continue
          }

          const length = fit(task, remaining, Math.min(limit - start, allowance), minBlock, maxBlock)
          if (!length) continue
          const value = score(task, remaining, date, start)
          if (!best || value > best.value) best = { w, length, value }
        }

        if (best) {
          const { task } = best.w
          closeFree(cursor)
          if (start > cursor) {
            blocks.push({ id: `b-${cursor}`, kind: 'break', title: rest.long ? 'Long break' : 'Breather', start: cursor, end: start })
          }
          blocks.push({
            id: `t-${task.id}-${start}`,
            kind: 'task',
            title: task.title,
            category: task.category,
            taskId: task.id,
            start,
            end: start + best.length,
          })
          if (task.repeat.length) habits.set(task.id, task.splittable ? habits.get(task.id)! - best.length : 0)
          else best.w.remaining -= best.length
          usedToday.set(task.id, (usedToday.get(task.id) ?? 0) + best.length)
          cursor = start + best.length
          sessions.push({ start, end: cursor })
        } else {
          freeFrom ??= cursor
          cursor = wake > cursor ? wake : gap.end
        }
      }
      closeFree(gap.end)
    })

    days[date] = blocks.sort((a, b) => a.start - b.start)
  }

  const lastDate = addDays(from.date, horizon - 1)
  const shortfalls = work
    .filter((w) => !w.task.repeat.length && w.remaining > 0 && w.task.deadline && !w.overdue && w.task.deadline.date <= lastDate)
    .map((w) => ({ taskId: w.task.id, minutes: w.remaining }))

  return { days, shortfalls }
}

export interface Pick {
  task: Task
  minutes: number
  reasons: string[]
}

export interface Recommendation {
  state: 'class' | 'busy' | 'open' | 'closed'
  /** Block currently occupying the student, when state is class/busy. */
  current?: Block
  /** Minutes of rest worth taking before starting. */
  breather?: number
  /** Start of the window the picks are for. */
  start: number
  window: number
  nextFixed?: Block
  picks: Pick[]
}

/** Answers "what should I do now?" using the same scoring as the planner. */
export function recommend(data: AppData, now: Now): Recommendation {
  const { prefs } = data
  const frame = dayFrame(data, now.date)
  const held = livePins(data, now.date, now).flatMap((pin) => {
    const task = data.tasks.find((t) => t.id === pin.taskId)
    return task ? [pinBlock(task, pin)] : []
  })
  const fixed = [...frame.fixed, ...held].sort((a, b) => a.start - b.start)
  const free = held.reduce<Interval[]>(subtract, frame.free)
  const current = fixed.find((b) => (b.kind === 'class' || b.kind === 'busy') && b.start <= now.minute && now.minute < b.end)
  const from = current ? current.end : now.minute

  // A session placed by hand for this very moment is the answer.
  const placed = held.find((b) => b.start <= now.minute && now.minute < b.end)
  if (placed && !current) {
    const task = data.tasks.find((t) => t.id === placed.taskId)!
    const minutes = placed.end - now.minute
    return { state: 'open', start: now.minute, window: minutes, picks: [{ task, minutes, reasons: ['You put it here'] }] }
  }
  const gap = free.find((f) => f.end - Math.max(f.start, from) >= 10)

  if (!gap) return { state: current ? (current.kind === 'class' ? 'class' : 'busy') : 'closed', current, start: from, window: 0, picks: [] }

  const start = Math.max(gap.start, from)
  const window = gap.end - start
  const nextFixed = fixed.find((b) => b.kind !== 'done' && b.start >= gap.end)
  const today = weekdayOf(now.date)

  const picks = toWork(data, now)
    .filter(({ task }) => {
      if (held.some((b) => b.taskId === task.id)) return false
      if (task.repeat.length && (!task.repeat.includes(today) || !sessionLeft(data, task, now.date))) return false
      return !data.snoozes.some((s) => s.taskId === task.id && s.date === now.date && start < s.until)
    })
    .flatMap(({ task, remaining: total, overdue }) => {
      const remaining = task.repeat.length ? sessionLeft(data, task, now.date) : total
      const minutes = fit(task, remaining, window, Math.min(prefs.minBlock, window), prefs.maxBlock)
      if (!minutes) return []
      const reasons: string[] = []
      if (overdue) reasons.push('Past its deadline')
      else if (task.deadline) reasons.push(`Due ${relativeDay(task.deadline.date, now.date)}`)
      if (task.priority === 3) reasons.push('High priority')
      if (task.preferred !== 'any') {
        const [a, b] = PREFERRED_WINDOWS[task.preferred]
        if (start >= a && start < b) reasons.push(`You like this in the ${task.preferred}`)
      }
      if (task.repeat.length) reasons.push('On today’s routine')
      reasons.push(minutes === remaining ? 'Finishes in this gap' : `${span(minutes)} fits this gap`)
      return [{ task, minutes, reasons, value: score(task, remaining, now.date, start) }]
    })
    .sort((a, b) => b.value - a.value)
    .map(({ task, minutes, reasons }) => ({ task, minutes, reasons }))

  const state = current ? (current.kind === 'class' ? 'class' : 'busy') : 'open'
  const worked = fixed.filter((b) => b.kind === 'done')
  const breather = rested(worked, start, prefs).start - start
  return { state, current, start, window, nextFixed, picks, breather }
}
