import { describe, expect, it } from 'vitest'
import { sampleData } from '../data/sample'
import { buildSnapshot, type Friend } from './api'
import { buildPlan } from './scheduler'

const TODAY = '2026-11-30'
const data = sampleData(TODAY)
const plan = buildPlan(data, { date: TODAY, minute: 0 })

const friend = (timetable: boolean, gaps: boolean): Friend => ({
  id: 1,
  username: 'a',
  name: 'A',
  updated: null,
  iShare: { timetable, gaps },
  theyShare: { timetable: true, gaps: true },
})

describe('buildSnapshot', () => {
  it('uploads nothing when no friend may see anything', () => {
    expect(buildSnapshot(data, plan, TODAY, [])).toEqual({ timetable: [], gaps: [] })
    expect(buildSnapshot(data, plan, TODAY, [friend(false, false)])).toEqual({ timetable: [], gaps: [] })
  })

  it('keeps gap plans on the device until some friend is allowed them', () => {
    const only = buildSnapshot(data, plan, TODAY, [friend(true, false)])
    expect(only.timetable.length).toBe(data.classes.length)
    expect(only.gaps).toEqual([])
    expect(buildSnapshot(data, plan, TODAY, [friend(true, false), friend(false, true)]).gaps.length).toBeGreaterThan(0)
  })
})
