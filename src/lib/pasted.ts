/**
 * Reads whatever timetable text gets pasted: a college registration page, the
 * cells of its timetable, a copied table, or classes written out by hand. It
 * keeps all it can, leaving blanks for the review screen, and only reports a
 * problem when not one class can be made out.
 */
import { coursesFromCells, coursesFromSlotLines, coursesFromText, toDrafts, type Course } from './ffcs'
import { combine, describe, parseRange, tidy, type Draft } from './timetable'
import { DAY_SHORT } from './time'

export interface Pasted {
  drafts: (Draft & { key?: string })[]
  /** Courses behind the drafts, for slot-based pages. */
  courses: Course[]
  /** Names of courses that list no class time. */
  untimed: string[]
  /** What was missing, when nothing at all could be read. Empty otherwise. */
  problem: string
}

interface Span {
  start: number
  end: number
}

const DAY_WORD = String.raw`(?:mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)s?`
const DAYS = new RegExp(String.raw`\b(${DAY_WORD})\b\.?(?:\s*(?:-|to)\s*\b(${DAY_WORD})\b\.?)?`, 'gi')
const dayIndex = (word: string) => DAY_SHORT.findIndex((d) => word.toLowerCase().startsWith(d.toLowerCase()))

const JOINED = /^[\s,&/+.:]*(?:and\b)?[\s,&/+.:]*$/i

/**
 * Takes the day names out of a line. "Mon-Wed" means all three. Only days
 * written together count, so that the later word in "Fri SAT prep" stays.
 */
function takeDays(line: string) {
  const days: number[] = []
  let first = -1
  let last = -1
  for (const match of line.matchAll(DAYS)) {
    if (last >= 0 && !JOINED.test(line.slice(last, match.index))) break
    const from = dayIndex(match[1])
    const to = match[2] ? dayIndex(match[2]) : from
    for (let d = from; d <= Math.max(from, to); d++) days.push(d)
    if (first < 0) first = match.index
    last = match.index + match[0].length
  }
  const rest = first < 0 ? line : line.slice(0, first) + ' ' + line.slice(last).replace(/^[\s,:.\-]+/, '')
  return { days: [...new Set(days)], rest }
}

const CLOCK = String.raw`\d{1,2}(?:[:.h]\d{2})?\s*(?:[ap]\.?\s?m\.?)?`
const RANGES = new RegExp(String.raw`(?<![\w:./])${CLOCK}\s*(?:-|~|\bto\b)\s*${CLOCK}(?![\w:/])`, 'gi')
// A start time on its own needs minutes or am/pm, or it could be any number.
const STARTS = /(?<![\w:./-])(\d{1,2})(?:[:.](\d{2})(?:\s*([ap])\.?\s?m\.?)?|\s*([ap])\.?\s?m\.?|(?<=(?:\bat|@)\s*\d{1,2}))(?![\w:/-])/gi
/** Words after which "2-3" counts something instead of telling the time. */
const COUNTED = /\b(unit|units|chapter|chapters|module|modules|group|batch|sem|semester|page|pages|week|weeks|no)\.?\s*$/i

/** Makes the many ways of writing times look alike. */
function normalise(text: string) {
  return (
    text
      .replace(/[–—−]/g, '-')
      .replace(/\u00a0/g, ' ')
      // 0900-1000
      .replace(/(?<![\w:.])([01]\d|2[0-3])([0-5][05])\s*(-|to)\s*([01]\d|2[0-3])([0-5][05])(?![\w:.])/gi, '$1:$2-$4:$5')
      // 09:00, 10:00 in separate columns
      .replace(/(?<![\w:.-]|- )(\d{1,2}:\d{2})[ \t]*[,|;\t][ \t]*(\d{1,2}:\d{2})(?![\w:.]|\s*-)/g, '$1-$2')
  )
}

interface Found extends Span {
  at: number
  text: string
}

function takeTimes(line: string): Found[] {
  const found: Found[] = []
  for (const match of line.matchAll(RANGES)) {
    if (COUNTED.test(line.slice(0, match.index))) continue
    const range = parseRange(match[0])
    if (range) found.push({ start: range.start, end: range.end, at: match.index, text: match[0] })
  }
  if (found.length) return found
  for (const match of line.matchAll(STARTS)) {
    let hour = Number(match[1])
    const half = (match[3] ?? match[4])?.toLowerCase()
    if (hour > 23 || (half && hour > 12)) continue
    if (half) hour = (hour % 12) + (half === 'p' ? 12 : 0)
    else if (hour >= 1 && hour <= 7) hour += 12
    const start = hour * 60 + Number(match[2] ?? 0)
    found.push({ start, end: Math.min(start + 60, 24 * 60), at: match.index, text: match[0] })
  }
  return found
}

