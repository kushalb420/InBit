import { useState, type FormEvent } from 'react'
import { addDays, clock, intoDay, span, uid } from '../lib/time'
import type { BusyEvent, Category, ClassSlot, Preferred, Priority, Task } from '../lib/types'
import { useStore } from '../store'
import { CATEGORIES, Choice, Field, Sheet, TimeField, WeekdayPicker } from './ui'

const upsert = <T extends { id: string }>(list: T[], item: T) =>
  list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item]

export function TaskForm({ task, onClose }: { task?: Task; onClose: () => void }) {
  const { update, now } = useStore()
  const [draft, setDraft] = useState<Task>(
    task ?? { id: uid(), title: '', category: 'assignment', duration: 60, priority: 2, preferred: 'any', splittable: true, repeat: [] },
  )
  const [repeats, setRepeats] = useState(!!task?.repeat.length)
  const [error, setError] = useState('')
  const set = (patch: Partial<Task>) => setDraft((d) => ({ ...d, ...patch }))

  function save(e: FormEvent) {
    e.preventDefault()
    if (!draft.title.trim()) return setError('Give the task a name so you can spot it in your day.')
    if (!(draft.duration >= 5)) return setError('Set a duration of at least 5 minutes.')
    if (repeats && !draft.repeat.length) return setError('Pick at least one day for this to repeat on.')
    const saved: Task = {
      ...draft,
      title: draft.title.trim(),
      repeat: repeats ? draft.repeat : [],
      deadline: repeats ? undefined : draft.deadline,
      completedAt: undefined,
    }
    update((d) => ({ ...d, tasks: upsert(d.tasks, saved) }), task ? 'Task saved' : `Added ${saved.title}`)
    onClose()
  }

  return (
    <Sheet title={task ? 'Edit task' : 'New task'} onClose={onClose}>
      <form onSubmit={save} noValidate>
        <Field label="What is it?">
          {(id) => <input id={id} value={draft.title} placeholder="e.g. Physics lab report" onChange={(e) => set({ title: e.target.value })} />}
        </Field>
        <Choice<Category>
          label="Type"
          value={draft.category}
          options={Object.entries(CATEGORIES).map(([value, c]) => ({ value: value as Category, label: c.label }))}
          onChange={(category) => set({ category })}
        />
        <Field label={repeats ? 'Minutes each day' : 'Minutes of work in total'} hint={draft.duration >= 5 ? span(draft.duration) : undefined}>
          {(id) => (
            <input id={id} type="number" inputMode="numeric" min={5} max={6000} step={5} value={draft.duration || ''} onChange={(e) => set({ duration: Number(e.target.value) })} />
          )}
        </Field>
        <Choice<Priority>
          label="Priority"
          value={draft.priority}
          options={[
            { value: 1, label: 'Low' },
            { value: 2, label: 'Medium' },
            { value: 3, label: 'High' },
          ]}
          onChange={(priority) => set({ priority })}
        />
        <Choice<Preferred>
          label="Best time of day"
          value={draft.preferred}
          options={[
            { value: 'any', label: 'Any' },
            { value: 'morning', label: 'Morning' },
            { value: 'afternoon', label: 'Afternoon' },
            { value: 'evening', label: 'Evening' },
          ]}
          onChange={(preferred) => set({ preferred })}
        />
        <label className="check">
          <input type="checkbox" checked={repeats} onChange={(e) => setRepeats(e.target.checked)} />
          Repeats every week
        </label>
        {repeats ? (
          <WeekdayPicker label="On these days" value={draft.repeat} onChange={(repeat) => set({ repeat })} />
        ) : (
          <>
            <label className="check">
              <input
                type="checkbox"
                checked={!!draft.deadline}
                onChange={(e) => set({ deadline: e.target.checked ? { date: addDays(now.date, 3), minute: 23 * 60 + 59 } : undefined })}
              />
              Has a deadline
            </label>
            {draft.deadline && (
              <div className="pair">
                <Field label="Due date">
                  {(id) => (
                    <input id={id} type="date" value={draft.deadline!.date} onChange={(e) => e.target.value && set({ deadline: { ...draft.deadline!, date: e.target.value } })} />
                  )}
                </Field>
                <TimeField label="Due time" value={draft.deadline.minute} onChange={(minute) => set({ deadline: { ...draft.deadline!, minute } })} />
              </div>
            )}
          </>
        )}
        <label className="check">
          <input type="checkbox" checked={draft.splittable} onChange={(e) => set({ splittable: e.target.checked })} />
          Can be split across several gaps
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button className="btn btn-primary" type="submit">
            {task ? 'Save task' : 'Add task'}
          </button>
          {task && (
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => {
                update((d) => ({ ...d, tasks: d.tasks.filter((t) => t.id !== task.id) }), `Deleted ${task.title}`)
                onClose()
              }}
            >
              Delete task
            </button>
          )}
        </div>
      </form>
    </Sheet>
  )
}

