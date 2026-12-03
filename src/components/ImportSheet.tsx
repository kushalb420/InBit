import { FileUp, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react'
import { courseKey, coursesFromText, coursesFromWords, isSlotGrid, toDrafts, type CourseList } from '../lib/ffcs'
import { clock, uid, DAY_NAMES } from '../lib/time'
import { parseTimetable, type Draft } from '../lib/timetable'
import type { ClassSlot } from '../lib/types'
import { useStore } from '../store'
import { Field, Sheet, TimeField } from './ui'

interface Row extends Draft {
  id: string
  keep: boolean
  /** Which course this class came from, for course lists. */
  key?: string
}

type Step = { name: 'pick'; error?: string } | { name: 'reading'; message: string } | { name: 'review' }

export function ImportSheet({ onClose }: { onClose: () => void }) {
  const { data, update } = useStore()
  const [step, setStep] = useState<Step>({ name: 'pick' })
  const [rows, setRows] = useState<Row[]>([])
  const [replace, setReplace] = useState(false)
  const [preview, setPreview] = useState('')
  const [list, setList] = useState<CourseList | null>(null)
  const [text, setText] = useState('')
  const run = useRef(0)

  useEffect(
    () => () => {
      // Ignore a read that finishes after the sheet has closed.
      run.current++
    },
    [],
  )
  useEffect(() => () => URL.revokeObjectURL(preview), [preview])

  function review(drafts: Draft[], courses: CourseList | null) {
    setList(courses)
    setRows(drafts.map((d) => ({ ...d, id: uid(), keep: true })))
    setStep({ name: 'review' })
  }

  function readText() {
    const found = coursesFromText(text)
    if (!found.courses.length) {
      return setStep({
        name: 'pick',
        error: 'No courses with slots found. Copy the whole registration table, including course codes, slots and venues.',
      })
    }
    setPreview('')
    review(toDrafts(found.courses), found)
  }

  async function read(file: File | undefined) {
    if (!file) return
    const mine = ++run.current
    const show = (message: string) => mine === run.current && setStep({ name: 'reading', message })
    show('Opening your file')
    try {
      const { readWords, isPdf } = await import('../lib/readFile')
      const pages = await readWords(file, show)
      if (mine !== run.current) return
      // A course list with slot codes comes first; otherwise read it as a timetable.
      const courses = coursesFromWords(pages)
      if (!courses.courses.length && isSlotGrid(pages)) {
        return setStep({
          name: 'pick',
          error: 'This is the slot grid, which does not say which courses are yours. InBit already knows the grid: import or paste your registered course list instead.',
        })
      }
      const found = courses.courses.length ? toDrafts(courses.courses) : parseTimetable(pages)
      if (!found.length) {
        return setStep({
          name: 'pick',
          error: 'No classes found. Use a sharp, straight image that shows the day names and times, or add classes by hand.',
        })
      }
      setPreview(isPdf(file) ? '' : URL.createObjectURL(file))
      review(found, courses.courses.length ? courses : null)
    } catch (error) {
      if (mine !== run.current) return
      console.error(error)
      const known = error instanceof Error && /^(That file|Choose a)/.test(error.message)
      setStep({ name: 'pick', error: known ? (error as Error).message : 'That file could not be read. Try a screenshot or another export of it.' })
    }
  }

  const drop = (e: DragEvent) => {
    e.preventDefault()
    read(e.dataTransfer.files[0])
  }
  const paste = (e: ClipboardEvent) => read(e.clipboardData.files[0])

  const set = (id: string, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...patch } : r)))

  /** Venue typed once for a course applies to all of its classes. */
  function setVenue(key: string, venue: string) {
    setList((l) => l && { ...l, courses: l.courses.map((c) => (courseKey(c) === key ? { ...c, venue } : c)) })
    setRows((all) => all.map((r) => (r.key === key ? { ...r, room: venue } : r)))
  }

  /** Why a row cannot be added, if it cannot. */
  function problem(row: Row) {
    if (!row.title.trim()) return 'Needs a name.'
    if (row.end <= row.start) return 'Ends before it starts.'
    const others = [...(replace ? [] : data.classes), ...rows.slice(0, rows.indexOf(row)).filter((r) => r.keep)]
    const clash = others.find((c) => c.weekday === row.weekday && row.start < c.end && row.end > c.start)
    return clash ? `Overlaps ${clash.title} at ${clock(clash.start)}.` : ''
  }

  const chosen = rows.filter((r) => r.keep && !problem(r))
  const blocked = rows.filter((r) => r.keep && problem(r)).length

  function save() {
    const added: ClassSlot[] = chosen.map(({ title, room, weekday, start, end }) => ({ id: uid(), title: title.trim(), room: room.trim(), weekday, start, end }))
    update(
      (d) => ({ ...d, classes: [...(replace ? [] : d.classes), ...added], cancelled: replace ? [] : d.cancelled }),
      `Imported ${added.length} ${added.length === 1 ? 'class' : 'classes'}`,
    )
    onClose()
  }

  return (
    <Sheet title={step.name === 'review' ? 'Check what we read' : 'Import your timetable'} onClose={onClose}>
      {step.name === 'pick' && (
        <div onPaste={paste} className="import-pick">
          <label className="dropzone" onDragOver={(e) => e.preventDefault()} onDrop={drop}>
            <FileUp size={32} aria-hidden="true" />
            <strong>Choose a screenshot or PDF</strong>
            <span>You can also drop it here or paste it.</span>
            <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={(e) => read(e.target.files?.[0])} />
          </label>
          <Field label="Or paste your registration page" hint="On the course page, select everything, copy, and paste here.">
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
            {list ? `Found ${list.courses.length} ${list.courses.length === 1 ? 'course' : 'courses'}, making ${rows.length} classes a week.` : `Found ${rows.length} ${rows.length === 1 ? 'class' : 'classes'}.`} Reading can
            slip, so compare with your original.
          </p>
          {list && (
            <ul className="plain import-courses">
              {list.courses.map((c) => (
                <li key={courseKey(c)}>
                  <span>
                    <strong>{c.title || c.code}</strong>
                    <span className="mono">{c.slots.join('+')}</span>
                  </span>
                  <input
                    aria-label={`Venue for ${c.title}, ${c.slots.join('+')}`}
                    placeholder="Venue?"
                    value={c.venue}
                    onChange={(e) => setVenue(courseKey(c), e.target.value)}
                  />
                </li>
              ))}
            </ul>
          )}
          {list && list.unread.length > 0 && (
            <p className="error" role="alert">
              No slot read for {list.unread.join(', ')}. Add {list.unread.length === 1 ? 'it' : 'them'} by hand, or paste the page text instead.
            </p>
          )}
          {preview && (
            <details>
              <summary>Show the original</summary>
              <img className="import-preview" src={preview} alt="The timetable you imported" />
            </details>
          )}
          <ul className="plain import-rows">
            {rows.map((row, i) => {
              const issue = row.keep ? problem(row) : ''
              return (
                <li key={row.id} className={row.keep ? '' : 'is-past'}>
                  <div className="import-head">
                    <label className="check">
                      <input type="checkbox" checked={row.keep} onChange={(e) => set(row.id, { keep: e.target.checked })} />
                      Class {i + 1}
                    </label>
                    <button type="button" className="round" aria-label={`Remove class ${i + 1}`} onClick={() => setRows(rows.filter((r) => r.id !== row.id))}>
                      <Trash2 size={18} />
                    </button>
                  </div>
                  <Field label="Name">{(id) => <input id={id} value={row.title} onChange={(e) => set(row.id, { title: e.target.value })} />}</Field>
                  <div className="pair">
                    <Field label="Day">
                      {(id) => (
                        <select id={id} value={row.weekday} onChange={(e) => set(row.id, { weekday: Number(e.target.value) })}>
                          {DAY_NAMES.map((name, day) => (
                            <option key={name} value={day}>
                              {name}
                            </option>
                          ))}
                        </select>
                      )}
                    </Field>
                    <Field label="Room">{(id) => <input id={id} value={row.room} onChange={(e) => set(row.id, { room: e.target.value })} />}</Field>
                    <TimeField label="Starts" value={row.start} onChange={(start) => set(row.id, { start })} />
                    <TimeField label="Ends" value={row.end} onChange={(end) => set(row.id, { end })} />
                  </div>
                  {issue && <p className="warn">{issue} It will be left out unless you fix it.</p>}
                </li>
              )
            })}
          </ul>
          {data.classes.length > 0 && (
            <label className="check">
              <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
              Replace my current {data.classes.length} classes
            </label>
          )}
          {blocked > 0 && <p className="warn">{blocked} selected will be left out.</p>}
          <div className="actions">
            <button type="button" className="btn btn-primary" disabled={!chosen.length} onClick={save}>
              Add {chosen.length} {chosen.length === 1 ? 'class' : 'classes'}
            </button>
            <button type="button" className="btn" onClick={() => setStep({ name: 'pick' })}>
              Try another file
            </button>
          </div>
        </>
      )}
    </Sheet>
  )
}
