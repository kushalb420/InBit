import { describe, expect, it } from 'vitest'
import { coursesFromText, coursesFromWords, isSlotGrid, toDrafts, toSlots, SLOTS } from './ffcs'

const at = (h: number, m = 0) => h * 60 + m

const COURSES: [string, string, string, string, string][] = [
  ['BXYZ101L', 'Foundations of Marine Biology', 'Theory Only', 'C2+TC2', 'SJT101'],
  ['BXYZ102L', 'Methods in Marine Biology', 'Theory Only', 'D2', 'SJT102'],
  ['BXYZ102P', 'Methods in Marine Biology Lab', 'Lab Only', 'L9+L10', 'SJT103'],
  ['BXYZ103L', 'Handmade Bookbinding', 'Theory Only', 'F2+TF2', 'SJT104'],
  ['BXYZ103P', 'Handmade Bookbinding Lab', 'Lab Only', 'L15+L16', 'SJT105'],
  ['BXYZ104L', 'Ceramic Glazing', 'Theory Only', 'A2+TA2', 'SJT106'],
  ['BXYZ105L', 'Astronomy and Planetary Science', 'Theory Only', 'G2+TG2', 'SJT104'],
  ['BXYZ105P', 'Astronomy and Planetary\nScience Lab', 'Lab Only', 'L21+L22', 'SJT107'],
  ['BXYZ106E', 'Architectural Drawings', 'Embedded Theory', 'B2+TB2', 'SJT108'],
  ['BXYZ106E', 'Architectural Drawings', 'Embedded Lab', 'L29+L30', 'SJT109'],
]

/** Shaped like a copy of the registration table. Faculty names are made up. */
const page = COURSES.map(
  ([code, title, kind, slot, venue], i) =>
    `${i + 1}\tGeneral\n(Semester)\t${code} - ${title}\n( ${kind} )\n3 0\n0 0\n3.0\tDiscipline\nCore\tRegular\tVL00000000000${i}9\t${slot} -\n\n${venue}\tSOME FACULTY -\n\nSCOPE\t01-Nov-2026 12:00\t02-Nov-2026\n- Biometric\tRegistered and\nApproved`,
).join('\n')

describe('slot grid', () => {
  it('knows when slots meet', () => {
    expect(SLOTS.get('C2')).toEqual([
      { weekday: 2, start: at(14), end: at(14, 50) },
      { weekday: 4, start: at(15), end: at(15, 50) },
    ])
    expect(SLOTS.get('TC2')).toEqual([{ weekday: 1, start: at(17), end: at(17, 50) }])
    expect(SLOTS.get('L30')).toEqual([{ weekday: 4, start: at(12, 31), end: at(13, 20) }])
    expect(SLOTS.get('L60')).toEqual([{ weekday: 4, start: at(18, 31), end: at(19, 20) }])
  })
})

describe('reading slips', () => {
  it('repairs a lost letter but rejects nonsense', () => {
    expect(toSlots('L29+130')).toEqual(['L29', 'L30'])
    expect(toSlots('2+TF2')).toEqual(['F2', 'TF2'])
    expect(toSlots('Z9+Q4')).toBeNull()
    expect(toSlots('12')).toBeNull()
  })

  it('recognises the blank slot grid from its headings', () => {
    const words = 'THEORY HOURS LAB HOURS MON TUE'.split(' ').map((text) => ({ text, x0: 0, y0: 0, x1: 1, y1: 1 }))
    expect(isSlotGrid([words])).toBe(true)
  })
})

describe('coursesFromWords', () => {
  const word = (text: string, x0: number, y: number) => ({ text, x0, x1: x0 + text.length * 12, y0: y - 11, y1: y + 11 })

  it('copes with a split title and a lost bracket', () => {
    const words = [
      word('BXYZ103L', 300, 100),
      // Wide space after the code.
      word('-', 440, 100),
      word('Handmade', 470, 100),
      word('Bookbinding', 580, 100),
      word('F2+TF2', 1200, 90),
      word('SJT104', 1210, 160),
      word('BXYZ106E', 300, 260),
      word('-', 400, 260),
      word('Architectural', 418, 260),
      word('Drawings', 580, 260),
      word('Embedded', 380, 295),
      word('Theory)', 490, 295),
      word('B2+TB2', 1200, 250),
      word('§JT108', 1210, 320),
    ]
    expect(coursesFromWords([words]).courses).toEqual([
      { code: 'BXYZ103L', title: 'Handmade Bookbinding', slots: ['F2', 'TF2'], venue: 'SJT104' },
      { code: 'BXYZ106E', title: 'Architectural Drawings', slots: ['B2', 'TB2'], venue: 'SJT108' },
    ])
  })
})

describe('coursesFromText', () => {
  it('reads every course, slot and venue', () => {
    const { courses, unread } = coursesFromText(`Registered courses\n${page}\nTotal Credits 19`)
    expect(unread).toEqual([])
    expect(courses.map((c) => [c.code, c.slots.join('+'), c.venue])).toEqual(COURSES.map(([code, , , slot, venue]) => [code, slot, venue]))
    expect(courses[7].title).toBe('Astronomy and Planetary Science Lab')
  })

  it('still works when the copy collapses onto one line', () => {
    expect(coursesFromText(page.replace(/\s+/g, ' ')).courses).toHaveLength(10)
  })

  it('reports a course whose slot is missing', () => {
    expect(coursesFromText('BXYZ199J - Summer Industrial Internship ( Project ) NIL - NIL').unread).toEqual(['BXYZ199J'])
  })

  it('ignores timetable cells further down the page', () => {
    const extra = `${page}\nA2-BXYZ104L-TH-SJT106-ALL\tL9-BXYZ102P-LO-SJT103-ALL`
    expect(coursesFromText(extra).courses).toHaveLength(10)
  })
})

describe('toDrafts', () => {
  const drafts = toDrafts(coursesFromText(page).courses)

  it('builds the week with no clashes', () => {
    expect(drafts).toHaveLength(21)
    for (const a of drafts) {
      expect(drafts.some((b) => a !== b && a.weekday === b.weekday && a.start < b.end && a.end > b.start)).toBe(false)
    }
  })

  it('joins the two periods of a lab and names embedded labs', () => {
    expect(drafts.find((d) => d.room === 'SJT103')).toMatchObject({ weekday: 1, start: at(9, 51), end: at(11, 30) })
    expect(drafts.find((d) => d.room === 'SJT109')).toMatchObject({ title: 'Architectural Drawings Lab', weekday: 4, start: at(11, 40), end: at(13, 20) })
  })
})
