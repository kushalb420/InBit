import { RefreshCw, Settings2, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { AppBanner } from '../components/GetApp'
import { Quests, RewardBar } from '../components/rewards'
import { DayRibbon, Timeline } from '../components/Timeline'
import { Burst, CATEGORIES, Empty, Sprig } from '../components/ui'
import { dayFrame, isDone, loggedMinutes, remainingMinutes } from '../lib/scheduler'
import { addDays, clock, daysBetween, formatDate, relativeDay, span, weekdayOf, DAY_SHORT } from '../lib/time'
import type { Block, Task } from '../lib/types'
import { useStore } from '../store'

export function Today({
  onNow,
  onSelect,
  onBlockTime,
  onEditTask,
  onMove,
}: {
  onNow: () => void
  onSelect: (block: Block, date: string) => void
  onBlockTime: (date: string) => void
  onEditTask: (task: Task) => void
  onMove: (block: Block, date: string, from?: { x: number; y: number }) => void
}) {
  const { data, plan, now, replan } = useStore()
  const [picked, setPicked] = useState<string | null>(null)
  const date = picked && picked >= now.date && plan.days[picked] ? picked : now.date
  const isToday = date === now.date
  const blocks = plan.days[date] ?? []
  const { prefs } = data

  const sum = (kinds: Block['kind'][]) => blocks.filter((b) => kinds.includes(b.kind)).reduce((s, b) => s + b.end - b.start, 0)
  const planned = sum(['task'])
  const done = sum(['done'])
  const openAhead = dayFrame(data, date).free.reduce((s, f) => s + Math.max(0, f.end - Math.max(f.start, isToday ? now.minute : 0)), 0)
  const progress = planned + done ? Math.round((done / (planned + done)) * 100) : 0

  const classesToday = dayFrame(data, now.date).fixed.filter((b) => b.kind === 'class')
  const nextClass = classesToday.find((c) => c.end > now.minute)
  const upNext = (plan.days[now.date] ?? []).find((b) => b.kind === 'task' && b.end > now.minute)
  const missed = (plan.days[now.date] ?? []).some((b) => b.kind === 'task' && b.end <= now.minute)
  const dayOver = isToday && !upNext && now.minute >= prefs.dayEnd - 30

  const open = data.tasks.filter((t) => !isDone(data, t) && !t.repeat.length)
  const dueSoon = open
    .filter((t) => t.deadline && daysBetween(now.date, t.deadline.date) <= 4)
    .sort((a, b) => a.deadline!.date.localeCompare(b.deadline!.date) || a.deadline!.minute - b.deadline!.minute)

  const hour = Math.floor(now.minute / 60) % 24
  const greeting = hour < 5 ? 'Up late' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const strip = Array.from({ length: 7 }, (_, i) => addDays(now.date, i))

  return (
    <div className="today">
      <header className="hero">
        <div className="hero-top">
          <p className="wordmark">InBit</p>
          <a className="round" href="#/settings" aria-label="Settings">
            <Settings2 size={20} />
          </a>
        </div>
        <div className="hero-main">
          <div>
            <h1>
              {greeting}
              {prefs.name ? `, ${prefs.name}` : ''}
            </h1>
            <p className="hero-sub">
              {openAhead ? `${span(openAhead)} of open time ${isToday ? 'left today' : relativeDay(date, now.date) === 'tomorrow' ? 'tomorrow' : 'that day'}.` : 'No open time left today.'}
            </p>
          </div>
          <Burst tone="pink">
            <strong>{formatDate(date, { day: 'numeric' })}</strong>
            <span>{formatDate(date, { month: 'short' })}</span>
          </Burst>
        </div>
      </header>

      <AppBanner />

      <RewardBar />

      <nav className="strip" aria-label="Choose a day">
        {strip.map((d) => (
          <button key={d} type="button" aria-pressed={d === date} onClick={() => setPicked(d)}>
            <span>{DAY_SHORT[weekdayOf(d)]}</span>
            <strong>{formatDate(d, { day: 'numeric' })}</strong>
          </button>
        ))}
      </nav>

      <div className="columns">
        <div className="side">
          <section className="nowcard">
            <Sprig className="nowcard-sprig" />
            {upNext ? (
              <>
                <p className="mono">
                  {upNext.start <= now.minute ? `Until ${clock(upNext.end)}` : `At ${clock(upNext.start)}`}
                </p>
                <h2>{upNext.title}</h2>
                <p>
                  {CATEGORIES[upNext.category!].label}, {span(upNext.end - upNext.start)}
                </p>
              </>
            ) : (
              <>
                <h2>{dayOver ? 'That’s a wrap' : 'Nothing queued'}</h2>
                <p>{dayOver ? 'Tomorrow is already planned.' : 'Add a task and it will land in your next gap.'}</p>
              </>
            )}
            <button type="button" className="btn btn-dark" onClick={onNow}>
              <Sparkles size={18} aria-hidden="true" /> What should I do now?
            </button>
            {dayOver && (
              <button type="button" className="btn" onClick={() => setPicked(addDays(now.date, 1))}>
                See tomorrow
              </button>
            )}
          </section>

          <Quests />

          <section className="panel classes">
            <h2>Classes today</h2>
            {classesToday.length ? (
              <ul className="plain">
                {classesToday.map((c) => (
                  <li key={c.id} className={c.end <= now.minute ? 'is-past' : ''}>
                    <span className="mono">{clock(c.start)}</span>
                    <span>
                      <strong>{c.title}</strong>
                      <small>{c.detail}</small>
                    </span>
                    {c.id === nextClass?.id && <span className="tag">{c.start <= now.minute ? 'on now' : 'next'}</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hint">No classes. The whole day is open.</p>
            )}
          </section>

          <section className="panel progress">
            <h2>Daily progress</h2>
            <div className="meter" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Planned time completed">
              <span style={{ width: `${progress}%` }} />
            </div>
            <dl className="figures">
              <div>
                <dt>{isToday ? 'Done' : 'Logged'}</dt>
                <dd>{span(done)}</dd>
              </div>
              <div>
                <dt>Still planned</dt>
                <dd>{span(planned)}</dd>
              </div>
              <div>
                <dt>Tasks open</dt>
                <dd>{open.length}</dd>
              </div>
            </dl>
          </section>

          <section className="panel due">
            <h2>Due soon</h2>
            {dueSoon.length ? (
              <ul className="plain">
                {dueSoon.map((t) => {
                  const short = plan.shortfalls.find((s) => s.taskId === t.id)
                  const late = t.deadline!.date < now.date || (t.deadline!.date === now.date && t.deadline!.minute <= now.minute)
                  return (
                    <li key={t.id}>
                      <button type="button" className="due-row" onClick={() => onEditTask(t)}>
                        <span>
                          <strong>{t.title}</strong>
                          <small>
                            {span(remainingMinutes(data, t))} left{loggedMinutes(data, t.id) ? `, ${span(loggedMinutes(data, t.id))} done` : ''}
                          </small>
                        </span>
                        <span className={`tag ${late || short ? 'tag-warn' : ''}`}>{late ? 'overdue' : relativeDay(t.deadline!.date, now.date)}</span>
                      </button>
                      {short && <p className="warn">{span(short.minutes)} won’t fit before the deadline. Shorten it, or free up time.</p>}
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="hint">Nothing due in the next four days.</p>
            )}
          </section>
        </div>

        <section className="day" aria-labelledby="day-title">
          <div className="folder-tab">
            <h2 id="day-title">{isToday ? 'Today’s plan' : formatDate(date, { weekday: 'long' })}</h2>
          </div>
          <div className="folder">
            <DayRibbon blocks={blocks} from={prefs.dayStart} to={prefs.dayEnd} nowMinute={isToday ? now.minute : undefined} />
            <div className="day-tools">
              {isToday && (
                <button type="button" className="chip" onClick={replan}>
                  <RefreshCw size={14} aria-hidden="true" /> Replan from now
                </button>
              )}
              <button type="button" className="chip" onClick={() => onBlockTime(date)}>
                Something came up
              </button>
            </div>
            {isToday && missed && <p className="warn">Some sessions slipped past. Replan to move them into later gaps.</p>}
            {blocks.length ? (
              <Timeline blocks={blocks} nowMinute={isToday ? now.minute : undefined} onSelect={(b) => onSelect(b, date)} onMove={(b, from) => onMove(b, date, from)} />
            ) : (
              <Empty title="A blank page">
                <p>{dayOver ? 'Today has no time left. Pick another day above.' : 'Add classes and tasks to fill this day.'}</p>
              </Empty>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
