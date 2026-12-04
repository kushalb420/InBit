/**
 * VIT-style slot timetables: a course list gives each course a slot (such as
 * "C2+TC2" or "L9+L10") and a venue, and a fixed grid says when slots meet.
 */
import type { Draft, Word } from './timetable'

const at = (h: number, m = 0) => h * 60 + m
type Span = [number, number] | null

// Thirteen columns: six before lunch, seven after.
const THEORY: Span[] = [
  [at(8), at(8, 50)], [at(9), at(9, 50)], [at(10), at(10, 50)], [at(11), at(11, 50)], [at(12), at(12, 50)], null,
  [at(14), at(14, 50)], [at(15), at(15, 50)], [at(16), at(16, 50)], [at(17), at(17, 50)], [at(18), at(18, 50)], [at(18, 51), at(19)], [at(19, 1), at(19, 50)],
]
const LAB: Span[] = [
  [at(8), at(8, 50)], [at(8, 51), at(9, 40)], [at(9, 51), at(10, 40)], [at(10, 41), at(11, 30)], [at(11, 40), at(12, 30)], [at(12, 31), at(13, 20)],
  [at(14), at(14, 50)], [at(14, 51), at(15, 40)], [at(15, 51), at(16, 40)], [at(16, 41), at(17, 30)], [at(17, 40), at(18, 30)], [at(18, 31), at(19, 20)], null,
]

// Monday to Friday, "-" where a column has no slot of that kind.
const GRID = [
  'A1/L1 F1/L2 D1/L3 TB1/L4 TG1/L5 -/L6 A2/L31 F2/L32 D2/L33 TB2/L34 TG2/L35 -/L36 V3/-',
  'B1/L7 G1/L8 E1/L9 TC1/L10 TAA1/L11 -/L12 B2/L37 G2/L38 E2/L39 TC2/L40 TAA2/L41 -/L42 V4/-',
  'C1/L13 A1/L14 F1/L15 V1/L16 V2/L17 -/L18 C2/L43 A2/L44 F2/L45 TD2/L46 TBB2/L47 -/L48 V5/-',
  'D1/L19 B1/L20 G1/L21 TE1/L22 TCC1/L23 -/L24 D2/L49 B2/L50 G2/L51 TE2/L52 TCC2/L53 -/L54 V6/-',
  'E1/L25 C1/L26 TA1/L27 TF1/L28 TD1/L29 -/L30 E2/L55 C2/L56 TA2/L57 TF2/L58 TDD2/L59 -/L60 V7/-',
]

interface Meeting {
  weekday: number
  start: number
  end: number
}

export const SLOTS = new Map<string, Meeting[]>()
GRID.forEach((day, weekday) => {
  day.split(' ').forEach((cell, column) => {
    cell.split('/').forEach((slot, kind) => {
      const time = (kind ? LAB : THEORY)[column]
      if (slot === '-' || !time) return
      SLOTS.set(slot, [...(SLOTS.get(slot) ?? []), { weekday, start: time[0], end: time[1] }])
    })
  })
})

export interface Course {
  code: string
  title: string
  slots: string[]
  venue: string
}

export interface CourseList {
  courses: Course[]
  /** Course codes that were seen but whose slot could not be read. */
  unread: string[]
}

// "BCSE101L", or the older "MAT1011". Rooms have only three digits and no letter after.
const CODE = String.raw`\b(?:[A-Z]{3,5}\d{3}[A-Z]|[A-Z]{3,4}\d{4})\b`
const SLOT = String.raw`[A-Z]{1,3}\d{1,2}(?:\s*\+\s*[A-Z]{1,3}\d{1,2})*`
// Looser, for pictures, where a letter may be misread; toSlots still validates.
const SEEN_SLOT = String.raw`[A-Z]{0,3}\d{1,3}(?:\s*\+\s*[A-Z]{0,3}\d{1,3})*`
const VENUE = String.raw`[A-Z]{1,6}-?[A-Z]?\d{2,4}[A-Z]?`

/** Splits "C2+TC2" and accepts it only if every part is a real slot. */
export function toSlots(text: string) {
  let parts = text.replace(/\s+/g, '').toUpperCase().split('+')
  // Common reading slips: "L29+130" lost its L, "2+TF2" lost its F.
  if (parts.length > 1) {
    const lab = parts.some((p) => /^L\d/.test(p))
    const theory = parts.find((p) => /^T[A-G]\d$/.test(p))
    parts = parts.map((p) => {
      if (lab && /^[1I]\d{1,2}$/.test(p) && !SLOTS.has(p)) return `L${p.slice(1)}`
      if (theory && /^\d$/.test(p)) return theory.slice(1)
      return p
    })
  }
  return parts.every((p) => SLOTS.has(p)) ? parts : null
}

const cleanTitle = (text: string) =>
  text
    .replace(/\(.*$/s, '')
    // "( Embedded Theory )" when the opening bracket was not read.
    .replace(/\s*\b(Embedded\s+)?(Theory|Lab)(\s+Only)?\s*\).*$/is, '')
    .replace(/^[\s\-–—~]+/, '')
    .replace(/\s+/g, ' ')
    .replace(/(\s+[\d.|]+)+\s*$/, '')
    .replace(/[\s\-–|]+$/, '')
    .trim()

