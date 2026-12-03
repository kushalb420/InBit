import { describe, expect, it } from 'vitest'
import { emptyData } from '../data/sample'
import { POINTS, rewards } from './rewards'
import { addDays } from './time'
import type { AppData, Log } from './types'

const TODAY = '2026-12-02'

const log = (daysAgo: number, minutes: number, over: Partial<Log> = {}): Log => ({
  id: `${daysAgo}-${minutes}`,
  taskId: 'x',
  title: 'x',
  category: 'study',
  date: addDays(TODAY, -daysAgo),
  start: 700,
  minutes,
  ...over,
})

const data = (over: Partial<AppData>): AppData => ({ ...emptyData(), ...over })

describe('rewards', () => {
  it('starts at nothing', () => {
    const r = rewards(emptyData(), TODAY)
    expect([r.earned, r.level, r.streak]).toEqual([0, 1, 0])
    expect(r.stickers.some((s) => s.earned)).toBe(false)
  })

  it('pays for minutes and adds the daily goal bonus once per day', () => {
    const r = rewards(data({ logs: [log(0, 60), log(0, 45)] }), TODAY)
    expect(r.earned).toBe(105 + POINTS.dailyGoal)
    expect(r.goalMet).toBe(true)
  })

  it('pays extra for finishing before the deadline', () => {
    const task = { id: 't', title: 't', category: 'study' as const, duration: 30, priority: 2 as const, preferred: 'any' as const, splittable: true, repeat: [], completedAt: TODAY }
    const early = rewards(data({ tasks: [{ ...task, deadline: { date: TODAY, minute: 1439 } }] }), TODAY)
    const late = rewards(data({ tasks: [{ ...task, deadline: { date: addDays(TODAY, -1), minute: 1439 } }] }), TODAY)
    expect(early.earned - late.earned).toBe(POINTS.beatDeadline)
  })

  it('keeps a streak alive until today is over, and remembers the best run', () => {
    expect(rewards(data({ logs: [log(1, 10), log(2, 10)] }), TODAY).streak).toBe(2)
    const old = rewards(data({ logs: [log(9, 10), log(10, 10), log(11, 10)] }), TODAY)
    expect(old.streak).toBe(0)
    expect(old.stickers.find((s) => s.id === 'streak3')!.earned).toBe(true)
  })

  it('takes treats out of the balance without lowering the level', () => {
    const r = rewards(data({ logs: [log(0, 400)], redeemed: [{ id: 'r', title: 'Coffee', cost: 200, date: TODAY }] }), TODAY)
    expect(r.balance).toBe(r.earned - 200)
    expect(r.level).toBe(2)
  })
})
