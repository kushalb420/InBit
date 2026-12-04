import { describe, expect, it } from 'vitest'
import { readPasted } from './pasted'
import { DAY_SHORT } from './time'

const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/** "Mon 09:00-10:00 Maths @LH 1" for each class found, in week order. */
const read = (text: string) =>
  readPasted(text)
    .drafts.sort((a, b) => a.weekday - b.weekday || a.start - b.start)
    .map((d) => `${d.weekday < 0 ? '?' : DAY_SHORT[d.weekday]} ${hm(d.start)}-${hm(d.end)} ${d.title}${d.room ? ` @${d.room}` : ''}`)

describe('pasted registration pages with pieces missing', () => {
  const tc2 = ['Tue 17:00-17:50 Marine Biology', 'Wed 14:00-14:50 Marine Biology', 'Fri 15:00-15:50 Marine Biology']
  const withRoom = tc2.map((line) => `${line} @SJT101`)

  it('needs no venue', () => {
    expect(read('BXYZ101L - Marine Biology\n( Theory Only )\nC2+TC2 -\nNIL')).toEqual(tc2)
    expect(read('BXYZ101L - Marine Biology  C2+TC2')).toEqual(tc2)
  })

  it('needs no dashes, brackets or particular order of columns', () => {
    expect(read('BXYZ101L Marine Biology\tC2+TC2\tSJT101')).toEqual(withRoom)
    expect(read('BXYZ101L\nMarine Biology\nC2+TC2\nSJT101\nSOME FACULTY')).toEqual(withRoom)
  })

  it('accepts older course codes', () => {
    expect(read('MAT1011 - Calculus - C2+TC2 - SJT101')).toEqual(withRoom.map((l) => l.replace('Marine Biology', 'Calculus')))
  })

  it('reads slot lists without course codes', () => {
    expect(read('Marine Biology  C2+TC2  SJT101')).toEqual(withRoom)
  })

  it('reads the cells of the portal’s timetable', () => {
    const cells = 'TUE\tTHEORY\tB1\tTC2-BXYZ101L-TH-SJT101-ALL\nLAB\tL9-BXYZ102P-LO-SJT103-ALL\tL10-BXYZ102P-LO-SJT103-ALL\nC2-BXYZ101L-TH-SJT101-ALL'
    expect(read(cells)).toEqual(['Tue 09:51-11:30 BXYZ102P Lab @SJT103', 'Tue 17:00-17:50 BXYZ101L @SJT101', 'Wed 14:00-14:50 BXYZ101L @SJT101', 'Fri 15:00-15:50 BXYZ101L @SJT101'])
  })

  it('names courses that list no slot without refusing the rest', () => {
    const found = readPasted('BXYZ101L - Marine Biology C2 - SJT101\nBXYZ199J - Summer Internship ( Project ) NIL - NIL')
    expect(found.drafts).toHaveLength(2)
    expect(found.untimed).toEqual(['Summer Internship'])
  })
})

describe('pasted timetables written out', () => {
  const both = ['Mon 09:00-10:00 Maths', 'Mon 11:00-12:00 Physics']

  it('takes bare hours', () => {
    expect(read('Monday\n9-10 Maths\n11-12 Physics')).toEqual(both)
    expect(read('Mon 9 to 10 Maths\nMon 11 to 12 Physics')).toEqual(both)
  })

  it('takes the day before or after, and several days or classes on a line', () => {
    expect(read('Maths Monday 9:00-10:00\nPhysics Monday 11:00-12:00')).toEqual(both)
    expect(read('Mon: 9-10 Maths, 11-12 Physics')).toEqual(both)
    expect(read('Monday - Maths 9-10, Physics 11-12')).toEqual(both)
    expect(read('Mon, Wed 9:00-10:00 Maths LH 204')).toEqual(['Mon 09:00-10:00 Maths @LH 204', 'Wed 09:00-10:00 Maths @LH 204'])
    expect(read('Mon-Wed 0900-1000 Maths')).toEqual(['Mon 09:00-10:00 Maths', 'Tue 09:00-10:00 Maths', 'Wed 09:00-10:00 Maths'])
  })

  it('takes names under or over their times', () => {
    expect(read('Monday\n9:00 - 10:00\nMaths\nLH 204\n11:00 - 12:00\nPhysics')).toEqual(['Mon 09:00-10:00 Maths @LH 204', 'Mon 11:00-12:00 Physics'])
    expect(read('Monday\nMaths\n9:00 - 10:00\nPhysics\n11:00 - 12:00')).toEqual(both)
  })

  it('takes comma separated rows and start times alone', () => {
    expect(read('Monday,09:00,10:00,Maths\nMonday,11:00,12:00,Physics')).toEqual(both)
    expect(read('Monday\n9:00 Maths\n11:00 AM Physics')).toEqual(both)
  })

  it('keeps classes whose day is missing, to be chosen on the next screen', () => {
    expect(read('9-10 Maths\n11-12 Physics')).toEqual(['? 09:00-10:00 Maths', '? 11:00-12:00 Physics'])
  })

  it('reads a copied table with days across', () => {
    expect(read('Time\tMonday\tTuesday\n9:00-10:00\tMaths\t\n11:00-12:00\tPhysics\tLunch')).toEqual(both)
  })

  it('reads a copied table with times across', () => {
    expect(read('Day\t9:00-10:00\t10:00-11:00\t11:00-12:00\nMonday\tMaths\t-\tPhysics')).toEqual(both)
    expect(read('| Day | 9-10 | 11-12 |\n| Mon | Maths | Physics |')).toEqual(both)
  })

  it('skips breaks', () => {
    expect(read('Monday\n9-10 Maths\n10-11 Break\n11-12 Physics\n1-2 Lunch')).toEqual(both)
  })

  it('copes with the way people actually type', () => {
    expect(read('My timetable\nMondays and Wednesdays: DBMS 10am-11am in AB1-204')).toEqual(['Mon 10:00-11:00 DBMS @AB1-204', 'Wed 10:00-11:00 DBMS @AB1-204'])
    expect(read('Tuesday\n• TOC at 9')).toEqual(['Tue 09:00-10:00 TOC'])
    // "SAT" here is part of the name, not Saturday.
    expect(read('Fri 9.00-10.00 SAT prep')).toEqual(['Fri 09:00-10:00 SAT prep'])
    expect(read('Mon\n08:00 - 08:50\nBXYZ101L - Marine Biology\nSJT101')).toEqual(['Mon 08:00-08:50 Marine Biology @SJT101'])
    // A stray course code is not a room.
    expect(read('Mon\n9-10 Maths\n11-12 Physics\nBXYZ101L')).toEqual(['Mon 09:00-10:00 Maths', 'Mon 11:00-12:00 Physics'])
  })
})

describe('text that really is not enough', () => {
  const problem = (text: string) => readPasted(text).problem

  it('says what is missing', () => {
    expect(problem('Maths, Physics and Chemistry')).toMatch(/times .*slot/i)
    expect(problem('Monday: Maths\nTuesday: Physics')).toMatch(/days but no times/i)
    expect(problem('BXYZ101L - Marine Biology ( Theory Only )')).toMatch(/slot/i)
    expect(readPasted('Read Unit 2-3 and chapter 4-5').drafts).toEqual([])
  })

  it('has nothing to say when classes were read', () => {
    expect(problem('Mon 9-10 Maths')).toBe('')
  })
})
