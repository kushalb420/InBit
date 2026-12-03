/** Turns positioned text from a screenshot or PDF into draft classes. */

export interface Word {
  text: string
  x0: number
  y0: number
  x1: number
  y1: number
}

export interface Draft {
  title: string
  room: string
  weekday: number
  start: number
  end: number
}

const DAY = /^(mon(day)?|tue(s|sday)?|wed(nesday)?|thu(r|rs|rsday)?|fri(day)?|sat(urday)?|sun(day)?)[.:,]?$/i
const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const dayOf = (text: string) => (DAY.test(text.trim()) ? DAY_KEYS.indexOf(text.trim().slice(0, 3).toLowerCase()) : -1)

const T = String.raw`(\d{1,2})(?:[:.h](\d{2}))?\s*([ap]\.?\s?m\.?)?`
const RANGE = new RegExp(String.raw`(?<![\w:.])${T}\s*(?:-|–|—|~|\bto\b)\s*${T}(?![\w:])`, 'i')
const SINGLE = new RegExp(String.raw`^${T}$`, 'i')

/** Without am/pm, hours 1 to 7 are read as afternoon, as college days are. */
function toMinutes(hour: string, minute: string | undefined, half: string | undefined) {
  let h = Number(hour)
  const m = Number(minute ?? 0)
  if (h > 23 || m > 59) return null
  if (half) h = (h % 12) + (half[0].toLowerCase() === 'p' ? 12 : 0)
  else if (h >= 1 && h <= 7) h += 12
  return h * 60 + m
}

/** `strict` demands minutes or am/pm, so that "Unit 2-3" is not read as a time. */
export function parseRange(text: string, strict = false) {
  const match = text.match(RANGE)
  if (!match) return null
  const [found, h1, m1, a1, h2, m2, a2] = match
  if (strict && !m1 && !m2 && !a1 && !a2) return null
  let start = toMinutes(h1, m1, a1)
  let end = toMinutes(h2, m2, a2)
  if (start === null || end === null) return null
  // "1-2 PM" puts both in the afternoon; "11-1 PM" does not.
  if (!a1 && a2) {
    const shared = toMinutes(h1, m1, a2)!
    start = shared < end ? shared : toMinutes(h1, m1, 'am')!
  }
  if (end <= start) end += 12 * 60
  if (end > 24 * 60 || end - start < 15 || end - start > 6 * 60) return null
  return { start, end, found }
}

function parseSingle(text: string) {
  const match = text.trim().match(SINGLE)
  return match ? toMinutes(match[1], match[2], match[3]) : null
}

const cx = (w: Word) => (w.x0 + w.x1) / 2
const cy = (w: Word) => (w.y0 + w.y1) / 2

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

/** Words grouped into visual lines, each sorted left to right. */
function toLines(words: Word[], height: number) {
  const lines: Word[][] = []
  for (const word of [...words].sort((a, b) => cy(a) - cy(b))) {
    const line = lines.find((l) => Math.abs(cy(l[0]) - cy(word)) < height * 0.6)
    if (line) line.push(word)
    else lines.push([word])
  }
  return lines.map((l) => l.sort((a, b) => a.x0 - b.x0))
}

/** Joins neighbouring words so that "9:00 - 10:00" is read as one label. */
function toPhrases(lines: Word[][], height: number) {
  return lines.flatMap((line) => {
    const out: Word[] = []
    for (const word of line) {
      const last = out[out.length - 1]
      if (last && word.x0 - last.x1 < height * 0.9) {
        out[out.length - 1] = {
          text: `${last.text} ${word.text}`,
          x0: last.x0,
          x1: word.x1,
          y0: Math.min(last.y0, word.y0),
          y1: Math.max(last.y1, word.y1),
        }
      } else out.push({ ...word })
    }
    return out
  })
}

const SKIP = /^(lunch|break|lunch break|recess|free|tea|tea break|nil|off|holiday)$/i
const ROOM = /\b(?:(?:room|rm|lh|lt|hall)[\s.:-]*[a-z]?\d{1,4}[a-z]?|lab[\s-]*\d{1,3})\b/i

