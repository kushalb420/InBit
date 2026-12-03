import { Check } from 'lucide-react'
import { useState } from 'react'
import { CATEGORIES, Empty } from '../components/ui'
import { isDone, loggedMinutes, remainingMinutes, sessionLeft } from '../lib/scheduler'
import { clock, relativeDay, span, uid, DAY_SHORT } from '../lib/time'
import type { Task } from '../lib/types'
import { useStore } from '../store'

export function Tasks({ onEdit, onAdd }: { onEdit: (task: Task) => void; onAdd: () => void }) {
  const { data, now, plan, update } = useStore()
  const [view, setView] = useState<'open' | 'routines' | 'done'>('open')

  const lists = {
    open: data.tasks
      .filter((t) => !t.repeat.length && !isDone(data, t))
      .sort((a, b) => (a.deadline?.date ?? '9999').localeCompare(b.deadline?.date ?? '9999') || b.priority - a.priority),
    routines: data.tasks.filter((t) => t.repeat.length),
    done: data.tasks.filter((t) => !t.repeat.length && isDone(data, t)),
  }

  function nextSlot(task: Task) {
    for (const [date, blocks] of Object.entries(plan.days)) {
      const block = blocks.find((b) => b.kind === 'task' && b.taskId === task.id && (date > now.date || b.end > now.minute))
      if (block) return `Planned ${relativeDay(date, now.date)} at ${clock(block.start)}`
    }
    return 'Not placed in the next two weeks'
  }

  function toggle(task: Task) {
    if (task.repeat.length) {
      const left = sessionLeft(data, task, now.date)
      if (!left) {
        update((d) => ({ ...d, logs: d.logs.filter((l) => !(l.taskId === task.id && l.date === now.date)) }), `Unticked ${task.title}`)
      } else {
        const start = Math.max(0, now.minute - left)
        update(
          (d) => ({ ...d, logs: [...d.logs, { id: uid(), taskId: task.id, title: task.title, category: task.category, date: now.date, start, minutes: left }] }),
          `Done today: ${task.title}`,
        )
      }
      return
    }
    const finished = isDone(data, task)
    update(
      (d) => ({
        ...d,
        tasks: d.tasks.map((t) => (t.id === task.id ? { ...t, completedAt: finished ? undefined : now.date } : t)),
        // Reopening a task finished through logged time needs that time removed.
        logs: finished && !task.completedAt ? d.logs.filter((l) => l.taskId !== task.id) : d.logs,
      }),
      finished ? `Reopened ${task.title}` : `Completed ${task.title}`,
    )
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1>Your list</h1>
        <p>Add it once. InBit finds the time.</p>
      </header>

      <div className="tabs" role="group" aria-label="Filter tasks">
        {(['open', 'routines', 'done'] as const).map((key) => (
          <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}>
            {key === 'open' ? 'To do' : key === 'routines' ? 'Routines' : 'Done'} ({lists[key].length})
          </button>
        ))}
      </div>

      <div className="folder">
        {lists[view].length ? (
          <ul className="tasklist">
            {lists[view].map((task) => {
              const ticked = task.repeat.length ? !sessionLeft(data, task, now.date) : isDone(data, task)
              const done = loggedMinutes(data, task.id)
              const Icon = CATEGORIES[task.category].icon
              return (
                <li key={task.id} className={`task cat-${task.category}`}>
                  <button
                    type="button"
                    className="tick"
                    aria-pressed={ticked}
                    aria-label={task.repeat.length ? `Done today: ${task.title}` : `Completed: ${task.title}`}
                    onClick={() => toggle(task)}
                  >
                    {ticked && <Check size={18} />}
                  </button>
                  <button type="button" className="task-body" onClick={() => onEdit(task)}>
                    <strong>{task.title}</strong>
                    <span className="task-meta">
                      <Icon size={14} aria-hidden="true" />
                      {task.repeat.length
                        ? `${span(task.duration)}, ${task.repeat.length === 7 ? 'every day' : task.repeat.map((d) => DAY_SHORT[d]).join(' ')}`
                        : view === 'done'
                          ? `${span(task.duration)} task`
                          : `${span(remainingMinutes(data, task))} left`}
                      {task.deadline && view !== 'done' ? `, due ${relativeDay(task.deadline.date, now.date)}` : ''}
                      {task.priority === 3 ? ', high priority' : ''}
                      {task.repeat.length && !ticked && loggedMinutes(data, task.id, now.date)
                        ? `, ${span(sessionLeft(data, task, now.date))} left today`
                        : ''}
                    </span>
                    {view === 'open' && <span className="task-slot">{nextSlot(task)}</span>}
                    {view === 'open' && done > 0 && (
                      <span className="meter">
                        <span style={{ width: `${Math.min(100, (done / task.duration) * 100)}%` }} />
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <Empty title={view === 'done' ? 'Nothing finished yet' : view === 'routines' ? 'No routines yet' : 'All clear'}>
            <p>
              {view === 'done'
                ? 'Tick a task off and it will collect here.'
                : view === 'routines'
                  ? 'Gym, reading or practice: set the days and they place themselves.'
                  : 'Add an assignment or a goal and it will land in a gap.'}
            </p>
            {view !== 'done' && (
              <button type="button" className="btn btn-primary" onClick={onAdd}>
                Add a task
              </button>
            )}
          </Empty>
        )}
      </div>
    </div>
  )
}
