/** Turns positioned text from a screenshot or PDF into draft classes. */

export interface Word {
  text: string
  x0: number
  y0: number
  x1: number
  y1: number
  /** For day names in pictures: how strongly it is highlighted, as on a selected tab. */
  emphasis?: number
}

export interface Draft {
  title: string
  room: string
  /** -1 when the picture does not say which day it is. */
  weekday: number
  start: number
  end: number
}

const DAY = /^(mon(day)?|tue(s|sday)?|wed(nesday)?|thu(r|rs|rsday)?|fri(day)?|sat(urday)?|sun(day)?)[.:,]?$/i
const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
export const dayOf = (text: string) => (DAY.test(text.trim()) ? DAY_KEYS.indexOf(text.trim().slice(0, 3).toLowerCase()) : -1)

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

export function describe(text: string): { title: string; room: string } | null {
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

/** A room code such as SJT422 or AB1-204. Slot names are too short to match. */
const VENUE = /\b[A-Z]{2,6}\d?[\s-]?\d{3,4}[A-Z]?\b/
/** Course-type letters some portals put after the name: "Maths - TH". */
const TYPE = /\s*[-–—]\s*(TH|ETH|ELA|ELT|LO|SS|TO|PJT|EPJ)\b.*$/
const SINGLE_AT = /(?<![\w:.])(\d{1,2})(?:[:.](\d{2}))?\s*([ap]\.?\s?m\.?)(?![\w])/i

/** The time on a line that holds nothing else worth reading. */
function timeLine(line: Word[]) {
  const text = line.map((w) => w.text).join(' ')
  const spare = (found: string) => text.replace(found, '').replace(/[^\p{L}\p{N}]/gu, '').length <= 2
  const range = parseRange(text, true)
  if (range) return spare(range.found) ? { start: range.start, end: range.end } : null
  // Only a start time is given: assume an hour. Needs am/pm, so a phone's clock is not taken.
  const one = text.match(SINGLE_AT)
  const start = one && spare(one[0]) ? toMinutes(one[1], one[2], one[3]) : null
  return start === null ? null : { start, end: Math.min(start + 60, 24 * 60) }
}

/** The day a one-day screen is showing: the only day named, or the highlighted tab. */
function shownDay(above: Word[]) {
  const named = above.filter((w) => dayOf(w.text) >= 0)
  const days = [...new Set(named.map((w) => dayOf(w.text)))]
  if (days.length === 1) return days[0]
  const [first, second] = [...named].sort((a, b) => (b.emphasis ?? 0) - (a.emphasis ?? 0))
  return first && (first.emphasis ?? 0) - (second?.emphasis ?? 0) >= 35 ? dayOf(first.text) : -1
}

/**
 * Phone apps often list one day as cards: a time, then the name and room under
 * it. Returns nothing unless the page really is laid out that way.
 */
function fromCards(lines: Word[][], height: number): Draft[] {
  const times = lines.map(timeLine)
  const first = times.findIndex(Boolean)
  if (first < 0) return []
  // Times written beside the names make it a list instead.
  if (lines.some((l, i) => !times[i] && parseRange(l.map((w) => w.text).join(' '), true))) return []
  // Days that head separate sections belong to a list, not to a one-day screen.
  if (lines.slice(first).some((l) => l.length === 1 && dayOf(l[0].text) >= 0)) return []
  const weekday = shownDay(lines.slice(0, first).flat())

  const drafts: Draft[] = []
  let aligned = 0
  times.forEach((time, i) => {
    if (!time) return
    const left = lines[i].find((w) => /\d/.test(w.text))!.x0
    const under: string[] = []
    let last = cy(lines[i][0])
    for (let j = i + 1; j < lines.length && under.length < 3 && !times[j]; j++) {
      const line = lines[j].filter((w) => w.x0 >= left - height * 2)
      if (!line.length) continue
      if (cy(line[0]) - last > height * 4) break
      // The name starts under the time; anything else belongs to another column.
      if (!under.length && Math.abs(line[0].x0 - left) > height * 2.5) break
      under.push(line.map((w) => w.text).join(' '))
      last = cy(line[0])
    }
    if (under.length) aligned++

    const name = under[0] ?? ''
    if (SKIP.test(name.trim())) return
    const codeOnly = /^[\W\d]*$/.test(name.replace(VENUE, '').replace(/\b[A-Z]{1,3}\d{1,2}\b/g, ''))
    // A closing roman numeral two is often read as "Il".
    const found = codeOnly ? null : describe(name.replace(TYPE, '').replace(/\bIl\b/g, 'II'))
    const room = found?.room || under.map((u, n) => (n === 0 && found ? '' : u.match(ROOM)?.[0] ?? u.match(VENUE)?.[0])).find(Boolean) || ''
    drafts.push({ title: found?.title ?? '', room, weekday, start: time.start, end: time.end })
  })
  const standalone = times.filter(Boolean).length
  return aligned * 2 >= standalone ? drafts : []
}

/** Puts together what several pictures say, filling blanks from one another. */
export function combine<D extends Draft>(drafts: D[]): D[] {
  const out: D[] = []
  for (const draft of drafts) {
    const same = out.find(
      (o) =>
        draft.weekday >= 0 &&
        o.weekday === draft.weekday &&
        o.start === draft.start &&
        o.end === draft.end &&
        (!o.title || !draft.title || o.title.toLowerCase() === draft.title.toLowerCase()),
    )
    if (same) {
      same.title ||= draft.title
      same.room ||= draft.room
    } else out.push({ ...draft })
  }
  return out
}

/** Sorts, removes repeats and joins back-to-back slots of the same class. */
export function tidy(drafts: Draft[]) {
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

/** Handles one-day card screens, days across the top, days down the side, and plain lists. */
export function parseTimetable(pages: Word[][]): Draft[] {
  return tidy(
    pages.flatMap((raw) => {
      const words = raw.filter((w) => /[\p{L}\p{N}–—-]/u.test(w.text))
      if (!words.length) return []
      const height = median(words.map((w) => w.y1 - w.y0))
      const lines = toLines(words, height)
      const phrases = toPhrases(lines, height)
      const cards = fromCards(lines, height)
      if (cards.length) return cards
      const across = fromGrid(words, phrases, height, true)
      if (across.length) return across
      const down = fromGrid(words, phrases, height, false)
      return down.length ? down : fromList(lines)
    }),
  )
}