function collect(found: Course[], seen: Set<string>): CourseList {
  const courses = found.filter(
    (c, i) => found.findIndex((o) => o.code === c.code && o.slots.join() === c.slots.join()) === i,
  )
  return { courses, unread: [...seen].filter((code) => !courses.some((c) => c.code === code)) }
}

// A run of slot names that is not part of a longer word or a timetable cell.
const SLOT_RUN = () => new RegExp(String.raw`(?<![\w+-])${SLOT}(?![\w+])(?!-[A-Z]{3,}\d)`, 'g')
const ROOM_AFTER = () => new RegExp(String.raw`(?<![\w-])${VENUE}(?!\w)`, 'g')
const isCode = (text: string) => new RegExp(`^${CODE}$`).test(text)

/** The first slot expression in a piece of text, and the room written after it. */
function slotAndVenue(text: string) {
  const runs = [...text.matchAll(SLOT_RUN())].flatMap((m) => {
    const slots = toSlots(m[0])
    return slots ? [{ slots, at: m.index, end: m.index + m[0].length }] : []
  })
  // "C2+TC2" is certainly a slot; a lone "B2" might be something else.
  const run = runs.find((r) => r.slots.length > 1) ?? runs[0]
  if (!run) return null
  const venue = [...text.slice(run.end, run.end + 80).matchAll(ROOM_AFTER())].map((m) => m[0]).find((v) => !isCode(v) && !SLOTS.has(v))
  return { ...run, venue: venue ?? '' }
}

/**
 * Reads the text copied from a course registration page. Only a course code and
 * its slot are needed; the name and room are kept when they are there.
 */
export function coursesFromText(text: string): CourseList & { seen: Map<string, string> } {
  // A code after a hyphen is inside a timetable cell, read separately.
  const headers = [...text.matchAll(new RegExp(String.raw`(?<![\w-])(${CODE})(?!-[A-Z]{2,3}-)[ \t]*[-–—:]?\s*`, 'g'))]
  const found: Course[] = []
  const seen = new Map<string, string>()

  headers.forEach((header, i) => {
    const code = header[1]
    const body = text.slice(header.index + header[0].length, headers[i + 1]?.index ?? text.length)
    const slot = slotAndVenue(body)
    // The title ends at a bracket, the slot, or the end of its line or column.
    const head = body.slice(0, Math.min(slot?.at ?? body.length, 120))
    const bracket = head.indexOf('(')
    const title = cleanTitle(bracket > 0 ? head.slice(0, bracket) : head.split(/\t|\n| {2,}| [-–] /)[0])
    const name = /\p{L}{2}/u.test(title) ? title : ''
    if (!seen.get(code)) seen.set(code, name)
    if (slot) found.push({ code, title: name || code, slots: slot.slots, venue: slot.venue })
  })
  return { ...collect(found, new Set(seen.keys())), seen }
}

/** Reads timetable cells such as "A2-BCSE101L-TH-SJT101-ALL". */
export function coursesFromCells(text: string, names = new Map<string, string>()): Course[] {
  const cell = new RegExp(String.raw`(?<![\w-])([A-Z]{1,3}\d{1,2})-(${CODE})-([A-Z]{2,3})-(${VENUE}|[A-Z]+)(?![\w])`, 'g')
  const courses = new Map<string, Course>()
  for (const [, slot, code, type, room] of text.matchAll(cell)) {
    if (!SLOTS.has(slot)) continue
    const venue = /\d/.test(room) ? room : ''
    const key = `${code} ${type} ${venue}`
    const course = courses.get(key) ?? { code, title: names.get(code) || code, slots: [], venue }
    if (!course.slots.includes(slot)) course.slots.push(slot)
    courses.set(key, course)
  }
  return [...courses.values()]
}

/** Reads lines that give a name and slots but no course code: "Maths A1+TA1 SJT101". */
export function coursesFromSlotLines(lines: string[]): Course[] {
  const found = lines.flatMap((line) => {
    const slot = slotAndVenue(line)
    if (!slot) return []
    const title = cleanTitle(line.slice(0, slot.at).split(/\t| {2,}/).find((part) => /\p{L}{3}/u.test(part)) ?? '')
    return title ? [{ code: '', title, slots: slot.slots, venue: slot.venue }] : []
  })
  // One lone slot name is too likely to be a coincidence.
  return found.length > 1 || found.some((c) => c.slots.length > 1) ? found : []
}

const cx = (w: Word) => (w.x0 + w.x1) / 2
const cy = (w: Word) => (w.y0 + w.y1) / 2

