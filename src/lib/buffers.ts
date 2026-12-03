import { weekdayOf } from './time'
import type { AppData, ClassSlot, Focus } from './types'

/** How many timed starts are remembered, and how many are needed before they count. */
export const SETTLE_KEPT = 10
export const SETTLE_NEEDED = 5
/** A session begun later than this after class says nothing about settling in. */
const SETTLE_WINDOW = 45

const classesOn = (data: AppData, date: string) =>
  data.classes
    .filter((c) => c.weekday === weekdayOf(date) && !data.cancelled.some((x) => x.classId === c.id && x.date === date))
    .sort((a, b) => a.start - b.start)

/** Minutes this student usually takes to get going after a class, or null while still unknown. */
export function learnedSettle(data: AppData) {
  const samples = [...(data.settle ?? [])].sort((a, b) => a - b)
  if (samples.length < SETTLE_NEEDED) return null
  const middle = samples.length / 2
  const median = (samples[Math.floor(middle)] + samples[Math.ceil(middle) - 1]) / 2
  return Math.min(30, Math.max(5, Math.round(median / 5) * 5))
}

/** What a timed session teaches: only the first one started soon after a class counts. */
export function settleSample(data: AppData, focus: Focus) {
  const ended = classesOn(data, focus.date)
    .map((c) => c.end)
    .filter((end) => end <= focus.start)
  if (!ended.length) return null
  const end = Math.max(...ended)
  const delay = focus.start - end
  if (delay > SETTLE_WINDOW) return null
  if (data.logs.some((l) => l.date === focus.date && l.start >= end && l.start < focus.start)) return null
  return delay
}

export interface ClassBuffer {
  slot: ClassSlot
  before: number
  after: number
}

/** The time to keep clear around each class on a date. */
export function classBuffers(data: AppData, date: string): ClassBuffer[] {
  const { buffer, autoBuffer, minBlock } = data.prefs
  const classes = classesOn(data, date)
  const out = classes.map((slot) => ({ slot, before: buffer, after: buffer }))
  if (!autoBuffer) return out

  const usual = learnedSettle(data) ?? buffer
  let runStart = 0
  out.forEach((item, i) => {
    const { slot } = item
    if (!i || slot.start - classes[i - 1].end > 20) runStart = slot.start
    // A long stretch in class earns more time to recover.
    const run = slot.end - runStart
    item.after = usual && usual + (run >= 150 ? 10 : run >= 100 ? 5 : 0)
  })

  // Do not let the buffers swallow a gap that could still hold a short session.
  out.forEach((item, i) => {
    const next = out[i + 1]
    if (!next) return
    const gap = next.slot.start - item.slot.end
    const spare = gap - minBlock
    if (spare >= 10 && gap - item.after - next.before < minBlock) {
      item.after = Math.min(item.after, spare - 5)
      next.before = Math.min(next.before, spare - item.after)
    }
  })
  return out
}
