import { describe, expect, it } from 'vitest'
import { emptyData } from '../data/sample'
import { classBuffers, learnedSettle, settleSample } from './buffers'
import { buildPlan, dayFrame, recommend, sessionLeft } from './scheduler'
import { addDays, endAfter, intoDay, logicalNow } from './time'
import type { AppData, Block, ClassSlot, Task } from './types'

const MONDAY = '2026-11-30'
const at = (h: number, m = 0) => h * 60 + m

const lesson = (id: string, from: number, to: number): ClassSlot => ({ id, title: id, room: '', weekday: 0, start: from, end: to })
const task = (over: Partial<Task> = {}): Task => ({
  id: 't',
  title: 'Practice',
  category: 'study',
  duration: 120,
  priority: 2,
  preferred: 'any',
  splittable: true,
  repeat: [0],
  ...over,
})
const data = (over: Partial<AppData> = {}, prefs: Partial<AppData['prefs']> = {}): AppData => {
  const base = emptyData()
  return { ...base, ...over, prefs: { ...base.prefs, ...prefs } }
}
const tasksIn = (blocks: Block[]) => blocks.filter((b) => b.kind === 'task')
const total = (blocks: Block[]) => blocks.reduce((s, b) => s + b.end - b.start, 0)
const log = (start: number, minutes: number) => ({ id: `l${start}`, taskId: 't', title: 'Practice', category: 'study' as const, date: MONDAY, start, minutes })

describe('splitting a repeating task', () => {
  const busy = { classes: [lesson('a', at(9), at(10)), lesson('b', at(11), at(12))], tasks: [task()] }

  it('spreads one day’s session over several gaps, on every repeat day', () => {
    const plan = buildPlan(data(busy), { date: MONDAY, minute: 0 }, 8)
    for (const date of [MONDAY, addDays(MONDAY, 7)]) {
      const blocks = tasksIn(plan.days[date])
      expect(blocks.length).toBeGreaterThan(1)
      expect(total(blocks)).toBe(120)
    }
  })

  it('stays in one piece when splitting is off', () => {
    const blocks = tasksIn(buildPlan(data({ ...busy, tasks: [task({ splittable: false })] }), { date: MONDAY, minute: 0 }, 1).days[MONDAY])
    expect(blocks).toHaveLength(1)
    expect(total(blocks)).toBe(120)
  })

  it('plans and suggests only what is left after part of it is done', () => {
    const done = data({ ...busy, logs: [log(at(10, 15), 40)] })
    expect(sessionLeft(done, done.tasks[0], MONDAY)).toBe(80)
    expect(total(tasksIn(buildPlan(done, { date: MONDAY, minute: at(12) }, 1).days[MONDAY]))).toBe(80)
    expect(recommend(done, { date: MONDAY, minute: at(14) }).picks[0].minutes).toBeLessThanOrEqual(80)
  })

  it('counts a day as done once the time is logged, or after any log when unsplit', () => {
    expect(sessionLeft(data({ logs: [log(at(9), 115)] }), task(), MONDAY)).toBe(0)
    expect(sessionLeft(data({ logs: [log(at(9), 40)] }), task({ splittable: false }), MONDAY)).toBe(0)
  })
})

