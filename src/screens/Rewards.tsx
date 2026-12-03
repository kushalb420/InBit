import { X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Quests } from '../components/rewards'
import { Burst, Field } from '../components/ui'
import { POINTS, rewards } from '../lib/rewards'
import { uid } from '../lib/time'
import type { Treat } from '../lib/types'
import { useStore } from '../store'

export function Rewards() {
  const { data, now, update } = useStore()
  const r = rewards(data, now.date)
  const [title, setTitle] = useState('')
  const [cost, setCost] = useState(200)
  const [error, setError] = useState('')
  const collected = r.stickers.filter((s) => s.earned).length

  function add(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return setError('Name the treat first.')
    if (!(cost >= 10)) return setError('Price it at 10 points or more.')
    update((d) => ({ ...d, treats: [...d.treats, { id: uid(), title: title.trim(), cost }] }), 'Treat added')
    setTitle('')
    setError('')
  }

  const claim = (treat: Treat) =>
    update((d) => ({ ...d, redeemed: [...d.redeemed, { ...treat, id: uid(), date: now.date }] }), `Enjoy it: ${treat.title}`)

  return (
    <div className="page">
      <header className="page-head">
        <h1>Your rewards</h1>
        <p>Every filled gap earns something.</p>
      </header>

      <section className="level-card">
        <Burst tone="pink">
          <span>level</span>
          <strong>{r.level}</strong>
        </Burst>
        <h2>{r.levelName}</h2>
        <div className="meter" role="progressbar" aria-label="Progress to next level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(r.levelProgress * 100)}>
          <span style={{ width: `${r.levelProgress * 100}%` }} />
        </div>
        <p>{r.nextName ? `${r.toNext} points until ${r.nextName}` : 'Top level reached'}</p>
        <p className="hint">
          1 point per minute logged, {POINTS.finishTask} per finished task, {POINTS.beatDeadline} extra for beating a deadline, {POINTS.dailyGoal} for your daily goal.
        </p>
      </section>

      <Quests />

      <section className="panel">
        <h2>
          Sticker book, {collected} of {r.stickers.length}
        </h2>
        <ul className="stickers">
          {r.stickers.map((s) => (
            <li key={s.id} className={s.earned ? 'is-earned' : ''}>
              <Burst tone={s.tone}>
                <strong>{s.earned ? '★' : `${s.have}/${s.need}`}</strong>
              </Burst>
              <strong>{s.title}</strong>
              <small>{s.how}</small>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <h2>Treat yourself</h2>
        <p className="hint">You set the prizes. You have {r.balance} points to spend.</p>
        <ul className="plain treats">
          {data.treats.map((t) => (
            <li key={t.id}>
              <span>
                <strong>{t.title}</strong>
                <small>
                  {t.cost} points{r.balance < t.cost ? `, ${t.cost - r.balance} to go` : ''}
                </small>
              </span>
              <button type="button" className="btn btn-primary" disabled={r.balance < t.cost} onClick={() => claim(t)}>
                Claim
              </button>
              <button
                type="button"
                className="round"
                aria-label={`Remove ${t.title}`}
                onClick={() => update((d) => ({ ...d, treats: d.treats.filter((x) => x.id !== t.id) }), 'Treat removed')}
              >
                <X size={18} />
              </button>
            </li>
          ))}
        </ul>
        <form className="treat-form" onSubmit={add} noValidate>
          <Field label="New treat">{(id) => <input id={id} value={title} placeholder="e.g. New pen" onChange={(e) => setTitle(e.target.value)} />}</Field>
          <Field label="Points">{(id) => <input id={id} type="number" min={10} step={10} value={cost || ''} onChange={(e) => setCost(Number(e.target.value))} />}</Field>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn">
            Add treat
          </button>
        </form>
        {data.redeemed.length > 0 && (
          <p className="hint">
            Claimed so far: {data.redeemed.length}. Latest: {data.redeemed[data.redeemed.length - 1].title}.
          </p>
        )}
      </section>
    </div>
  )
}
