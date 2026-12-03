import { describe, expect, it } from 'vitest'
import { parseRange, parseTimetable, type Word } from './timetable'

const at = (h: number, m = 0) => h * 60 + m

/** A phrase centred on (x, y), split into words the way OCR returns them. */
function put(text: string, x: number, y: number): Word[] {
  const parts = text.split(' ')
  const width = (s: string) => s.length * 8
  let left = x - (parts.reduce((n, p) => n + width(p) + 5, -5)) / 2
  return parts.map((part) => {
    const word = { text: part, x0: left, x1: left + width(part), y0: y - 7, y1: y + 7 }
    left = word.x1 + 5
    return word
  })
}

describe('parseRange', () => {
  it('reads the common ways of writing a class time', () => {
    const read = (s: string) => {
      const r = parseRange(s)
      return r && [r.start, r.end]
    }
    expect(read('9:00-10:00')).toEqual([at(9), at(10)])
    expect(read('09.00 – 10.30')).toEqual([at(9), at(10, 30)])
    expect(read('1:00 - 2:00')).toEqual([at(13), at(14)])
    expect(read('11-1 PM')).toEqual([at(11), at(13)])
    expect(read('2 to 4 pm')).toEqual([at(14), at(16)])
    expect(read('12:00 PM - 1:00 PM')).toEqual([at(12), at(13)])
  })

  it('ignores things that only look like times', () => {
    expect(parseRange('Unit 2-3', true)).toBeNull()
    expect(parseRange('Room 204')).toBeNull()
  })
})

describe('parseTimetable', () => {
  const days = ['Mon', 'Tue', 'Wed']

  it('reads a grid with days across the top', () => {
    const words = [
      ...put('Time', 60, 20),
      ...days.flatMap((d, i) => put(d, 200 + i * 140, 20)),
      ...put('9:00 - 10:00', 60, 80),
      ...put('10:00 - 11:00', 60, 150),
      ...put('11:00 - 12:00', 60, 220),
      ...put('Data Structures', 200, 72),
      ...put('LH 204', 200, 90),
      ...put('Physics', 340, 150),
      ...put('DS Lab', 480, 150),
      ...put('DS Lab', 480, 220),
      ...put('Lunch', 200, 220),
    ]
    expect(parseTimetable([words])).toEqual([
      { title: 'Data Structures', room: 'LH 204', weekday: 0, start: at(9), end: at(10) },
      { title: 'Physics', room: '', weekday: 1, start: at(10), end: at(11) },
      // Two back-to-back cells become one class, and lunch is skipped.
      { title: 'DS Lab', room: '', weekday: 2, start: at(10), end: at(12) },
    ])
  })

  it('reads a grid with days down the side', () => {
    const words = [
      ...put('9:00-10:00', 200, 20),
      ...put('10:00-11:00', 340, 20),
      ...days.flatMap((d, i) => put(d, 50, 80 + i * 70)),
      ...put('Maths', 200, 80),
      ...put('Biology', 340, 220),
    ]
    expect(parseTimetable([words])).toEqual([
      { title: 'Maths', room: '', weekday: 0, start: at(9), end: at(10) },
      { title: 'Biology', room: '', weekday: 2, start: at(10), end: at(11) },
    ])
  })

  it('reads a plain list under day headings', () => {
    const words = [
      ...put('Monday', 100, 20),
      ...put('9:00-10:00 Linear Algebra Room 112', 150, 50),
      ...put('Friday', 100, 90),
      ...put('2:00 PM - 4:00 PM', 150, 120),
      ...put('DBMS Lab', 150, 145),
    ]
    expect(parseTimetable([words])).toEqual([
      { title: 'Linear Algebra', room: 'Room 112', weekday: 0, start: at(9), end: at(10) },
      { title: 'DBMS Lab', room: '', weekday: 4, start: at(14), end: at(16) },
    ])
  })

  it('returns nothing for text that is not a timetable', () => {
    expect(parseTimetable([put('Welcome to the library', 100, 20)])).toEqual([])
  })
})