describe('a day that runs past midnight', () => {
  const late = { dayStart: at(10), dayEnd: at(26), breakfastStart: at(10) }

  it('reads clock times as part of the right day', () => {
    expect(endAfter(at(8), at(2))).toBe(at(26))
    expect(endAfter(at(8), at(22))).toBe(at(22))
    expect(endAfter(at(8), 0)).toBe(at(24))
    expect(endAfter(at(8), at(7, 55))).toBe(at(31, 55))
    expect(intoDay(at(1), at(26))).toBe(at(25))
    expect(intoDay(at(1), at(22))).toBe(at(1))
    expect(logicalNow(MONDAY, at(1), at(26))).toEqual({ date: addDays(MONDAY, -1), minute: at(25) })
    expect(logicalNow(MONDAY, at(2), at(26))).toEqual({ date: MONDAY, minute: at(2) })
  })

  it('plans work after midnight on the same day', () => {
    const night = data({ tasks: [task({ repeat: [], duration: 60 })] }, late)
    const [first] = tasksIn(buildPlan(night, { date: MONDAY, minute: at(24, 30) }, 1).days[MONDAY])
    expect(first.start).toBe(at(24, 30))
    expect(recommend(night, { date: MONDAY, minute: at(24, 30) }).state).toBe('open')
  })

  it('keeps a task off the whole night when it is not wanted today', () => {
    const night = data({ tasks: [task()], snoozes: [{ taskId: 't', date: MONDAY, until: 2880 }] }, late)
    expect(tasksIn(buildPlan(night, { date: MONDAY, minute: 0 }, 1).days[MONDAY])).toEqual([])
  })

  it('respects a deadline in the small hours', () => {
    const due = task({ repeat: [], duration: 600, deadline: { date: addDays(MONDAY, 1), minute: at(1) } })
    const plan = buildPlan(data({ tasks: [due] }, late), { date: MONDAY, minute: at(20) })
    const blocks = Object.values(plan.days).flatMap(tasksIn)
    expect(blocks.length).toBeGreaterThan(0)
    expect(blocks.every((b) => b.end <= at(25))).toBe(true)
    expect(tasksIn(plan.days[addDays(MONDAY, 1)])).toEqual([])
  })

  it('places a dinner set after midnight', () => {
    const meals = dayFrame(data({}, { ...late, dinnerStart: at(0, 30) }), MONDAY).fixed
    expect(meals.find((b) => b.title === 'Dinner')!.start).toBe(at(24, 30))
  })
})

describe('breakfast', () => {
  it('is set aside like the other meals, and can be skipped', () => {
    const titles = (d: AppData) => dayFrame(d, MONDAY).fixed.map((b) => b.title)
    expect(titles(data())).toEqual(['Breakfast', 'Lunch', 'Dinner'])
    expect(titles(data({}, { breakfastLength: 0 }))).toEqual(['Lunch', 'Dinner'])
  })
})

describe('buffers', () => {
  const buffers = (classes: ClassSlot[], settle?: number[], prefs = {}) =>
    classBuffers(data({ classes, settle }, prefs), MONDAY).map(({ before, after }) => [before, after])

  it('rests longer after a long stretch of classes', () => {
    expect(buffers([lesson('a', at(9), at(10))])).toEqual([[10, 10]])
    expect(buffers([lesson('a', at(9), at(11))])).toEqual([[10, 15]])
    expect(buffers([lesson('a', at(9), at(10)), lesson('b', at(10, 10), at(11, 40))])[1]).toEqual([10, 20])
  })

  it('shrinks rather than lose a gap that still holds a session', () => {
    const [a, b] = buffers([lesson('a', at(9), at(10)), lesson('b', at(10, 40), at(11, 30))])
    expect(40 - a[1] - b[0]).toBeGreaterThanOrEqual(25)
    expect(a[1]).toBeGreaterThanOrEqual(5)
    expect(b[0]).toBeGreaterThanOrEqual(5)
  })

  it('leaves them alone when adjusting is off, or none are wanted', () => {
    expect(buffers([lesson('a', at(9), at(12))], [30, 30, 30, 30, 30], { autoBuffer: false })).toEqual([[10, 10]])
    expect(buffers([lesson('a', at(9), at(12))], [], { buffer: 0 })).toEqual([[0, 0]])
  })

  it('learns the usual time to get going, once it has seen enough', () => {
    expect(learnedSettle(data({ settle: [20, 20, 20, 20] }))).toBeNull()
    expect(learnedSettle(data({ settle: [18, 22, 19, 45, 3] }))).toBe(20)
    expect(learnedSettle(data({ settle: [0, 0, 1, 0, 2] }))).toBe(5)
    expect(buffers([lesson('a', at(9), at(10))], [20, 20, 20, 20, 20])).toEqual([[10, 20]])
  })

  it('learns only from the first start soon after a class', () => {
    const day = data({ classes: [lesson('a', at(9), at(10))] })
    const focus = (start: number) => ({ taskId: 't', date: MONDAY, start, startedAt: 0, planned: 25 })
    expect(settleSample(day, focus(at(10, 18)))).toBe(18)
    expect(settleSample(day, focus(at(11, 30)))).toBeNull()
    expect(settleSample(day, focus(at(8)))).toBeNull()
    expect(settleSample({ ...day, logs: [log(at(10, 5), 10)] }, focus(at(10, 30)))).toBeNull()
  })
})
