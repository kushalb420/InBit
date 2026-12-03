import { CalendarDays, House, ListChecks, Plus, Trophy, Users } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { MoveTray, type Moving } from './components/MoveTray'
import { Celebration } from './components/rewards'
import { EventForm, TaskForm } from './components/forms'
import { BlockSheet, FocusBar, NowSheet } from './components/sheets'
import { Friends } from './screens/Friends'
import { Progress } from './screens/Progress'
import { Settings } from './screens/Settings'
import { Tasks } from './screens/Tasks'
import { Today } from './screens/Today'
import { Week } from './screens/Week'
import { Welcome } from './screens/Welcome'
import type { Block, Task } from './lib/types'
import { useStore } from './store'

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

const LINKS = [
  { route: 'today', label: 'Today', icon: House },
  { route: 'tasks', label: 'Tasks', icon: ListChecks },
  { route: 'week', label: 'Week', icon: CalendarDays },
  { route: 'friends', label: 'Friends', icon: Users },
  { route: 'progress', label: 'Progress', icon: Trophy },
]

type Overlay =
  | { type: 'now' }
  | { type: 'task'; task?: Task }
  | { type: 'block'; block: Block; date: string }
  | { type: 'event'; date: string; start: number; end: number }

export function App() {
  const { data, now, toast, undo, dismissToast } = useStore()
  const path = useSyncExternalStore(subscribe, () => location.hash.replace('#/', '') || 'today')
  // Rewards and Insights are now one page; their old addresses still open the right half.
  const week = path === 'progress/week' || path === 'insights'
  const route = week || path === 'rewards' ? 'progress' : path
  const [overlay, setOverlay] = useState<Overlay | null>(null)
  const [moving, setMoving] = useState<Moving | null>(null)
  const close = () => setOverlay(null)
  const addTask = () => setOverlay({ type: 'task' })

  useEffect(() => {
    window.scrollTo(0, 0)
    setMoving(null)
  }, [route])

  if (!data.onboarded) return <Welcome />

  const blockTime = (date: string, start?: number, end?: number) => {
    const from = start ?? Math.min(data.prefs.dayEnd - 60, date === now.date ? Math.ceil(now.minute / 30) * 30 : 12 * 60)
    setOverlay({ type: 'event', date, start: from, end: end ?? from + 60 })
  }

  const link = ({ route: to, label, icon: Icon }: (typeof LINKS)[number]) => (
    <a key={to} href={`#/${to}`} aria-current={route === to ? 'page' : undefined}>
      <Icon size={22} aria-hidden="true" />
      <span>{label}</span>
    </a>
  )

  return (
    <div className="app">
      <main>
        {route === 'tasks' ? (
          <Tasks onEdit={(task) => setOverlay({ type: 'task', task })} onAdd={addTask} />
        ) : route === 'week' ? (
          <Week />
        ) : route === 'friends' ? (
          <Friends />
        ) : route === 'progress' ? (
          <Progress week={week} />
        ) : route === 'settings' ? (
          <Settings />
        ) : (
          <Today
            onNow={() => setOverlay({ type: 'now' })}
            onSelect={(block, date) => setOverlay({ type: 'block', block, date })}
            onBlockTime={(date) => blockTime(date)}
            onEditTask={(task) => setOverlay({ type: 'task', task })}
            onMove={(block, date, from) => setMoving({ block, date, from })}
          />
        )}
      </main>

      <FocusBar />

      <nav className="dock" aria-label="Main">
        {LINKS.map(link)}
        <button type="button" className="dock-add" onClick={addTask} aria-label="Add a task">
          <Plus size={26} />
        </button>
      </nav>

      {moving && <MoveTray key={`${moving.date}-${moving.block.id}`} moving={moving} onClose={() => setMoving(null)} />}

      <Celebration />

      <div className="toast-region" role="status">
        {toast && (
          <div className="toast">
            <span>{toast.message}</span>
            {toast.undo && (
              <button type="button" onClick={undo}>
                Undo
              </button>
            )}
            <button type="button" onClick={dismissToast}>
              Dismiss
            </button>
          </div>
        )}
      </div>

      {overlay?.type === 'now' && <NowSheet onClose={close} onAddTask={addTask} />}
      {overlay?.type === 'task' && <TaskForm task={overlay.task} onClose={close} />}
      {overlay?.type === 'event' && <EventForm date={overlay.date} start={overlay.start} end={overlay.end} onClose={close} />}
      {overlay?.type === 'block' && (
        <BlockSheet
          block={overlay.block}
          date={overlay.date}
          onClose={() => setOverlay((o) => (o?.type === 'block' ? null : o))}
          onEditTask={(id) => setOverlay({ type: 'task', task: data.tasks.find((t) => t.id === id) })}
          onBlockTime={(start, end) => blockTime(overlay.date, start, end)}
          onAddTask={addTask}
          onMove={() => setMoving({ block: overlay.block, date: overlay.date })}
        />
      )}
    </div>
  )
}
