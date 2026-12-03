import { useEffect, useState } from 'react'
import { unpin } from '../lib/moves'
import { NOT_TODAY, recommend } from '../lib/scheduler'
import { clock, span } from '../lib/time'
import type { Block } from '../lib/types'
import { useStore } from '../store'
import { CATEGORIES, Empty, Sheet } from './ui'

export function NowSheet({ onClose, onAddTask }: { onClose: () => void; onAddTask: () => void }) {
  const { data, now, startFocus, update } = useStore()
  const [index, setIndex] = useState(0)
  const rec = recommend(data, now)
  const pick = rec.picks.length ? rec.picks[index % rec.picks.length] : undefined

  const context =
    rec.state === 'class' || rec.state === 'busy'
      ? `You're in ${rec.current!.title} until ${clock(rec.current!.end)}.${rec.window ? ` Next, you have ${span(rec.window)} from ${clock(rec.start)}.` : ''}`
      : rec.state === 'open'
        ? rec.start > now.minute
          ? `Your next gap starts at ${clock(rec.start)} and lasts ${span(rec.window)}.`
          : `You have ${span(rec.window)}${rec.nextFixed ? ` before ${rec.nextFixed.title}` : ' left in this gap'}.`
        : 'There is no usable time left today.'

  return (
    <Sheet title="What should I do now?" onClose={onClose}>
      <p className="lede">{context}</p>
      {pick && !!rec.breather && <p className="hint">You’ve just been working. Take {span(rec.breather)} to rest before you start.</p>}
      {pick ? (
        <>
          <article className={`pick cat-${pick.task.category}`}>
            <p className="pick-kind">
              {CATEGORIES[pick.task.category].label}, {span(pick.minutes)}
            </p>
            <h3>{pick.task.title}</h3>
            <ul>
              {pick.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </article>
          <div className="actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!!data.focus}
              onClick={() => {
                startFocus(pick.task.id, pick.minutes)
                onClose()
              }}
            >
              {data.focus ? 'A session is already running' : 'Start session'}
            </button>
            {rec.picks.length > 1 && (
              <button type="button" className="btn" onClick={() => setIndex(index + 1)}>
                Show another
              </button>
            )}
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => {
                update(
                  (d) => ({
                    ...d,
                    snoozes: [...d.snoozes.filter((s) => !(s.taskId === pick.task.id && s.date === now.date)), { taskId: pick.task.id, date: now.date, until: NOT_TODAY }],
                  }),
                  `${pick.task.title} is off today's plan`,
                )
                setIndex(0)
              }}
            >
              Not today
            </button>
          </div>
        </>
      ) : (
        <Empty title={rec.window ? 'Nothing fits this gap' : 'Rest counts too'}>
          <p>{rec.window ? 'Add a shorter task, or enjoy the breather.' : 'Your plan picks up again tomorrow.'}</p>
          <button type="button" className="btn" onClick={onAddTask}>
            Add a task
          </button>
        </Empty>
      )}
    </Sheet>
  )
}