/** Words on the same line with small gaps between them become one phrase. */
function phrases(words: Word[], height: number) {
  const out: Word[] = []
  const lines: Word[][] = []
  for (const w of [...words].sort((a, b) => cy(a) - cy(b))) {
    const line = lines.find((l) => Math.abs(cy(l[0]) - cy(w)) < height * 0.6)
    if (line) line.push(w)
    else lines.push([w])
  }
  for (const line of lines) {
    let last: Word | undefined
    for (const w of line.sort((a, b) => a.x0 - b.x0)) {
      if (last && w.x0 - last.x1 < height * 0.9) {
        last.text += ` ${w.text}`
        last.x1 = w.x1
      } else out.push((last = { ...w }))
    }
  }
  return out
}

/**
 * Reads a screenshot or PDF of the course table. Columns sit side by side, so
 * each course is matched to the slot nearest its row and the venue below that.
 */
export function coursesFromWords(pages: Word[][]): CourseList {
  const found: Course[] = []
  const seen = new Set<string>()

  for (const words of pages) {
    if (!words.length) continue
    const heights = words.map((w) => w.y1 - w.y0).sort((a, b) => a - b)
    const height = heights[Math.floor(heights.length / 2)]
    const all = phrases(words, height)

    const anchors = all
      .filter((p) => new RegExp(CODE).test(p.text))
      .sort((a, b) => cy(a) - cy(b))
    const gaps = anchors.slice(1).map((a, i) => cy(a) - cy(anchors[i]))
    const row = gaps.length ? gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : height * 6

    const slots = all.flatMap((p) => {
      const match = p.text.match(new RegExp(`^[^A-Z0-9]*(${SEEN_SLOT})(?![A-Z0-9])`))
      const parts = match && toSlots(match[1])
      return parts ? [{ phrase: p, parts }] : []
    })

    for (const anchor of anchors) {
      const [, code, rest] = anchor.text.match(new RegExp(`(${CODE})\\s*[-–—~]?\\s*(.*)$`))!
      seen.add(code)

      // Titles can wrap onto the lines below, within the same column.
      let title = rest
      let bottom = anchor
      let right = anchor.x1
      // A wide space after the code can split the title into separate phrases.
      for (const p of all.filter((p) => p !== anchor && Math.abs(cy(p) - cy(anchor)) < height * 0.6).sort((a, b) => a.x0 - b.x0)) {
        if (p.x0 < right || p.x0 - right > height * 2) continue
        title += ` ${p.text}`
        right = p.x1
      }
      for (const p of all.filter((p) => cy(p) - cy(anchor) >= height * 0.6).sort((a, b) => cy(a) - cy(b))) {
        if (cy(p) - cy(bottom) > height * 2.2) break
        if (cx(p) < anchor.x0 || cx(p) > right) continue
        if (p.text.trim().startsWith('(') || title.includes('(')) break
        title += ` ${p.text}`
        bottom = p
      }

      const slot = slots
        .filter((s) => s.phrase.x0 > cx(anchor) && Math.abs(cy(s.phrase) - cy(anchor)) < row * 0.45)
        .sort((a, b) => Math.abs(cy(a.phrase) - cy(anchor)) - Math.abs(cy(b.phrase) - cy(anchor)))[0]
      if (!slot) continue

      const venue = all
        .filter(
          (p) =>
            cy(p) > cy(slot.phrase) &&
            cy(p) - cy(slot.phrase) < row * 0.8 &&
            Math.abs(cx(p) - cx(slot.phrase)) < height * 5,
        )
        .sort((a, b) => cy(a) - cy(b))
        // "§JT601" is how a bold S is sometimes read.
        .map((p) => p.text.replace(/[§$]/g, 'S').match(new RegExp(`\\b${VENUE}\\b`))?.[0])
        .find(Boolean)

      found.push({ code, title: cleanTitle(title), slots: slot.parts, venue: venue ?? '' })
    }
  }
  return collect(found, seen)
}

/** True for a picture of the slot grid itself, which names no courses. */
export function isSlotGrid(pages: Word[][]) {
  const words = pages.flat().map((w) => w.text.toUpperCase())
  const names = new Set(words.flatMap((w) => w.match(/\b(?:L\d{1,2}|T?[A-G]{1,3}[12])\b/g) ?? []))
  // The slot names are often too faint to read, so the headings also count.
  const headings = ['THEORY', 'LAB', 'HOURS'].every((h) => words.includes(h))
  return headings || names.size >= 20
}

export const courseKey = (c: Course) => `${c.code || c.title} ${c.slots.join('+')}`

/** One class per meeting. Back-to-back lab periods are joined. */
export function toDrafts(courses: Course[]): (Draft & { key: string })[] {
  return courses.flatMap((course) => {
    const isLab = course.slots.every((s) => /^L\d/.test(s))
    const title = isLab && !/\blab\b/i.test(course.title) ? `${course.title} Lab` : course.title
    const meetings = course.slots.flatMap((s) => SLOTS.get(s)!).sort((a, b) => a.weekday - b.weekday || a.start - b.start)
    const out: (Draft & { key: string })[] = []
    for (const m of meetings) {
      const last = out[out.length - 1]
      if (isLab && last && last.weekday === m.weekday && m.start - last.end <= 1) last.end = m.end
      else out.push({ key: courseKey(course), title, room: course.venue, ...m })
    }
    return out
  })
}
