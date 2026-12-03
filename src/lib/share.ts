import type { Plan } from './scheduler'
import { addDays } from './time'
import type { AppData, Block } from './types'

export interface Person {
  id: string
  username: string
  name: string
}

export interface Sharing {
  timetable: boolean
  gaps: boolean
}

export interface Friend extends Person {
  iShare: Sharing
  theyShare: Sharing
}

export interface FriendLists {
  friends: Friend[]
  incoming: Person[]
  outgoing: Person[]
}

export interface SharedClass {
  title: string
  room: string
  weekday: number
  start: number
  end: number
}

export interface SharedGap {
  date: string
  start: number
  end: number
  kind: 'task' | 'free'
  title: string
}

export interface FriendDetail {
  updated: number | null
  allowed: Sharing
  /** null means this friend has not shown it to you, or has nothing saved yet. */
  timetable: SharedClass[] | null
  gaps: SharedGap[] | null
}

export interface Snapshot {
  timetable: SharedClass[]
  gaps: SharedGap[]
}

/**
 * What gets uploaded for friends. Anything no friend is allowed to see is left
 * out entirely, so it never leaves this device.
 */
export function buildSnapshot(data: AppData, plan: Plan, today: string, friends: Friend[]): Snapshot {
  const timetable: SharedClass[] = friends.some((f) => f.iShare.timetable)
    ? data.classes.slice(0, 200).map(({ title, room, weekday, start, end }) => ({ title, room, weekday, start, end }))
    : []

  const gaps: SharedGap[] = friends.some((f) => f.iShare.gaps)
    ? Array.from({ length: 7 }, (_, i) => addDays(today, i))
        .flatMap((date) =>
          (plan.days[date] ?? [])
            .filter((b): b is Block & { kind: 'task' | 'free' } => b.kind === 'task' || b.kind === 'free')
            .map((b) => ({ date, start: b.start, end: b.end, kind: b.kind, title: b.kind === 'task' ? b.title : '' })),
        )
        .slice(0, 400)
    : []

  return { timetable, gaps }
}