const ROOM_CODE = /\b[A-Z]{2,6}\d?[\s-]?\d{3,4}[A-Z]?\b/
const BREAK = /^\W*(lunch|break|lunch break|recess|free|tea|tea break|nil|off|holiday)\W*$/i

const COURSE_CODE = /\b(?:[A-Z]{3,5}\d{3}[A-Z]|[A-Z]{3,4}\d{4})\b/g
// "in", "at" and the like left over once the time or room has been taken away.
const LOOSE_ENDS = /^(?:[\s,;:|.\-/@(&]|\b(?:in|at|on|from|to|and)\b)+|(?:[\s,;:|.\-/@(&]|\b(?:in|at|on|from|to|and)\b)+$/gi

/** A name and room out of the words that are left. Null for breaks and blanks. */
function label(text: string): { title: string; room: string } | null {
  // A course code is dropped when a name comes with it.
  const named = text.replace(COURSE_CODE, ' ')
  const trimmed = (/\p{L}{3}/u.test(named) ? named : text).replace(LOOSE_ENDS, '')
  if (!trimmed || BREAK.test(trimmed)) return null
  const found = describe(trimmed)
  if (!found) return null
  const room = found.room || (found.title.match(ROOM_CODE)?.[0] ?? '')
  const title = (room && !found.room ? found.title.replace(room, '') : found.title).replace(LOOSE_ENDS, '').trim()
  return title ? { title, room } : { title: '', room }
}

// A course code looks much like a room, but is not one.
const ONLY_ROOM = new RegExp(String.raw`^\W*(?:${ROOM_CODE.source}|(?:room|rm|lh|lt|hall|lab)[\s.:-]*\w{1,5})\W*$`, 'i')
// match() starts over each time, unlike test() on a global pattern.
const isRoom = (text: string) => !text.match(COURSE_CODE) && ONLY_ROOM.test(text)

interface Entry extends Span {
  days: number[]
  /** Words on the same line as the time. */
  inline: string
  /** Lines without a day or time just before and just after. */
  before: string[]
  after: string[]
}

/** Classes written out line by line, in whatever order the day, time and name come. */
function fromLines(lines: string[]): Draft[] {
  const entries: Entry[] = []
  let heading: number[] = []
  let loose: string[] = []

  for (const line of lines) {
    const { days, rest } = takeDays(line)
    const times = takeTimes(rest)

    if (!times.length) {
      if (days.length) {
        heading = days
        loose = []
      } else {
        loose.push(line)
        entries[entries.length - 1]?.after.push(line)
      }
      continue
    }
    // A day written with a time also covers the undated lines that follow.
    if (days.length) heading = days

    // With words before the first time, names lead their times; otherwise they follow.
    const lead = /\p{L}{2}/u.test(rest.slice(0, times[0].at))
    times.forEach((time, i) => {
      const from = lead ? (i ? times[i - 1].at + times[i - 1].text.length : 0) : time.at + time.text.length
      const to = lead ? time.at : (times[i + 1]?.at ?? rest.length)
      // Anything after the last time, such as a room, still belongs to it.
      const tail = lead && i === times.length - 1 ? rest.slice(time.at + time.text.length) : ''
      entries.push({
        start: time.start,
        end: time.end,
        days: days.length ? days : heading,
        inline: `${rest.slice(from, to)} ${tail}`.replace(/\s+/g, ' ').trim(),
        before: i ? [] : loose,
        after: [],
      })
    })
    loose = []
  }

  // Names above their times: every unnamed entry has a line over it and the last has none under it.
  const unnamed = entries.filter((e) => !/\p{L}{2}/u.test(e.inline) || isRoom(e.inline))
  const above = unnamed.length > 0 && unnamed.every((e) => e.before.length) && !unnamed[unnamed.length - 1].after.length

  return entries.flatMap((entry) => {
    const near = above ? [...entry.before].slice(-2) : entry.after.slice(0, 3)
    const own = isRoom(entry.inline) ? '' : entry.inline
    const name = own || near.find((l) => !isRoom(l)) || ''
    if (BREAK.test(name)) return []
    const found = label(name) ?? { title: '', room: '' }
    const extra = [entry.inline, ...near].find((l) => l !== name && isRoom(l))
    const room = found.room || (extra ? extra.replace(/^\W+|\W+$/g, '') : '')
    const draft = { title: found.title, room, start: entry.start, end: entry.end }
    // A time with nothing beside it and no day is more likely a stray timestamp.
    if (!draft.title && !draft.room && !entry.days.length) return []
    return (entry.days.length ? entry.days : [-1]).map((weekday) => ({ ...draft, weekday }))
  })
}

const DELIMITERS = [/\t/, /\|/, /;/, /,/, / {2,}/]
const onlyDay = (cell: string) => {
  const { days, rest } = takeDays(cell)
  return days.length === 1 && !/[\p{L}\p{N}]/u.test(rest) ? days[0] : -1
}
const onlyTime = (cell: string): Span | null => {
  const times = takeTimes(cell)
  return times.length === 1 && !/[\p{L}\p{N}]/u.test(cell.replace(times[0].text, '')) ? times[0] : null
}

/** A copied table: days along one side and times along the other. */
function fromTable(lines: string[]): Draft[] {
  for (const delimiter of DELIMITERS) {
    const rows = lines.map((line) => {
      const cells = line.split(delimiter).map((c) => c.trim())
      // Pipes drawn around a table leave an empty cell at each end.
      if (delimiter.source === '\\|' && cells.length > 2 && !cells[0] && !cells[cells.length - 1]) return cells.slice(1, -1)
      return cells
    })
    for (let h = 0; h < rows.length; h++) {
      const days = rows[h].map(onlyDay)
      const times = rows[h].map(onlyTime)
      const drafts: Draft[] = []

      if (days.filter((d) => d >= 0).length >= 2) {
        for (const row of rows.slice(h + 1)) {
          const at = row.findIndex((c, i) => (days[i] ?? -1) < 0 && onlyTime(c))
          if (at < 0) continue
          const span = onlyTime(row[at])!
          days.forEach((weekday, i) => {
            const found = weekday >= 0 ? label(row[i] ?? '') : null
            if (found) drafts.push({ ...found, weekday, start: span.start, end: span.end })
          })
        }
      } else if (times.filter(Boolean).length >= 2) {
        for (const row of rows.slice(h + 1)) {
          const weekday = onlyDay(row[0] ?? '')
          if (weekday < 0) continue
          times.forEach((span, i) => {
            const found = span ? label(row[i] ?? '') : null
            if (span && found) drafts.push({ ...found, weekday, start: span.start, end: span.end })
          })
        }
      }
      if (drafts.length) return tidy(drafts)
    }
  }
  return []
}

function missing(text: string, courses: number) {
  if (courses) return 'These courses list no slot (such as A1+TA1) or class time. Copy the table with its Slot column too.'
  if (takeDays(text).days.length) return 'Found days but no times. Add them like “Monday 9-10 Maths”.'
  return 'No class times found. The text needs times like 9:00-10:00, or slot codes like A1+TA1.'
}

export function readPasted(input: string): Pasted {
  const text = normalise(input)

  // Registration pages come first: their slots say more than any stray time or date.
  const listed = coursesFromText(text)
  const cells = coursesFromCells(text, listed.seen)
  let courses = [...listed.courses, ...cells.filter((c) => !listed.courses.some((o) => o.code === c.code))]

  const lines = text.split(/\r?\n/).map((l) => l.replace(/^\s*[•*]\s*/, '').trim()).filter(Boolean)
  let drafts: (Draft & { key?: string })[] = []
  if (!courses.length) {
    const table = fromTable(lines)
    drafts = table.length ? table : fromLines(lines)
    if (!drafts.length) courses = coursesFromSlotLines(lines)
  }
  if (courses.length) drafts = toDrafts(courses)

  // Only slot pages list courses; elsewhere a code is just part of a name.
  const untimed = (courses.length ? listed.unread : [])
    .filter((code) => !courses.some((c) => c.code === code))
    .map((code) => listed.seen.get(code) || code)

  return {
    drafts: combine(drafts),
    courses,
    untimed: drafts.length ? untimed : [],
    problem: drafts.length ? '' : missing(text, listed.seen.size),
  }
}
