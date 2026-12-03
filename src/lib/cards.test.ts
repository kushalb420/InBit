import { describe, expect, it } from 'vitest'
import { combine, parseTimetable, type Draft, type Word } from './timetable'

const at = (h: number, m = 0) => h * 60 + m

/** Left-aligned text, as phone apps set it. */
function left(text: string, x: number, y: number, extra: Partial<Word> = {}): Word[] {
  let from = x
  return text.split(' ').map((part) => {
    const word = { text: part, x0: from, x1: from + part.length * 9, y0: y - 8, y1: y + 8, ...extra }
    from = word.x1 + 6
    return word
  })
}

const tabs = (selected: string) =>
  ['MON', 'TUE', 'WED', 'THU', 'FRI'].flatMap((d, i) => left(d, 100 + i * 90, 190, { emphasis: d === selected ? 1255 : 100 }))

const card = (y: number, time: string, name: string, detail: string, chip: string) => [
  ...left(time, 27, y),
  ...(name ? left(name, 27, y + 28) : []),
  ...(detail ? left(detail, 27, y + 62) : []),
  ...(chip ? left(chip, 46, y + 102) : []),
]

describe('one-day card screens', () => {
  it('reads the times, names and rooms under the highlighted day', () => {
    const words = [
      ...left('1:19', 90, 40),
      ...left('Time Table', 100, 120),
      ...tabs('TUE'),
      ...card(263, '09:51 AM - 11:30 AM', 'Data Lab - LO', 'L9+L10 - ABC418', '9 ABC418'),
      ...card(436, '02:00 PM - 02:50 PM', 'Compiler Design - TH', 'B2+TB2 - ABC423', 'ABC423'),
      ...left('Last Sync on 04-12-2026 01:19 AM', 90, 700),
    ]
    expect(parseTimetable([words])).toEqual([
      { title: 'Data Lab', room: 'ABC418', weekday: 1, start: at(9, 51), end: at(11, 30) },
      { title: 'Compiler Design', room: 'ABC423', weekday: 1, start: at(14), end: at(14, 50) },
    ])
  })

  it('does not insist on details that are not there', () => {
    const words = [...card(100, '10:00 - 11:00', 'Yoga', '', ''), ...card(250, '2:00 PM', 'Seminar', '', ''), ...card(400, '4:00 PM - 5:00 PM', '', '', '')]
    expect(parseTimetable([words])).toEqual([
      { title: 'Yoga', room: '', weekday: -1, start: at(10), end: at(11) },
      { title: 'Seminar', room: '', weekday: -1, start: at(14), end: at(15) },
      { title: '', room: '', weekday: -1, start: at(16), end: at(17) },
    ])
  })

  it('leaves the day open when no tab stands out', () => {
    const words = [...tabs('none'), ...card(263, '02:00 PM - 02:50 PM', 'Maths', '', '')]
    expect(parseTimetable([words])[0].weekday).toBe(-1)
  })

  it('takes the day from a single heading', () => {
    const words = [...left('Thursday', 27, 40), ...card(100, '9:00 - 10:00', 'Maths', 'Room 12', '')]
    expect(parseTimetable([words])).toEqual([{ title: 'Maths', room: 'Room 12', weekday: 3, start: at(9), end: at(10) }])
  })
})

describe('combine', () => {
  const draft = (patch: Partial<Draft>): Draft => ({ title: 'Maths', room: '', weekday: 0, start: at(9), end: at(10), ...patch })

  it('counts a class seen twice once, keeping every detail', () => {
    expect(combine([draft({ title: '' }), draft({ room: 'A1' })])).toEqual([draft({ room: 'A1' })])
  })

  it('keeps different classes, days and unknown days apart', () => {
    expect(combine([draft({}), draft({ title: 'Physics' }), draft({ weekday: 1 }), draft({ weekday: -1 }), draft({ weekday: -1 })])).toHaveLength(5)
  })
})
