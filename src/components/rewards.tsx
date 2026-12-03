import { Check, Flame } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { rewards, type Rewards, type Tone } from '../lib/rewards'
import { useStore } from '../store'
import { Burst, Sheet } from './ui'

export function RewardBar() {
  const { data, now } = useStore()
  const r = rewards(data, now.date)
  const percent = Math.min(100, Math.round((r.todayMinutes / r.goal) * 100))
  return (
    <a className="rewardbar" href="#/progress">
      <span className="ring" style={{ '--p': percent } as CSSProperties}>
        <span>{percent}%</span>
      </span>
      <span className="rewardbar-text">
        <strong>
          {r.levelName}, {r.balance} points
        </strong>
        <span className="meter">
          <span style={{ width: `${r.levelProgress * 100}%` }} />
        </span>
        <small>{r.goalMet ? 'Daily goal reached' : `${r.goal - r.todayMinutes} min to today’s goal`}</small>
      </span>
      <span className="flame">
        <strong>
          <Flame size={18} aria-hidden="true" />
          {r.streak}
        </strong>
        day streak
      </span>
    </a>
  )
}

export function Quests() {
  const { data, now } = useStore()
  const { quests } = rewards(data, now.date)
  return (
    <section className="panel quests">
      <h2>Today’s quests</h2>
      <ul className="plain">
        {quests.map((q) => {
          const done = q.have >= q.need
          return (
            <li key={q.id} className={`quest ${done ? 'is-earned' : ''}`}>
              <span className="quest-mark">{done && <Check size={15} aria-hidden="true" />}</span>
              <span>{q.title}</span>
              <span className="mono">{done ? 'done' : `${q.have}/${q.need}`}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

interface Moment {
  tone: Tone
  badge: string
  title: string
  text: string
}

function milestones(before: Rewards, after: Rewards): Moment[] {
  const found: Moment[] = []
  if (after.level > before.level) {
    found.push({ tone: 'butter', badge: `Lv ${after.level}`, title: `You’re now ${after.levelName}`, text: `${after.earned} points earned so far.` })
  }
  for (const sticker of after.stickers) {
    if (sticker.earned && !before.stickers.find((s) => s.id === sticker.id)?.earned) {
      found.push({ tone: sticker.tone, badge: 'new', title: sticker.title, text: `Sticker collected: ${sticker.how.toLowerCase()}.` })
    }
  }
  if (after.goalMet && !before.goalMet) {
    found.push({ tone: 'pink', badge: 'goal', title: 'Daily goal reached', text: `${after.todayMinutes} minutes well spent today.` })
  }
  return found
}

/** Watches for newly earned points and milestones and celebrates them. */
export function Celebration() {
  const { data, now } = useStore()
  const current = rewards(data, now.date)
  const previous = useRef({ rewards: current, data, date: now.date })
  const [queue, setQueue] = useState<Moment[]>([])
  const [gain, setGain] = useState(0)

  useEffect(() => {
    const last = previous.current
    previous.current = { rewards: current, data, date: now.date }
    // Only react to the student's own actions, not to loading or a new day.
    if (last.data === data || last.date !== now.date || !last.data.onboarded) return
    // Changing the daily goal is a setting, not an achievement.
    if (last.data.prefs !== data.prefs) return
    const diff = current.earned - last.rewards.earned
    if (diff > 0) {
      setGain(diff)
      setQueue((q) => [...q, ...milestones(last.rewards, current)])
    } else if (diff < 0) {
      setGain(0)
      setQueue([])
    }
  }, [data, now.date])

  useEffect(() => {
    if (!gain) return
    const id = setTimeout(() => setGain(0), 2400)
    return () => clearTimeout(id)
  }, [gain])

  const moment = queue[0]
  const next = () => setQueue((q) => q.slice(1))
  const colours = ['var(--pink)', 'var(--butter)', 'var(--sage)', 'var(--lavender)', 'var(--forest)']

  return (
    <>
      <div role="status">{gain > 0 && <p className="points-pop">+{gain} points</p>}</div>
      {moment && (
        <Sheet title="Nice work" onClose={next}>
          <div className="party" key={moment.title}>
            <div className="confetti" aria-hidden="true">
              {Array.from({ length: 28 }, (_, i) => (
                <i key={i} style={{ left: `${(i * 37) % 100}%`, background: colours[i % colours.length], animationDelay: `${(i % 7) * 90}ms` }} />
              ))}
            </div>
            <Burst tone={moment.tone}>
              <strong>{moment.badge}</strong>
            </Burst>
            <h3>{moment.title}</h3>
            <p>{moment.text}</p>
          </div>
          <button type="button" className="btn btn-dark" onClick={next}>
            {queue.length > 1 ? 'Show next reward' : 'Keep going'}
          </button>
        </Sheet>
      )}
    </>
  )
}
