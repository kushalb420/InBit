export type Category = 'assignment' | 'study' | 'project' | 'gym' | 'personal'
export type Preferred = 'any' | 'morning' | 'afternoon' | 'evening'
export type Priority = 1 | 2 | 3

/** Times are minutes since midnight. Dates are local "YYYY-MM-DD". Weekday 0 = Monday. */
export interface ClassSlot {
  id: string
  title: string
  room: string
  weekday: number
  start: number
  end: number
}

export interface Task {
  id: string
  title: string
  category: Category
  /** Total effort. For repeating activities, the length of one session. */
  duration: number
  priority: Priority
  deadline?: { date: string; minute: number }
  preferred: Preferred
  splittable: boolean
  /** Weekdays this activity repeats on. Empty means a one-off task. */
  repeat: number[]
  completedAt?: string
}

/** A one-off commitment that blocks time (club meeting, doctor visit...). */
export interface BusyEvent {
  id: string
  title: string
  date: string
  start: number
  end: number
}

/** Time actually spent on a task. */
export interface Log {
  id: string
  taskId: string
  title: string
  category: Category
  date: string
  start: number
  minutes: number
}

export interface Preferences {
  name: string
  dayStart: number
  /** Past 1440 when the day runs beyond midnight. */
  dayEnd: number
  breakfastStart: number
  breakfastLength: number
  lunchStart: number
  lunchLength: number
  dinnerStart: number
  dinnerLength: number
  /** Time kept clear before and after each class. */
  buffer: number
  /** Let InBit stretch and shrink that time, and learn how long you take. */
  autoBuffer: boolean
  minBlock: number
  maxBlock: number
  breakLength: number
  /** A longer rest, taken after about `stretch` minutes of work. */
  longBreak: number
  stretch: number
  /** Minutes of logged time that make a good day. */
  dailyGoal: number
  /** Show times as 1:00 PM instead of 13:00. */
  hour12: boolean
}

export interface Treat {
  id: string
  title: string
  cost: number
}

export interface Snooze {
  taskId: string
  date: string
  /** Not before this minute. 2880 means "not today". */
  until: number
}

/** A session the student placed by hand. The planner works around it. */
export interface Pin {
  taskId: string
  date: string
  start: number
  minutes: number
}

export interface Focus {
  taskId: string
  date: string
  start: number
  startedAt: number
  planned: number
}

export interface AppData {
  version: 1
  onboarded: boolean
  prefs: Preferences
  classes: ClassSlot[]
  tasks: Task[]
  events: BusyEvent[]
  logs: Log[]
  snoozes: Snooze[]
  cancelled: { classId: string; date: string }[]
  pins?: Pin[]
  /** Minutes taken to start working after recent classes. */
  settle?: number[]
  focus?: Focus
  treats: Treat[]
  redeemed: (Treat & { date: string })[]
}

export interface Now {
  date: string
  minute: number
}

export type BlockKind = 'class' | 'busy' | 'meal' | 'break' | 'task' | 'done' | 'free'

export interface Block {
  id: string
  kind: BlockKind
  title: string
  start: number
  end: number
  category?: Category
  taskId?: string
  classId?: string
  eventId?: string
  detail?: string
  pinned?: boolean
}
