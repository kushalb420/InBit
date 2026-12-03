import { expect, it } from 'vitest'
import { parseTimetable, type Word } from './timetable'

const word = (text: string, x: number, y: number): Word => ({ text, x0: x, x1: x + text.length * 9, y0: y - 8, y1: y + 8 })

it('repairs a roman numeral two read as Il', () => {
  const words = [word('10:00-11:00', 27, 100), word('Coding', 27, 128), word('Il', 90, 128)]
  expect(parseTimetable([words])[0].title).toBe('Coding II')
})
