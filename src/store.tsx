import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { emptyData } from './data/sample'
import { SETTLE_KEPT, settleSample } from './lib/buffers'
import { consumePin } from './lib/moves'
import { buildPlan, type Plan } from './lib/scheduler'
import { logicalNow, setHour12, toDateKey, uid } from './lib/time'
import type { AppData, Block, Focus, Now } from './lib/types'

// Keeps the app's earlier name so that data already saved is still found.
const KEY = 'gapwise:v1'

function load(): AppData {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as AppData
      if (parsed.version === 1) {
        const base = emptyData()
        const prefs = { ...base.prefs, ...parsed.prefs }
        // Data from before long breaks still holds the old, shorter default.
        if (parsed.prefs.longBreak === undefined && prefs.breakLength === 10) prefs.breakLength = base.prefs.breakLength
        return { ...base, ...parsed, prefs }
      }
    }
  } catch {
    // Unreadable storage: start fresh rather than crash.
  }
  return emptyData()
}

/** In development, ?at=10:15 or ?on=2026-12-02 previews another moment. */
function readNow(dayEnd: number): Now {
  const d = new Date()
  const now = { date: toDateKey(d), minute: d.getHours() * 60 + d.getMinutes() }
  if (import.meta.env.DEV) {
    const query = new URLSearchParams(location.search)
    const at = query.get('at')?.match(/^(\d{1,2}):(\d{2})$/)
    if (at) now.minute = Number(at[1]) * 60 + Number(at[2])
    now.date = query.get('on') ?? now.date
  }
  return logicalNow(now.date, now.minute, dayEnd)
}

interface Toast {
  message: string
  undo?: AppData
}

interface Store {
  data: AppData
  now: Now
  plan: Plan
  toast: Toast | null
  /** Apply a change. A message shows a confirmation with undo. */
  update: (change: (data: AppData) => AppData, message?: string) => void
  notify: (message: string) => void
  dismissToast: () => void
  undo: () => void
  replan: () => void
  startFocus: (taskId: string, minutes: number) => void
  finishFocus: () => void
  logBlock: (block: Block) => void
}

const Context = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState(load)
  const [now, setNow] = useState(() => readNow(data.prefs.dayEnd))
  const [tick, setTick] = useState(0)
  const [toast, setToast] = useState<Toast | null>(null)
  const dataRef = useRef(data)
  dataRef.current = data
  // Set during render so every child formats with the current choice.
  setHour12(data.prefs.hour12)

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(data))
    } catch {
      setToast({ message: 'This browser is blocking storage, so changes will not be kept.' })
    }
  }, [data])

  useEffect(() => {
    const refresh = () => setNow(readNow(dataRef.current.prefs.dayEnd))
    const id = setInterval(refresh, 20_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(null), 6000)
    return () => clearTimeout(id)
  }, [toast])

  // The plan is anchored to the moment of the last change, so blocks do not
  // slide around while the clock ticks. A new day or "replan" re-anchors it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plan = useMemo(() => buildPlan(data, readNow(data.prefs.dayEnd)), [data.settle, data.tasks, data.classes, data.events, data.logs, data.snoozes, data.cancelled, data.pins, data.prefs, now.date, tick])

  const update = useCallback<Store['update']>((change, message) => {
    const previous = dataRef.current
    const next = change(previous)
    dataRef.current = next
    setData(next)
    setNow(readNow(next.prefs.dayEnd))
    setToast(message ? { message, undo: previous } : null)
  }, [])

  const notify = useCallback((message: string) => setToast({ message }), [])

  const startFocus = useCallback(
    (taskId: string, minutes: number) => {
      const at = readNow(dataRef.current.prefs.dayEnd)
      const focus: Focus = { taskId, date: at.date, start: at.minute, startedAt: Date.now(), planned: minutes }
      update((d) => ({ ...d, focus }))
    },
    [update],
  )

  const finishFocus = useCallback(() => {
    const { focus, tasks } = dataRef.current
    if (!focus) return
    const task = tasks.find((t) => t.id === focus.taskId)
    const minutes = Math.min(Math.round((Date.now() - focus.startedAt) / 60_000), 600)
    if (!task || minutes < 1) {
      update((d) => ({ ...d, focus: undefined }))
      notify('Under a minute, so nothing was logged.')
      return
    }
    const settled = minutes >= 5 ? settleSample(dataRef.current, focus) : null
    update(
      (d) => ({
        ...d,
        focus: undefined,
        settle: settled === null ? d.settle : [...(d.settle ?? []), settled].slice(-SETTLE_KEPT),
        pins: consumePin(d.pins, task.id, focus.date, focus.start, focus.start + focus.planned),
        logs: [...d.logs, { id: uid(), taskId: task.id, title: task.title, category: task.category, date: focus.date, start: focus.start, minutes }],
      }),
      `Logged ${minutes} min of ${task.title}`,
    )
  }, [update, notify])

  const logBlock = useCallback(
    (block: Block) => {
      const task = dataRef.current.tasks.find((t) => t.id === block.taskId)
      if (!task) return
      const at = readNow(dataRef.current.prefs.dayEnd)
      const minutes = block.end - block.start
      // A block already under way keeps its planned start; a future one ends now.
      const start = block.start <= at.minute ? block.start : Math.max(0, at.minute - minutes)
      update(
        (d) => ({
          ...d,
          pins: consumePin(d.pins, task.id, at.date, block.start, block.end),
          logs: [...d.logs, { id: uid(), taskId: task.id, title: task.title, category: task.category, date: at.date, start, minutes }],
        }),
        `Done: ${task.title}`,
      )
    },
    [update],
  )

  const value: Store = {
    data,
    now,
    plan,
    toast,
    update,
    notify,
    dismissToast: () => setToast(null),
    undo: () => {
      if (toast?.undo) {
        dataRef.current = toast.undo
        setData(toast.undo)
        setNow(readNow(toast.undo.prefs.dayEnd))
      }
      setToast(null)
    },
    replan: () => {
      setNow(readNow(dataRef.current.prefs.dayEnd))
      setTick((t) => t + 1)
      notify('Replanned from now')
    },
    startFocus,
    finishFocus,
    logBlock,
  }

  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useStore() {
  const store = useContext(Context)
  if (!store) throw new Error('useStore must be used inside StoreProvider')
  return store
}