export function ClassForm({ slot, weekday, onClose }: { slot?: ClassSlot; weekday: number; onClose: () => void }) {
  const { data, update } = useStore()
  const [draft, setDraft] = useState<ClassSlot>(slot ?? { id: uid(), title: '', room: '', weekday, start: 9 * 60, end: 10 * 60 })
  const [days, setDays] = useState<number[]>([slot?.weekday ?? weekday])
  const [error, setError] = useState('')
  const set = (patch: Partial<ClassSlot>) => setDraft((d) => ({ ...d, ...patch }))

  function save(e: FormEvent) {
    e.preventDefault()
    if (draft.end <= draft.start) return setError('The end time needs to be after the start time.')
    if (!days.length) return setError('Pick at least one day.')
    const clash = data.classes.find((c) => c.id !== draft.id && days.includes(c.weekday) && draft.start < c.end && draft.end > c.start)
    if (clash) return setError(`That overlaps ${clash.title} (${clock(clash.start)}–${clock(clash.end)}). Change the time or day.`)
    // Editing keeps the original id on the first day; extra days become copies.
    const title = draft.title.trim() || 'Class'
    const saved = days.map((day, i) => ({ ...draft, title, weekday: day, id: i ? uid() : draft.id }))
    update((d) => ({ ...d, classes: saved.reduce(upsert, d.classes) }), slot ? 'Class saved' : `Added ${title}`)
    onClose()
  }

  return (
    <Sheet title={slot ? 'Edit class' : 'New class'} onClose={onClose}>
      <form onSubmit={save} noValidate>
        <Field label="Class name (optional)">{(id) => <input id={id} value={draft.title} onChange={(e) => set({ title: e.target.value })} />}</Field>
        <Field label="Room (optional)">{(id) => <input id={id} value={draft.room} onChange={(e) => set({ room: e.target.value })} />}</Field>
        <WeekdayPicker label="Days" value={days} onChange={setDays} />
        <div className="pair">
          <TimeField label="Starts" value={draft.start} onChange={(start) => set({ start })} />
          <TimeField label="Ends" value={draft.end} onChange={(end) => set({ end })} />
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button className="btn btn-primary" type="submit">
            {slot ? 'Save class' : 'Add class'}
          </button>
          {slot && (
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => {
                update((d) => ({ ...d, classes: d.classes.filter((c) => c.id !== slot.id) }), `Removed ${slot.title}`)
                onClose()
              }}
            >
              Delete class
            </button>
          )}
        </div>
      </form>
    </Sheet>
  )
}

export function EventForm({ date, start, end, onClose }: { date: string; start: number; end: number; onClose: () => void }) {
  const { data, update } = useStore()
  const { dayEnd } = data.prefs
  // The pickers work in clock times; save() puts late-night ones on the right day.
  const [draft, setDraft] = useState<BusyEvent>({ id: uid(), title: '', date, start: start % 1440, end: end % 1440 })
  const [error, setError] = useState('')
  const set = (patch: Partial<BusyEvent>) => setDraft((d) => ({ ...d, ...patch }))

  function save(e: FormEvent) {
    e.preventDefault()
    const from = intoDay(draft.start, dayEnd)
    let to = intoDay(draft.end, dayEnd)
    if (to <= from && (draft.end === 0 || draft.end + 1440 <= dayEnd)) to = draft.end + 1440
    if (to <= from) return setError('The end time needs to be after the start time.')
    update((d) => ({ ...d, events: [...d.events, { ...draft, start: from, end: to, title: draft.title.trim() || 'Busy' }] }), 'Time blocked. Your plan has moved around it.')
    onClose()
  }

  return (
    <Sheet title="Block out time" onClose={onClose}>
      <form onSubmit={save} noValidate>
        <Field label="What came up?">{(id) => <input id={id} value={draft.title} placeholder="e.g. Club meeting" onChange={(e) => set({ title: e.target.value })} />}</Field>
        <Field label="Date">{(id) => <input id={id} type="date" value={draft.date} onChange={(e) => e.target.value && set({ date: e.target.value })} />}</Field>
        <div className="pair">
          <TimeField label="From" value={draft.start} onChange={(v) => set({ start: v })} />
          <TimeField label="Until" value={draft.end} onChange={(v) => set({ end: v })} />
        </div>
        {dayEnd > 1440 && <p className="hint">Times after midnight belong to the night of this date.</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button className="btn btn-primary" type="submit">
            Block this time
          </button>
        </div>
      </form>
    </Sheet>
  )
}
