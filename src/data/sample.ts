import { addDays, weekdayOf } from '../lib/time'
import type { AppData, Category, Log, Task } from '../lib/types'

const at = (h: number, m = 0) => h * 60 + m

export const emptyData = (): AppData => ({
  version: 1,
  onboarded: false,
  prefs: {
    name: '',
    dayStart: at(8),
    dayEnd: at(22, 30),
    breakfastStart: at(8),
    breakfastLength: 30,
    lunchStart: at(13),
    lunchLength: 45,
    dinnerStart: at(20),
    dinnerLength: 45,
    buffer: 10,
    autoBuffer: true,
    minBlock: 25,
    maxBlock: 60,
    breakLength: 15,
    longBreak: 30,
    stretch: 120,
    dailyGoal: 90,
    hour12: false,
  },
  classes: [],
  tasks: [],
  events: [],
  logs: [],
  snoozes: [],
  cancelled: [],
  treats: [
    { id: 'r1', title: 'One episode, guilt free', cost: 150 },
    { id: 'r2', title: 'Fancy coffee', cost: 300 },
    { id: 'r3', title: 'An evening completely off', cost: 700 },
  ],
  redeemed: [],
})

/** A believable week, dated relative to today so it always looks current. */
export function sampleData(today: string): AppData {
  const data = emptyData()

  const timetable: [string, string, number, number, number][] = [
    ['Data Structures', 'LH 204', 0, 9, 10],
    ['Linear Algebra', 'Room 112', 0, 11, 12],
    ['Operating Systems', 'LH 101', 0, 14, 15],
    ['Database Systems', 'LH 204', 1, 10, 11],
    ['Technical Writing', 'Room 7', 1, 15, 16],
    ['Data Structures', 'LH 204', 2, 9, 10],
    ['Operating Systems', 'LH 101', 2, 11, 12],
    ['DS Lab', 'Lab 3', 2, 14, 16],
    ['Linear Algebra', 'Room 112', 3, 9, 10],
    ['Database Systems', 'LH 204', 3, 12, 13],
    ['Operating Systems', 'LH 101', 4, 10, 11],
    ['DBMS Lab', 'Lab 1', 4, 14, 16],
  ]
  data.classes = timetable.map(([title, room, weekday, from, to], i) => ({
    id: `c${i}`,
    title,
    room,
    weekday,
    start: at(from),
    end: at(to),
  }))

  const make = (id: string, title: string, category: Category, duration: number, over: Partial<Task> = {}): Task => ({
    id,
    title,
    category,
    duration,
    priority: 2,
    preferred: 'any',
    splittable: true,
    repeat: [],
    ...over,
  })
  const due = (days: number) => ({ date: addDays(today, days), minute: at(23, 59) })

  data.tasks = [
    make('t1', 'OS scheduling assignment', 'assignment', 150, { priority: 3, deadline: due(1) }),
    make('t2', 'Revise AVL trees', 'study', 90, { deadline: due(3) }),
    make('t3', 'DBMS ER diagram', 'assignment', 75, { deadline: due(4) }),
    make('t4', 'Portfolio website', 'project', 240, { priority: 1, preferred: 'afternoon' }),
    make('t5', 'Gym', 'gym', 60, { preferred: 'evening', splittable: false, repeat: [0, 2, 4, 5] }),
    make('t6', 'Read a few pages', 'personal', 25, { priority: 1, preferred: 'evening', splittable: false, repeat: [0, 1, 2, 3, 4, 5, 6] }),
    make('t7', 'Linear algebra problem set', 'assignment', 100, { priority: 3, deadline: due(6) }),
  ]

  const history: [number, string, Category, number, number][] = [
    [-6, 'Lab report', 'assignment', 15, 80],
    [-5, 'Gym', 'gym', 18, 60],
    [-5, 'Revise graphs', 'study', 11, 50],
    [-4, 'Portfolio website', 'project', 16, 90],
    [-3, 'Read a few pages', 'personal', 21, 25],
    [-2, 'OS notes', 'study', 12, 55],
    [-2, 'Gym', 'gym', 18, 60],
    [-1, 'Lab report', 'assignment', 10, 60],
    [-1, 'Revise graphs', 'study', 17, 45],
  ]
  data.logs = history.map(([offset, title, category, hour, minutes], i): Log => ({
    id: `h${i}`,
    taskId: `past-${i}`,
    title,
    category,
    date: addDays(today, offset),
    start: at(hour),
    minutes,
  }))

  const saturday = addDays(today, (5 - weekdayOf(today) + 7) % 7)
  data.events = [{ id: 'e1', title: 'Photography club', date: saturday, start: at(11), end: at(12, 30) }]

  return { ...data, onboarded: true }
}