export function BlockSheet({
  block,
  date,
  onClose,
  onEditTask,
  onBlockTime,
  onAddTask,
  onMove,
}: {
  block: Block
  date: string
  onClose: () => void
  onEditTask: (taskId: string) => void
  onBlockTime: (start: number, end: number) => void
  onAddTask: () => void
  onMove: () => void
}) {
  const { data, now, update, startFocus, logBlock } = useStore()
  const isToday = date === now.date
  const task = data.tasks.find((t) => t.id === block.taskId)
  const act = (fn: () => void) => () => {
    fn()
    onClose()
  }
  const snooze = (until: number, message: string) =>
    act(() =>
      update(
        (d) => ({
          ...d,
          snoozes: [...d.snoozes.filter((s) => !(s.taskId === block.taskId && s.date === date)), { taskId: block.taskId!, date, until }],
        }),
        message,
      ),
    )

  return (
    <Sheet title={block.title} onClose={onClose}>
      <p className="lede mono">
        {clock(block.start)}–{clock(block.end)}, {span(block.end - block.start)}
        {block.detail ? `, ${block.detail}` : ''}
      </p>
      <div className="actions actions-stack">
        {block.kind === 'task' && task && (
          <>
            {isToday && (
              <>
                <button type="button" className="btn btn-primary" disabled={!!data.focus} onClick={act(() => startFocus(task.id, block.end - block.start))}>
                  {data.focus ? 'A session is already running' : 'Start session'}
                </button>
                <button type="button" className="btn" onClick={act(() => logBlock(block))}>
                  I already did this
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={snooze(Math.max(block.start, now.minute) + 60, 'Pushed back by an hour or more')}
                >
                  Do it later today
                </button>
              </>
            )}
            {date >= now.date && (
              <button type="button" className="btn" onClick={act(onMove)}>
                Move to another gap
              </button>
            )}
            {block.pinned && (
              <button
                type="button"
                className="btn"
                onClick={act(() => update((d) => ({ ...d, pins: unpin(d.pins, task.id, date) }), `InBit will pick the time for ${task.title}`))}
              >
                Let InBit pick the time
              </button>
            )}
            <button type="button" className="btn" onClick={snooze(NOT_TODAY, 'Moved to another day')}>
              Move off this day
            </button>
            <button type="button" className="btn btn-quiet" onClick={act(() => onEditTask(task.id))}>
              Edit task
            </button>
          </>
        )}
        {block.kind === 'class' && (
          <button
            type="button"
            className="btn"
            onClick={act(() => update((d) => ({ ...d, cancelled: [...d.cancelled, { classId: block.classId!, date }] }), 'Class cancelled for this day. That time is yours now.'))}
          >
            This class is cancelled
          </button>
        )}
        {block.kind === 'busy' && (
          <button type="button" className="btn" onClick={act(() => update((d) => ({ ...d, events: d.events.filter((e) => e.id !== block.eventId) }), 'Block removed'))}>
            Remove this block
          </button>
        )}
        {block.kind === 'done' && (
          <button type="button" className="btn" onClick={act(() => update((d) => ({ ...d, logs: d.logs.filter((l) => `l-${l.id}` !== block.id) }), 'Session removed from your log'))}>
            Remove from log
          </button>
        )}
        {block.kind === 'free' && (
          <>
            <button type="button" className="btn btn-primary" onClick={act(onAddTask)}>
              Add a task
            </button>
            <button type="button" className="btn" onClick={act(() => onBlockTime(block.start, block.end))}>
              Block out this time
            </button>
          </>
        )}
        {block.kind === 'meal' && <p className="hint">Change meal times in Settings.</p>}
      </div>
    </Sheet>
  )
}

export function FocusBar() {
  const { data, finishFocus, update } = useStore()
  const [, tick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => tick((t) => t + 1), 1000)
    return () => clearInterval(id)
  }, [])

  const { focus } = data
  if (!focus) return null
  const task = data.tasks.find((t) => t.id === focus.taskId)
  const seconds = Math.max(0, Math.floor((Date.now() - focus.startedAt) / 1000))
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0')
  const ss = String(seconds % 60).padStart(2, '0')

  return (
    <section className="focus" aria-label="Session in progress">
      <div className="focus-fill" style={{ width: `${Math.min(100, (seconds / (focus.planned * 60)) * 100)}%` }} />
      <div className="focus-text">
        <strong>{task?.title ?? 'Session'}</strong>
        <span className="mono">
          {mm}:{ss} of {focus.planned} min
        </span>
      </div>
      <button type="button" className="btn btn-primary" onClick={finishFocus}>
        Finish
      </button>
      <button type="button" className="btn btn-quiet" onClick={() => update((d) => ({ ...d, focus: undefined }), 'Session discarded')}>
        Discard
      </button>
    </section>
  )
}
