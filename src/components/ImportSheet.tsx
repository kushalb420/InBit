import { FileUp, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type DragEvent } from 'react'
import { courseKey, coursesFromWords, isSlotGrid, toDrafts, type Course } from '../lib/ffcs'
import { readPasted } from '../lib/pasted'
import { clock, uid, DAY_NAMES, DAY_SHORT } from '../lib/time'
import { combine, parseTimetable, type Draft } from '../lib/timetable'
import type { ClassSlot } from '../lib/types'
import { useStore } from '../store'
import { Field, Sheet, TimeField } from './ui'

const MAX_FILES = 14

interface Row extends Draft {
  id: string
  keep: boolean
  /** Which course this class came from, for course lists. */
  key?: string
  /** Which picture it was read from. */
  source?: string
}

/** One picture or PDF that was read. */
interface Source {
  id: string
  name: string
  preview: string
  found: number
  note: string
  /** True when it shows a single day, which can then be changed as a whole. */
  oneDay: boolean
}

type Step = { name: 'pick'; error?: string } | { name: 'reading'; message: string } | { name: 'review' }

const toRow = (draft: Draft & { key?: string; source?: string }): Row => ({ ...draft, id: uid(), keep: true })

export function ImportSheet({ onClose }: { onClose: () => void }) {
  const { data, update } = useStore()
  const [step, setStep] = useState<Step>({ name: 'pick' })
  const [rows, setRows] = useState<Row[]>([])
  const [sources, setSources] = useState<Source[]>([])
  const [courses, setCourses] = useState<Course[]>([])
  const [unread, setUnread] = useState<string[]>([])
  const [untimed, setUntimed] = useState<string[]>([])
  const [replace, setReplace] = useState(false)
  const [text, setText] = useState('')
  const run = useRef(0)
  const previews = useRef<string[]>([])

  useEffect(
    () => () => {
      // Ignore a read that finishes after the sheet has closed.
      run.current++
      previews.current.forEach((url) => URL.revokeObjectURL(url))
    },
    [],
  )

  function startOver() {
    setRows([])
    setSources([])
    setCourses([])
    setUnread([])
    setUntimed([])
    setStep({ name: 'pick' })
  }

  function readText() {
    const found = readPasted(text)
    if (found.problem) return setStep({ name: 'pick', error: found.problem })
    setCourses(found.courses)
    setUnread([])
    setUntimed(found.untimed)
    setSources([])
    setRows(found.drafts.map(toRow))
    setStep({ name: 'review' })
  }

  /** Reads one or many files and adds what they say to what is already here. */
  async function read(list: FileList | File[] | null | undefined) {
    const files = Array.from(list ?? []).slice(0, MAX_FILES)
    if (!files.length) return
    const mine = ++run.current
    const show = (message: string) => mine === run.current && setStep({ name: 'reading', message })
    show('Opening your files')

    const added: Source[] = []
    const drafts: (Draft & { source: string })[] = []
    let allCourses = courses
    const missed = new Set(unread)
    try {
      const { readWords, isPdf } = await import('../lib/readFile')
      for (const [i, file] of files.entries()) {
        const source: Source = { id: uid(), name: file.name || `Picture ${i + 1}`, preview: '', found: 0, note: '', oneDay: false }
        added.push(source)
        const label = files.length > 1 ? `File ${i + 1} of ${files.length}. ` : ''
        try {
          const pages = await readWords(file, (message) => show(label + message))
          if (mine !== run.current) return
          if (!isPdf(file)) {
            source.preview = URL.createObjectURL(file)
            previews.current.push(source.preview)
          }
          // A course list with slot codes comes first; otherwise read it as a timetable.
          const course = coursesFromWords(pages)
          if (course.courses.length) {
            allCourses = [...allCourses, ...course.courses.filter((c) => !allCourses.some((o) => courseKey(o) === courseKey(c)))]
            course.unread.forEach((code) => missed.add(code))
            source.found = course.courses.length
            continue
          }
          const found = parseTimetable(pages)
          source.found = found.length
          source.oneDay = found.length > 0 && found.every((d) => d.weekday === found[0].weekday)
          if (!found.length) {
            source.note = isSlotGrid(pages)
              ? 'This is the blank slot grid. Add your registered course list instead.'
              : 'No classes found. Try a sharper picture that shows the times.'
          }
          drafts.push(...found.map((d) => ({ ...d, source: source.id })))
        } catch (error) {
          if (mine !== run.current) return
          console.error(error)
          const known = error instanceof Error && /^(That file|Choose a|Reading a picture)/.test(error.message)
          source.note = known ? (error as Error).message : 'This file could not be read.'
        }
      }
    } catch (error) {
      console.error(error)
      return setStep({ name: 'pick', error: 'The reader could not start. Check your connection and try again.' })
    }
    if (mine !== run.current) return

    const fresh = allCourses.filter((c) => !courses.includes(c))
    const total = [...rows, ...toDrafts(fresh).map(toRow), ...drafts.map(toRow)]
    if (!total.length) return setStep({ name: 'pick', error: added.find((s) => s.note)?.note ?? 'No classes found.' })
    setCourses(allCourses)
    setUnread([...missed].filter((code) => !allCourses.some((c) => c.code === code)))
    setSources((s) => [...s, ...added])
    setRows(combine(total))
    setStep({ name: 'review' })
  }

  function pick(e: ChangeEvent<HTMLInputElement>) {
    // Copy first: clearing the input, so the same file can be chosen again, empties the list.
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    read(files)
  }
  const drop = (e: DragEvent) => {
    e.preventDefault()
    read(e.dataTransfer.files)
  }
  // Copied spreadsheet cells also carry a picture of themselves; the text is what was meant.
  const paste = (e: ClipboardEvent) => {
    if (!e.clipboardData.getData('text/plain')) read(e.clipboardData.files)
  }

  const set = (id: string, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...patch } : r)))

  /** Venue typed once for a course applies to all of its classes. */
  function setVenue(key: string, venue: string) {
    setCourses((all) => all.map((c) => (courseKey(c) === key ? { ...c, venue } : c)))
    setRows((all) => all.map((r) => (r.key === key ? { ...r, room: venue } : r)))
  }

  function addClass(weekday: number) {
    setRows((all) => {
      const last = Math.max(8 * 60, ...all.filter((r) => r.weekday === weekday).map((r) => r.end))
      const start = Math.min(last === 8 * 60 ? 9 * 60 : last, 22 * 60)
      return [...all, toRow({ title: '', room: '', weekday, start, end: start + 60 })]
    })
  }

  const days = DAY_NAMES.map((_, day) => day)
  const chosenDays = days.filter((day) => rows.some((r) => r.keep && r.weekday === day))
  // Replacing touches only the days being imported; the rest of the week stays.
  const kept = replace ? data.classes.filter((c) => !chosenDays.includes(c.weekday)) : data.classes
  const replaced = data.classes.filter((c) => chosenDays.includes(c.weekday)).length

  /** Why a row cannot be added, if it cannot. */
  function problem(row: Row) {
    if (row.weekday < 0) return 'Choose which day this is.'
    if (row.end <= row.start) return 'Ends before it starts.'
    const others = [...kept, ...rows.slice(0, rows.indexOf(row)).filter((r) => r.keep)]
    const clash = others.find((c) => c.weekday === row.weekday && row.start < c.end && row.end > c.start)
    if (!clash) return ''
    const same = clash.start === row.start && clash.end === row.end && clash.title.toLowerCase() === (row.title.trim() || 'Class').toLowerCase()
    return same ? 'Already in your timetable.' : `Overlaps ${clash.title || 'a class'} at ${clock(clash.start)}.`
  }

  const chosen = rows.filter((r) => r.keep && !problem(r))
  const blocked = rows.filter((r) => r.keep && problem(r)).length

  function save() {
    const added: ClassSlot[] = chosen.map(({ title, room, weekday, start, end }) => ({ id: uid(), title: title.trim() || 'Class', room: room.trim(), weekday, start, end }))
    update((d) => {
      const stay = replace ? d.classes.filter((c) => !chosenDays.includes(c.weekday)) : d.classes
      return { ...d, classes: [...stay, ...added], cancelled: d.cancelled.filter((x) => stay.some((c) => c.id === x.classId)) }
    }, `Imported ${added.length} ${added.length === 1 ? 'class' : 'classes'}`)
    onClose()
  }

  const daySelect = (id: string, value: number, onChange: (day: number) => void, label: string) => (
    <select id={id} aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {value < 0 && <option value={-1}>Choose a day</option>}
      {DAY_NAMES.map((name, day) => (
        <option key={name} value={day}>
          {name}
        </option>
      ))}
    </select>
  )

  const card = (row: Row) => {
    const issue = row.keep ? problem(row) : ''
    const name = row.title || 'class'
    return (
      <li key={row.id} className={row.keep ? '' : 'is-past'}>
        <div className="import-head">
          <label className="check">
            <input type="checkbox" checked={row.keep} onChange={(e) => set(row.id, { keep: e.target.checked })} />
            {clock(row.start)}
          </label>
          <button type="button" className="round" aria-label={`Remove ${name} at ${clock(row.start)}`} onClick={() => setRows((all) => all.filter((r) => r.id !== row.id))}>
            <Trash2 size={18} />
          </button>
        </div>
        <Field label="Name (optional)">{(id) => <input id={id} value={row.title} placeholder="Class" onChange={(e) => set(row.id, { title: e.target.value })} />}</Field>
        <div className="pair">
          <TimeField label="Starts" value={row.start} onChange={(start) => set(row.id, { start })} />
          <TimeField label="Ends" value={row.end} onChange={(end) => set(row.id, { end })} />
          <Field label="Room (optional)">{(id) => <input id={id} value={row.room} onChange={(e) => set(row.id, { room: e.target.value })} />}</Field>
          <Field label="Day">{(id) => daySelect(id, row.weekday, (weekday) => set(row.id, { weekday }), 'Day')}</Field>
        </div>
        {issue && <p className="warn">{issue} It will be left out unless you fix it.</p>}
      </li>
    )
  }

  const section = (day: number) => {
    const list = rows.filter((r) => r.weekday === day).sort((a, b) => a.start - b.start)
    if (!list.length) return null
    const name = day < 0 ? 'Day not known' : DAY_NAMES[day]
    return (
      <section key={day} className="import-day">
        <div className="import-head">
          <h3>{name}</h3>
          <button type="button" className="btn btn-quiet" onClick={() => setRows((all) => all.filter((r) => r.weekday !== day))}>
            {day < 0 ? 'Remove these' : 'Remove day'}
          </button>
        </div>
        <ul className="plain import-rows">{list.map(card)}</ul>
        {day >= 0 && (
          <button type="button" className="open-slot" onClick={() => addClass(day)}>
            <Plus size={16} aria-hidden="true" /> Add a class on {name}
          </button>
        )}
      </section>
    )
  }

  const empty = days.filter((day) => !rows.some((r) => r.weekday === day))
  const fileInput = <input type="file" multiple accept="image/png,image/jpeg,image/webp,application/pdf" onChange={pick} />

  return (
    <Sheet title={step.name === 'review' ? 'Check what we read' : 'Import your timetable'} onClose={onClose}>
      {step.name === 'pick' && (
        <div onPaste={paste} className="import-pick">
          <label className="dropzone" onDragOver={(e) => e.preventDefault()} onDrop={drop}>
            <FileUp size={32} aria-hidden="true" />
            <strong>Choose screenshots or a PDF</strong>
            <span>Pick several at once, such as one for each day.</span>
            {fileInput}
          </label>
          <Field label="Or paste your timetable as text" hint="A registration page, a copied table, or lines like “Monday 9-10 Maths”.">
            {(id) => <textarea id={id} rows={4} value={text} onChange={(e) => setText(e.target.value)} />}
          </Field>
          <button type="button" className="btn btn-primary" disabled={!text.trim()} onClick={readText}>
            Build from pasted text
          </button>
          {step.error && (
            <p className="error" role="alert">
              {step.error}
            </p>
          )}
          <p className="hint">Files and text are read on this device and never uploaded. English text only. Nothing is added until you approve it.</p>
        </div>
      )}

      {step.name === 'reading' && (
        <div className="reading" role="status">
          <span className="spinner" aria-hidden="true" />
          <p>{step.message}</p>
        </div>
      )}

      {step.name === 'review' && (
        <>
          <p className="lede">
            Found {rows.length} {rows.length === 1 ? 'class' : 'classes'}. Reading can slip, so compare with your original. Days with nothing stay empty.
          </p>

          {sources.length > 0 && (
            <ul className="plain import-files">
              {sources.map((s, i) => {
                const mine = rows.filter((r) => r.source === s.id)
                const day = mine[0]?.weekday ?? -1
                return (
                  <li key={s.id}>
                    <span>
                      <strong>File {i + 1}</strong>
                      <br />
                      {s.note || `${s.found} found`}
                    </span>
                    {s.oneDay && mine.length > 0 ? (
                      daySelect(`day-${s.id}`, day, (weekday) => setRows((all) => combine(all.map((r) => (r.source === s.id ? { ...r, weekday } : r)))), `Day shown in file ${i + 1}`)
                    ) : (
                      <span />
                    )}
                    {s.preview ? (
                      <a href={s.preview} target="_blank" rel="noreferrer" aria-label={`Open file ${i + 1}, ${s.name}`}>
                        View
                      </a>
                    ) : (
                      <span />
                    )}
                  </li>
                )
              })}
            </ul>
          )}
          <label className="open-slot import-more">
            <Plus size={16} aria-hidden="true" /> Add more screenshots
            <input type="file" multiple accept="image/png,image/jpeg,image/webp,application/pdf" onChange={pick} />
          </label>

          {courses.length > 0 && (
            <ul className="plain import-courses">
              {courses.map((c) => (
                <li key={courseKey(c)}>
                  <span>
                    <strong>{c.title || c.code}</strong>
                    <span className="mono">{c.slots.join('+')}</span>
                  </span>
                  <input aria-label={`Venue for ${c.title}, ${c.slots.join('+')}`} placeholder="Venue (optional)" value={c.venue} onChange={(e) => setVenue(courseKey(c), e.target.value)} />
                </li>
              ))}
            </ul>
          )}
          {unread.length > 0 && (
            <p className="error" role="alert">
              No slot read for {unread.join(', ')}. Add {unread.length === 1 ? 'it' : 'them'} by hand, or paste the page text instead.
            </p>
          )}

          {untimed.length > 0 && <p className="hint">No class time is listed for {untimed.join(', ')}, so {untimed.length === 1 ? 'it is' : 'they are'} left out.</p>}

          {rows.filter((r) => r.weekday < 0).length > 1 && (
            <Field label="Put all the undated classes on">
              {(id) => daySelect(id, -1, (weekday) => setRows((all) => all.map((r) => (r.weekday < 0 ? { ...r, weekday } : r))), 'Day for all undated classes')}
            </Field>
          )}

          {[-1, ...days].map(section)}

          {empty.length > 0 && (
            <fieldset className="field">
              <legend>Add another day</legend>
              <div className="chips">
                {empty.map((day) => (
                  <button key={day} type="button" className="chip" aria-label={`Add ${DAY_NAMES[day]}`} onClick={() => addClass(day)}>
                    + {DAY_SHORT[day]}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          {replaced > 0 && (
            <label className="check">
              <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
              Replace my {replaced} current {replaced === 1 ? 'class' : 'classes'} on {chosenDays.map((d) => DAY_SHORT[d]).join(', ')}
            </label>
          )}
          {blocked > 0 && <p className="warn">{blocked} selected will be left out.</p>}
          <div className="actions">
            <button type="button" className="btn btn-primary" disabled={!chosen.length} onClick={save}>
              Add {chosen.length} {chosen.length === 1 ? 'class' : 'classes'}
            </button>
            <button type="button" className="btn" onClick={startOver}>
              Start over
            </button>
          </div>
        </>
      )}
    </Sheet>
  )
}
