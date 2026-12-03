import { dayFrame, livePins, subtract, type Interval } from './scheduler'
import { logicalNow } from './time'
import type { AppData, Block, Now, Pin } from './types'

export interface Target {
  /** The open stretch the session would land in. */
  from: number
  to: number
  /** Start times offered inside it. */
  starts: number[]
}

const up = (min: number, step: number) => Math.ceil(min / step) * step
const down = (min: number, step: number) => Math.floor(min / step) * step

/** Other sessions of the same task on that day, which stay where they are. */
const siblings = (dayBlocks: Block[], block: Block) =>
  dayBlocks.filter((b) => b.kind === 'task' && b.taskId === block.taskId && b.start !== block.start)

/** Every gap on the day that is long enough to take this session. */
export function moveTargets(data: AppData, dayBlocks: Block[], block: Block, date: string, now: Now): Target[] {
  if (date < now.date) return []
  const length = block.end - block.start
  const task = data.tasks.find((t) => t.id === block.taskId)
  if (!task) return []

  const taken: Interval[] = [
    ...livePins(data, date, now)
      .filter((p) => p.taskId !== block.taskId)
      .map((p) => ({ start: p.start, end: p.start + p.minutes })),
    ...siblings(dayBlocks, block),
  ]
  const earliest = date === now.date ? up(now.minute, 5) : 0
  // A deadline that day closes the later gaps, unless it has already passed.
  const deadline = task.deadline && logicalNow(task.deadline.date, task.deadline.minute, data.prefs.dayEnd)
  const due = deadline?.date === date ? deadline.minute : undefined
  const latest = due !== undefined && due > earliest ? due : 48 * 60

  return taken.reduce<Interval[]>(subtract, dayFrame(data, date).free).flatMap((gap) => {
    const from = Math.max(gap.start, earliest)
    const to = Math.min(gap.end, latest)
    if (to - from < length) return []
    const last = Math.max(from, down(to - length, 5))
    const starts = [from]
    if (last - from >= 30) starts.push(last)
    if (last - from >= 120) starts.push(down((from + last) / 2, 15))
    const offered = starts.sort((a, b) => a - b).filter((s) => s !== block.start)
    return offered.length ? [{ from, to, starts: offered }] : []
  })
}

/**
 * Put a session at a new time. Its sibling sessions that day are pinned where
 * they are, so moving one never reshuffles or duplicates the others.
 */
export function moveBlock(data: AppData, dayBlocks: Block[], block: Block, date: string, start: number): AppData {
  const taskId = block.taskId!
  const pin = (at: number, minutes: number): Pin => ({ taskId, date, start: at, minutes })
  return {
    ...data,
    pins: [
      ...unpin(data.pins, taskId, date).filter((p) => p.date >= addPast(date)),
      pin(start, block.end - block.start),
      ...siblings(dayBlocks, block).map((b) => pin(b.start, b.end - b.start)),
    ],
    // Choosing a time overrides an earlier "later" or "not today".
    snoozes: data.snoozes.filter((s) => !(s.taskId === taskId && s.date === date)),
  }
}

/** Pins older than the day being arranged by more than a week are dropped. */
function addPast(date: string) {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 7)
  return d.toISOString().slice(0, 10)
}

/** Hand a task's day back to the planner. */
export const unpin = (pins: Pin[] | undefined, taskId: string, date: string) =>
  (pins ?? []).filter((p) => !(p.taskId === taskId && p.date === date))

/** Remove the pin a logged session fulfilled, leaving any later ones. */
export function consumePin(pins: Pin[] | undefined, taskId: string, date: string, start: number, end: number): Pin[] {
  const mine = (pins ?? []).filter((p) => p.taskId === taskId && p.date === date).sort((a, b) => a.start - b.start)
  const used = mine.find((p) => p.start < end && start < p.start + p.minutes) ?? mine[0]
  return (pins ?? []).filter((p) => p !== used)
}
