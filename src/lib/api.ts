import { addDays } from './time'
import type { AppData, Block } from './types'
import type { Plan } from './scheduler'

export interface Person {
  id: number
  username: string
  name: string
}

export interface Sharing {
  timetable: boolean
  gaps: boolean
}

export interface Friend extends Person {
  updated: number | null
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

export interface FriendDetail extends Person {
  updated: number | null
  allowed: Sharing
  /** null means this friend has not shown it to you. */
  timetable: SharedClass[] | null
  gaps: SharedGap[] | null
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

/** True on a files-only host, where there is no server for friends to share through. */
export const NO_SERVER = import.meta.env.VITE_NO_SERVER === 'true'

export async function api<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let response: Response
  let result: { error?: string }
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: method === 'GET' ? undefined : { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    })
    result = await response.json()
  } catch {
    throw new ApiError('Can’t reach the InBit server. Check that it is running, then try again.', 0)
  }
  if (!response.ok) throw new ApiError(result.error ?? 'That did not work. Try again.', response.status)
  return result as T
}

/**
 * What gets uploaded for friends. Anything no friend is allowed to see is left
 * out entirely, so it never leaves this device.
 */
export function buildSnapshot(data: AppData, plan: Plan, today: string, friends: Friend[]) {
  const timetable: SharedClass[] = friends.some((f) => f.iShare.timetable)
    ? data.classes.map(({ title, room, weekday, start, end }) => ({ title, room, weekday, start, end }))
    : []

  const gaps: SharedGap[] = friends.some((f) => f.iShare.gaps)
    ? Array.from({ length: 7 }, (_, i) => addDays(today, i)).flatMap((date) =>
        (plan.days[date] ?? [])
          .filter((b): b is Block & { kind: 'task' | 'free' } => b.kind === 'task' || b.kind === 'free')
          .map((b) => ({ date, start: b.start, end: b.end, kind: b.kind, title: b.kind === 'task' ? b.title : '' })),
      )
    : []

  return { timetable, gaps }
}
