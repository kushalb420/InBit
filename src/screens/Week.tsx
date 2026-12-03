import { FileUp, Plus } from 'lucide-react'
import { useState } from 'react'
import { ImportSheet } from '../components/ImportSheet'
import { ClassForm } from '../components/forms'
import { clock, span, weekdayOf, DAY_NAMES, DAY_SHORT } from '../lib/time'
import type { ClassSlot } from '../lib/types'
import { useStore } from '../store'

export function Week() {
  const { data, now, update } = useStore()
  const [editing, setEditing] = useState<{ slot?: ClassSlot; weekday: number } | null>(null)
  const [importing, setImporting] = useState(false)
  const today = weekdayOf(now.date)
  // Weekend columns appear only if something is on them.
  const lastDay = Math.max(4, ...data.classes.map((c) => c.weekday))
  const [selected, setSelected] = useState(today)

  return (
    <div className="page page-wide">
      <header className="page-head">
        <h1>Timetable</h1>
        <p>The fixed part of your week. Everything else flows around it.</p>
        <button type="button" className="btn btn-dark import-open" onClick={() => setImporting(true)}>
          <FileUp size={18} aria-hidden="true" /> Import from screenshots or PDF
        </button>
      </header>

      <div className="tabs week-tabs" role="group" aria-label="Choose a weekday">
        {DAY_SHORT.map((d, i) => (
          <button key={d} type="button" aria-pressed={selected === i} onClick={() => setSelected(i)}>
            {d}
          </button>
        ))}
      </div>

      <div className="folder week">
        {DAY_NAMES.map((name, weekday) => {
          const classes = data.classes.filter((c) => c.weekday === weekday).sort((a, b) => a.start - b.start)
          return (
            <section key={name} className={`weekday ${selected === weekday ? 'is-selected' : ''} ${weekday > lastDay ? 'is-spare' : ''}`}>
              <h2>
                {name}
                {weekday === today && <span className="tag">today</span>}
              </h2>
              <ul className="plain">
                {classes.map((c, i) => {
                  const gap = i ? c.start - classes[i - 1].end : 0
                  return (
                    <li key={c.id}>
                      {gap >= data.prefs.minBlock && <p className="week-gap">{span(gap)} gap</p>}
                      <button type="button" className="card card-class" onClick={() => setEditing({ slot: c, weekday })}>
                        <span className="card-text">
                          <span className="card-title">{c.title}</span>
                          <span className="card-meta mono">
                            {clock(c.start)}–{clock(c.end)}
                          </span>
                          <span className="card-meta">{c.room}</span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              {!classes.length && <p className="hint">No classes.</p>}
              <button type="button" className="open-slot" onClick={() => setEditing({ weekday })}>
                <Plus size={16} aria-hidden="true" /> Add class
              </button>
              {classes.length > 0 && (
                <button
                  type="button"
                  className="btn btn-quiet"
                  onClick={() => update((d) => ({ ...d, classes: d.classes.filter((c) => c.weekday !== weekday) }), `Cleared ${name}`)}
                >
                  Clear {name}
                </button>
              )}
            </section>
          )
        })}
      </div>

      {importing && <ImportSheet onClose={() => setImporting(false)} />}
      {editing && <ClassForm slot={editing.slot} weekday={editing.weekday} onClose={() => setEditing(null)} />}
    </div>
  )
}
