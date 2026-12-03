import { useState } from 'react'
import { Burst, CATEGORIES, Empty } from '../components/ui'
import { weekStats } from '../lib/stats'
import { formatDate, span, weekdayOf, DAY_NAMES, DAY_SHORT } from '../lib/time'
import { useStore } from '../store'

export function Insights() {
  const { data, now } = useStore()
  const stats = weekStats(data, now.date)
  const [picked, setPicked] = useState(6)
  const peak = Math.max(60, ...stats.days.map((d) => d.focused))
  const day = stats.days[picked]
  const doneTasks = data.tasks.filter((t) => t.completedAt && t.completedAt >= stats.days[0].date).length

  if (!stats.focused) {
    return (
      <div className="page">
        <header className="page-head">
          <h1>Your week, honestly</h1>
        </header>
        <div className="folder">
          <Empty title="Nothing logged yet">
            <p>Finish a session or mark a block as done, and your numbers appear here.</p>
            <a className="btn btn-primary" href="#/today">
              Go to today
            </a>
          </Empty>
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1>Your week, honestly</h1>
        <p>The last seven days, counting only time you actually logged.</p>
      </header>

      <section className="headline">
        <Burst tone="butter">
          <strong>{stats.used}%</strong>
        </Burst>
        <p>
          of your open time was put to use: <b>{span(stats.focused)}</b> out of {span(stats.open)}. The rest is yours too, rest included.
        </p>
      </section>

      <section className="panel">
        <h2>Time logged per day</h2>
        <div className="bars">
          {stats.days.map((d, i) => (
            <button
              key={d.date}
              type="button"
              aria-pressed={picked === i}
              aria-label={`${DAY_NAMES[weekdayOf(d.date)]}: ${span(d.focused)}`}
              onClick={() => setPicked(i)}
            >
              <span className="bar-area">
                <span className="bar" style={{ height: `${(d.focused / peak) * 100}%` }} />
              </span>
              <span>{DAY_SHORT[weekdayOf(d.date)]}</span>
            </button>
          ))}
        </div>
        <p className="bars-caption" aria-live="polite">
          {formatDate(day.date, { weekday: 'long', day: 'numeric', month: 'short' })}: {span(day.focused)} logged of {span(day.open)} open.
        </p>
      </section>

      <section className="panel">
        <h2>Where it went</h2>
        <ul className="plain split">
          {stats.byCategory.map(([category, minutes]) => (
            <li key={category} className={`cat-${category}`}>
              <span>{CATEGORIES[category].label}</span>
              <span className="meter">
                <span style={{ width: `${(minutes / stats.byCategory[0][1]) * 100}%` }} />
              </span>
              <span className="mono">{span(minutes)}</span>
            </li>
          ))}
        </ul>
      </section>

      <dl className="figures figures-cards">
        <div>
          <dt>Days in a row</dt>
          <dd>{stats.streak}</dd>
        </div>
        <div>
          <dt>Tasks completed</dt>
          <dd>{doneTasks}</dd>
        </div>
        <div>
          <dt>Daily average</dt>
          <dd>{span(Math.round(stats.focused / 7))}</dd>
        </div>
      </dl>
    </div>
  )
}
