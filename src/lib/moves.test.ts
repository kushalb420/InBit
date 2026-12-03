import { describe, expect, it } from 'vitest'
import { emptyData } from '../data/sample'
import { consumePin, moveBlock, moveTargets } from './moves'
import { buildPlan, recommend } from './scheduler'
import { addDays } from './time'
import type { AppData, Task } from './types'

const MONDAY = '2026-11-30'
const at = (h: number, m = 0) => h * 60 + m
const morning = { date: MONDAY, minute: at(7) }

const gym: Task = {
  id: 'gym',
  title: 'Gym',
  category: 'gym',
  duration: 60,
  priority: 2,
  preferred: 'any',
  splittable: false,
  repeat: [0, 1, 2, 3, 4, 5, 6],
}

const base = (over: Partial<AppData> = {}): AppData => ({
  ...emptyData(),
  classes: [
    { id: 'a', title: 'Maths', room: '1', weekday: 0, start: at(10), end: at(11) },
    { id: 'b', title: 'Physics', room: '2', weekday: 0, start: at(15), end: at(16) },
  ],
  tasks: [gym],
  ...over,
})

const sessions = (data: AppData, date = MONDAY, id = 'gym') =>
  buildPlan(data, morning).days[date].filter((b) => b.taskId === id && b.kind === 'task')

const move = (data: AppData, to: number, date = MONDAY) => {
  const day = buildPlan(data, morning).days[date]
  return moveBlock(data, day, day.find((b) => b.taskId === 'gym')!, date, to)
}

describe('moving a session', () => {
  it('offers only gaps that can hold it, never on top of classes', () => {
    const data = base()
    const day = buildPlan(data, morning).days[MONDAY]
    const block = day.find((b) => b.taskId === 'gym')!
    const targets = moveTargets(data, day, block, MONDAY, morning)
    expect(targets.length).toBeGreaterThan(1)
    for (const target of targets) {
      for (const start of target.starts) {
        expect(start).not.toBe(block.start)
        for (const c of data.classes) expect(start + 60 <= c.start || start >= c.end).toBe(true)
      }
    }
  })

  it('stays where it was put, once, and other days are untouched', () => {
    const data = move(base(), at(17))
    expect(sessions(data).map((b) => [b.start, b.pinned])).toEqual([[at(17), true]])
    expect(sessions(data, addDays(MONDAY, 1))[0].pinned).toBeUndefined()
  })

  it('makes other work flow around it', () => {
    const study: Task = { ...gym, id: 'study', title: 'Study', category: 'study', duration: 600, repeat: [], splittable: true }
    const data = move(base({ tasks: [gym, study] }), at(17))
    const blocks = buildPlan(data, morning).days[MONDAY]
    blocks.forEach((b, i) => i && expect(b.start).toBeGreaterThanOrEqual(blocks[i - 1].end))
  })

  it('keeps the total of a one-off task and does not refill the old slot', () => {
    const essay: Task = { ...gym, id: 'gym', repeat: [], duration: 90 }
    const data = move(base({ tasks: [essay] }), at(17))
    const all = Object.values(buildPlan(data, morning).days).flat().filter((b) => b.taskId === 'gym')
    expect(all.map((b) => [b.start, b.end - b.start])).toEqual([[at(17), 90]])
  })

  it('moves one part of a split task and leaves its sibling in place', () => {
    const long: Task = { ...gym, repeat: [], splittable: true, duration: 600, deadline: { date: MONDAY, minute: at(23) } }
    const data = base({ tasks: [long] })
    const before = sessions(data)
    const target = moveTargets(data, buildPlan(data, morning).days[MONDAY], before[0], MONDAY, morning).at(-1)!
    const to = target.starts.at(-1)!
    const moved = moveBlock(data, buildPlan(data, morning).days[MONDAY], before[0], MONDAY, to)
    const expected = [to, ...before.slice(1).map((b) => b.start)].sort((a, b) => a - b)
    expect(sessions(moved).map((b) => b.start)).toEqual(expected)
  })

  it('answers "what now" with the placed session, and not before its time', () => {
    const data = move(base(), at(17))
    expect(recommend(data, { date: MONDAY, minute: at(12) }).picks).toEqual([])
    expect(recommend(data, { date: MONDAY, minute: at(17, 15) }).picks[0].reasons).toEqual(['You put it here'])
  })

  it('lets go when a class lands on it or it is pushed off the day', () => {
    const data = move(base(), at(17))
    const clash = { ...data, classes: [...data.classes, { id: 'c', title: 'Lab', room: '', weekday: 0, start: at(17), end: at(19) }] }
    expect(sessions(clash)[0].pinned).toBeUndefined()
    expect(sessions({ ...data, snoozes: [{ taskId: 'gym', date: MONDAY, until: 1440 }] })).toEqual([])
  })

  it('removes only the pin that was just completed', () => {
    const pins = [
      { taskId: 'gym', date: MONDAY, start: at(8), minutes: 60 },
      { taskId: 'gym', date: MONDAY, start: at(17), minutes: 60 },
    ]
    expect(consumePin(pins, 'gym', MONDAY, at(17), at(18))).toEqual([pins[0]])
  })
})
