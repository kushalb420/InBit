import { describe, expect, it } from 'vitest'
import { emptyData, sampleData } from '../data/sample'
import { buildPlan, recommend, rested } from './scheduler'
import { addDays } from './time'
import type { AppData, Block, Task } from './types'

const MONDAY = '2026-11-30'
const at = (h: number, m = 0) => h * 60 + m

const task = (over: Partial<Task> = {}): Task => ({
  id: 't',
  title: 'Task',
  category: 'study',
  duration: 60,
  priority: 2,
  preferred: 'any',
  splittable: true,
  repeat: [],
  ...over,
})

const base = (over: Partial<AppData> = {}): AppData => ({
  ...emptyData(),
  classes: [
    { id: 'a', title: 'Maths', room: '1', weekday: 0, start: at(9), end: at(10) },
    { id: 'b', title: 'Physics', room: '2', weekday: 0, start: at(11), end: at(12) },
  ],
  ...over,
})

const tasksIn = (blocks: Block[]) => blocks.filter((b) => b.kind === 'task')
const minutes = (blocks: Block[]) => blocks.reduce((s, b) => s + b.end - b.start, 0)
const start = { date: MONDAY, minute: 0 }

describe('buildPlan', () => {
  it('never overlaps blocks across the sample fortnight, at several times of day', () => {
    for (const minute of [0, at(9, 33), at(13, 7), at(21, 50)]) {
      const plan = buildPlan(sampleData(MONDAY), { date: MONDAY, minute })
      for (const [date, blocks] of Object.entries(plan.days)) {
        // Logged history can sit anywhere; planned blocks must not collide.
        if (date < MONDAY) continue
        blocks.forEach((b, i) => i && expect(b.start).toBeGreaterThanOrEqual(blocks[i - 1].end))
      }
    }
  })

  it('keeps tasks out of classes and their buffers', () => {
    const data = base({ tasks: [task({ duration: 600 })] })
    for (const b of tasksIn(buildPlan(data, start).days[MONDAY])) {
      for (const c of data.classes) {
        expect(b.end <= c.start - data.prefs.buffer || b.start >= c.end + data.prefs.buffer).toBe(true)
      }
    }
  })

  it('puts the more urgent task first', () => {
    const data = base({
      tasks: [
        task({ id: 'later', deadline: { date: addDays(MONDAY, 9), minute: at(23) } }),
        task({ id: 'soon', deadline: { date: MONDAY, minute: at(23) } }),
      ],
    })
    expect(tasksIn(buildPlan(data, start).days[MONDAY])[0].taskId).toBe('soon')
  })

  it('does not split a task marked as one sitting', () => {
    const data = base({ tasks: [task({ duration: 120, splittable: false })] })
    const blocks = tasksIn(buildPlan(data, start).days[MONDAY])
    expect(blocks).toHaveLength(1)
    expect(minutes(blocks)).toBe(120)
  })

  it('never schedules past a deadline and reports what will not fit', () => {
    const data = base({ tasks: [task({ duration: 600, deadline: { date: MONDAY, minute: at(11) } })] })
    const plan = buildPlan(data, start)
    const all = Object.values(plan.days).flatMap(tasksIn)
    expect(all.every((b) => b.end <= at(11))).toBe(true)
    expect(plan.shortfalls[0].minutes).toBe(600 - minutes(all))
  })

  it('waits for the preferred time of day', () => {
    const data = base({ tasks: [task({ category: 'gym', preferred: 'evening', splittable: false })] })
    expect(tasksIn(buildPlan(data, start).days[MONDAY])[0].start).toBeGreaterThanOrEqual(at(17))
  })

  it('schedules a repeating activity once on each chosen day only', () => {
    const data = base({ tasks: [task({ repeat: [0, 2], splittable: false })] })
    const perDay = Object.values(buildPlan(data, start, 7).days).map((d) => tasksIn(d).length)
    expect(perDay).toEqual([1, 0, 1, 0, 0, 0, 0])
  })

  it('plans only from the current time and respects snoozes', () => {
    const data = base({ tasks: [task()], snoozes: [{ taskId: 't', date: MONDAY, until: at(16) }] })
    const [first] = tasksIn(buildPlan(data, { date: MONDAY, minute: at(14) }).days[MONDAY])
    expect(first.start).toBe(at(16))
  })

  it('counts logged time against the remaining effort', () => {
    const data = base({
      tasks: [task({ duration: 90 })],
      logs: [{ id: 'l', taskId: 't', title: 'Task', category: 'study', date: MONDAY, start: at(7), minutes: 60 }],
    })
    const planned = Object.values(buildPlan(data, { date: MONDAY, minute: at(12) }).days).flatMap(tasksIn)
    expect(minutes(planned)).toBe(30)
  })

  it('frees the time when a class is cancelled', () => {
    const data = base({ cancelled: [{ classId: 'a', date: MONDAY }] })
    expect(buildPlan(data, start).days[MONDAY].some((b) => b.title === 'Maths')).toBe(false)
  })
})

describe('recommend', () => {
  it('sizes the pick to the gap before the next class', () => {
    const rec = recommend(base({ tasks: [task({ duration: 200 })] }), { date: MONDAY, minute: at(10, 10) })
    expect(rec.window).toBe(40)
    expect(rec.picks[0].minutes).toBeLessThanOrEqual(40)
  })

  it('looks past the class you are sitting in', () => {
    const rec = recommend(base({ tasks: [task()] }), { date: MONDAY, minute: at(9, 30) })
    expect(rec.state).toBe('class')
    expect(rec.start).toBe(at(10, 10))
  })

  it('says the day is closed late at night', () => {
    expect(recommend(base(), { date: MONDAY, minute: at(23, 55) }).state).toBe('closed')
  })
})

describe('breaks', () => {
  const prefs = emptyData().prefs
  const study = base({ classes: [], tasks: [task({ duration: 600, deadline: { date: MONDAY, minute: at(23) } })] })

  it('rests after every session, longer after a long run', () => {
    const blocks = buildPlan(study, { date: MONDAY, minute: at(8) }).days[MONDAY]
    const sessions = tasksIn(blocks)
    expect(sessions.length).toBeGreaterThan(3)
    sessions.slice(1).forEach((s, i) => expect(s.start - sessions[i].end).toBeGreaterThanOrEqual(prefs.breakLength))
    expect(sessions[2].start - sessions[1].end).toBeGreaterThanOrEqual(prefs.longBreak)
  })

  it('keeps a breather on both sides of a pinned session', () => {
    const data = { ...study, pins: [{ taskId: 't', date: MONDAY, start: at(15), minutes: 60 }] }
    const other = task({ id: 'o', duration: 900, deadline: { date: MONDAY, minute: at(23) } })
    const blocks = tasksIn(buildPlan({ ...data, tasks: [...data.tasks, other] }, { date: MONDAY, minute: at(8) }).days[MONDAY])
    for (const b of blocks.filter((b) => !b.pinned)) {
      expect(b.end + prefs.breakLength <= at(15) || b.start >= at(16) + prefs.breakLength).toBe(true)
    }
  })

  it('counts a long pause as a fresh start', () => {
    const run = [
      { start: at(9), end: at(10) },
      { start: at(10, 15), end: at(11, 15) },
    ]
    expect(rested(run, at(11, 15), prefs)).toEqual({ start: at(11, 45), long: true })
    expect(rested(run, at(13), prefs).start).toBe(at(13))
    expect(rested([...run.slice(0, 1), { start: at(11), end: at(12) }], at(12), prefs).long).toBe(false)
  })
})