function describe(text: string): { title: string; room: string } | null {
  let title = text.replace(/[|_[\]{}<>=]+/g, ' ')
  const room = title.match(ROOM)?.[0] ?? ''
  if (room && title.trim() !== room) title = title.replace(room, ' ')
  title = title
    .replace(/\(\s*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:.\-–—/]+|[\s,;:.\-–—/(@]+$/g, '')
  if ((title.match(/\p{L}/gu)?.length ?? 0) < 2 || SKIP.test(title)) return null
  return { title, room: title === room ? '' : room }
}

interface Mark {
  /** Position along the axis. */
  at: number
  start: number
  end?: number
}

/** Reads the time labels along one side of a grid, in axis order. */
function timeAxis(labels: Word[], position: (w: Word) => number, near: number): Mark[] {
  const marks: Mark[] = []
  for (const label of [...labels].sort((a, b) => position(a) - position(b))) {
    const range = parseRange(label.text)
    const single = range ? null : parseSingle(label.text.replace(/\s*[-–—]$/, ''))
    if (!range && single === null) continue
    const last = marks[marks.length - 1]
    // A start and end stacked in the same cell.
    if (last && single !== null && last.end === undefined && position(label) - last.at < near && single > last.start) {
      last.end = single
      last.at = (last.at + position(label)) / 2
      continue
    }
    marks.push(range ? { at: position(label), start: range.start, end: range.end } : { at: position(label), start: single! })
  }
  return marks
}

/** The stretch of the axis, and of the day, that each mark covers. */
function slots(marks: Mark[], axisStart: number) {
  return marks.map((mark, i) => {
    const prev = marks[i - 1]
    const next = marks[i + 1]
    const half = next ? (next.at - mark.at) / 2 : prev ? (mark.at - prev.at) / 2 : Infinity
    const previousLength = prev ? mark.start - prev.start : 60
    return {
      from: prev ? (prev.at + mark.at) / 2 : axisStart,
      to: mark.at + half,
      start: mark.start,
      end: mark.end ?? (next && next.start > mark.start ? next.start : mark.start + previousLength),
    }
  })
}

/** Largest set of different day names that share a row (or a column). */
function dayHeader(phrases: Word[], position: (w: Word) => number, tolerance: number) {
  const days = phrases.filter((p) => dayOf(p.text) >= 0)
  let best: Word[] = []
  for (const anchor of days) {
    const group = days.filter((d) => Math.abs(position(d) - position(anchor)) < tolerance)
    const unique = group.filter((d, i) => group.findIndex((g) => dayOf(g.text) === dayOf(d.text)) === i)
    if (unique.length > best.length) best = unique
  }
  return best
}

function fromGrid(words: Word[], phrases: Word[], height: number, daysAcross: boolean): Draft[] {
  // "Along" runs across the day names; "down" runs along the time axis.
  const along = daysAcross ? cx : cy
  const down = daysAcross ? cy : cx
  const header = dayHeader(phrases, down, daysAcross ? height * 1.2 : height * 4)
  if (header.length < 3) return []
  header.sort((a, b) => along(a) - along(b))
  const spacing = median(header.slice(1).map((d, i) => along(d) - along(header[i])))
  if (spacing < height) return []

  const headerEnd = Math.max(...header.map((d) => (daysAcross ? d.y1 : d.x1)))
  const dayStart = along(header[0]) - spacing / 2
  const beyondHeader = (w: Word) => down(w) > headerEnd
  const marks = timeAxis(
    phrases.filter((p) => beyondHeader(p) && along(p) < dayStart),
    down,
    height * 1.8,
  )
  if (marks.length < 2) return []

  const drafts: Draft[] = []
  const rows = slots(marks, headerEnd)
  for (const day of header) {
    for (const slot of rows) {
      const inside = words.filter(
        (w) =>
          beyondHeader(w) &&
          along(w) >= dayStart &&
          Math.abs(along(w) - along(day)) <= spacing / 2 &&
          down(w) >= slot.from &&
          down(w) < slot.to,
      )
      const text = toLines(inside, height)
        .map((line) => line.map((w) => w.text).join(' '))
        .join(' ')
      const found = describe(text)
      if (found) drafts.push({ ...found, weekday: dayOf(day.text), start: slot.start, end: slot.end })
    }
  }
  return drafts
}

function fromList(lines: Word[][]): Draft[] {
  const drafts: Draft[] = []
  let weekday = -1
  const texts = lines.map((l) => l.map((w) => w.text).join(' '))

  for (let i = 0; i < texts.length; i++) {
    const tokens = texts[i].split(/\s+/)
    const dayIndex = tokens.findIndex((t) => dayOf(t) >= 0)
    if (dayIndex >= 0) {
      weekday = dayOf(tokens[dayIndex])
      tokens.splice(dayIndex, 1)
    }
    const line = tokens.join(' ')
    const range = parseRange(line, true)
    if (!range || weekday < 0) continue
    let found = describe(line.replace(range.found, ' '))
    const next = texts[i + 1]
    if (!found && next && !parseRange(next, true) && !next.split(/\s+/).some((t) => dayOf(t) >= 0)) found = describe(next)
    if (found) drafts.push({ ...found, weekday, start: range.start, end: range.end })
  }
  return drafts
}

/** Sorts, removes repeats and joins back-to-back slots of the same class. */
function tidy(drafts: Draft[]) {
  const out: Draft[] = []
  for (const d of [...drafts].sort((a, b) => a.weekday - b.weekday || a.start - b.start)) {
    const last = out[out.length - 1]
    const same = last && last.weekday === d.weekday && last.title.toLowerCase() === d.title.toLowerCase()
    if (same && d.start <= last.end + 10) {
      last.end = Math.max(last.end, d.end)
      last.room ||= d.room
    } else out.push({ ...d })
  }
  return out
}

/** Handles days across the top, days down the side, and plain lists. */
export function parseTimetable(pages: Word[][]): Draft[] {
  return tidy(
    pages.flatMap((raw) => {
      const words = raw.filter((w) => /[\p{L}\p{N}–—-]/u.test(w.text))
      if (!words.length) return []
      const height = median(words.map((w) => w.y1 - w.y0))
      const lines = toLines(words, height)
      const phrases = toPhrases(lines, height)
      const across = fromGrid(words, phrases, height, true)
      if (across.length) return across
      const down = fromGrid(words, phrases, height, false)
      return down.length ? down : fromList(lines)
    }),
  )
}
