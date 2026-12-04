import { useState, type FormEvent } from 'react'
import { GetApp } from '../components/GetApp'
import { Version } from '../components/UpdateBanner'
import { Choice, Field, Sheet, TimeField } from '../components/ui'
import { emptyData } from '../data/sample'
import { learnedSettle, SETTLE_NEEDED } from '../lib/buffers'
import { endAfter, span } from '../lib/time'
import type { Preferences } from '../lib/types'
import { useSocial } from '../social'
import { useStore } from '../store'

export function Settings() {
  const { data, update } = useStore()
  const { me, signOut } = useSocial()
  const [draft, setDraft] = useState<Preferences>(data.prefs)
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const set = (patch: Partial<Preferences>) => setDraft((d) => ({ ...d, ...patch }))
  const learned = learnedSettle(data)
  const samples = data.settle?.length ?? 0

  function save(e: FormEvent) {
    e.preventDefault()
    if (draft.dayEnd - draft.dayStart < 120) return setError('Leave at least two hours between the start and end of your day.')
    if (draft.dayEnd - draft.dayStart >= 1440) return setError('Make the day end before it starts again.')
    if (draft.minBlock < 10) return setError('The shortest session needs to be 10 minutes or more.')
    if (draft.maxBlock < draft.minBlock * 2) return setError('Make the longest session at least twice the shortest one.')
    if (draft.longBreak < draft.breakLength) return setError('Make the long break at least as long as the short one.')
    if (draft.stretch < draft.minBlock * 2) return setError('Set the long break to come after at least two short sessions of work.')
    if (draft.dailyGoal < 10) return setError('Set a daily goal of at least 10 minutes.')
    setError('')
    update((d) => ({ ...d, prefs: draft }), 'Settings saved and plan rebuilt')
  }

  const minutes = (key: 'buffer' | 'minBlock' | 'maxBlock' | 'breakLength' | 'longBreak' | 'stretch' | 'breakfastLength' | 'lunchLength' | 'dinnerLength' | 'dailyGoal', label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      {(id) => <input id={id} type="number" inputMode="numeric" min={0} max={240} step={5} value={draft[key]} onChange={(e) => set({ [key]: Number(e.target.value) })} />}
    </Field>
  )

  return (
    <div className="page">
      <header className="page-head">
        <h1>How you like your days</h1>
      </header>
      <form className="folder" onSubmit={save} noValidate>
        <Field label="Your first name">{(id) => <input id={id} value={draft.name} autoComplete="given-name" onChange={(e) => set({ name: e.target.value })} />}</Field>
        <Choice<'12' | '24'>
          label="Clock"
          value={data.prefs.hour12 ? '12' : '24'}
          options={[
            { value: '12', label: '12-hour (1:00 PM)' },
            { value: '24', label: '24-hour (13:00)' },
          ]}
          onChange={(choice) => {
            // Applies at once; other unsaved fields stay in the draft.
            const hour12 = choice === '12'
            set({ hour12 })
            update((d) => ({ ...d, prefs: { ...d.prefs, hour12 } }))
          }}
        />
        <TimeField label="Day starts" value={draft.dayStart} onChange={(dayStart) => set({ dayStart, dayEnd: endAfter(dayStart, draft.dayEnd) })} />
        <TimeField
          label="Day ends"
          value={draft.dayEnd}
          after={draft.dayStart}
          hint="It can run past midnight, right up to when the next day starts."
          onChange={(dayEnd) => set({ dayEnd })}
        />
        <div className="pair">
          <TimeField label="Breakfast around" value={draft.breakfastStart} onChange={(breakfastStart) => set({ breakfastStart })} />
          {minutes('breakfastLength', 'Breakfast minutes', '0 to skip')}
        </div>
        <div className="pair">
          <TimeField label="Lunch around" value={draft.lunchStart} onChange={(lunchStart) => set({ lunchStart })} />
          {minutes('lunchLength', 'Lunch minutes')}
        </div>
        <div className="pair">
          <TimeField label="Dinner around" value={draft.dinnerStart} onChange={(dinnerStart) => set({ dinnerStart })} />
          {minutes('dinnerLength', 'Dinner minutes')}
        </div>
        <div className="pair">
          {minutes('minBlock', 'Shortest session (min)')}
          {minutes('maxBlock', 'Longest session (min)')}
        </div>
        <div className="pair">
          {minutes('breakLength', 'Short break (min)', 'After every session')}
          {minutes('longBreak', 'Long break (min)')}
        </div>
        <div className="pair">
          {minutes('stretch', 'Long break after (min)', 'Of back-to-back work')}
          {minutes('buffer', 'Around classes (min)', 'Also around anything you block out')}
        </div>
        <label className="check">
          <input type="checkbox" checked={draft.autoBuffer} onChange={(e) => set({ autoBuffer: e.target.checked })} />
          Adjust buffers for me
        </label>
        <p className="hint">
          More rest after long stretches of class, less when a gap is tight.{' '}
          {learned !== null
            ? `You usually start ${span(learned)} after class, so InBit allows that.`
            : `It also learns how soon you start after class: ${samples} of ${SETTLE_NEEDED} timed sessions seen.`}
        </p>
        {samples > 0 && (
          <button type="button" className="btn btn-quiet" onClick={() => update((d) => ({ ...d, settle: [] }), 'Forgot your start times')}>
            Forget what it learned
          </button>
        )}
        {minutes('dailyGoal', 'Daily goal (min)', 'Logged time that counts as a good day')}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button type="submit" className="btn btn-primary">
            Save settings
          </button>
        </div>
      </form>

      <section className="panel">
        <h2>Account</h2>
        {me ? (
          <>
            <p className="hint">
              Signed in as <strong>{me.name}</strong> (@{me.username}).
            </p>
            <button type="button" className="btn" onClick={signOut}>
              Sign out
            </button>
          </>
        ) : (
          <a className="btn" href="#/friends">
            Sign in or create an account
          </a>
        )}
      </section>

      <GetApp />
      <Version />

      <section className="panel">
        <h2>Your data</h2>
        <p className="hint">
          Your planner is stored on this device. If you sign in, your name, email and whatever you let friends see are also kept on Google’s Firebase servers.
        </p>
        <button type="button" className="btn btn-quiet" onClick={() => setConfirming(true)}>
          Erase all data
        </button>
      </section>

      {confirming && (
        <Sheet title="Erase all data?" onClose={() => setConfirming(false)}>
          <p className="lede">
            This removes {data.classes.length} classes, {data.tasks.length} tasks and {data.logs.length} logged sessions from this browser. It cannot be undone.
          </p>
          <div className="actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                update(() => emptyData())
                location.hash = '#/today'
              }}
            >
              Erase all data
            </button>
            <button type="button" className="btn" onClick={() => setConfirming(false)}>
              Keep my data
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
