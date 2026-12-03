import { useState, type FormEvent } from 'react'
import { Choice, Field, Sheet, TimeField } from '../components/ui'
import { emptyData } from '../data/sample'
import { NATIVE, useInstall } from '../install'
import { NO_SERVER } from '../lib/api'
import type { Preferences } from '../lib/types'
import { useStore } from '../store'

export function Settings() {
  const { data, update } = useStore()
  const install = useInstall()
  const [draft, setDraft] = useState<Preferences>(data.prefs)
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const set = (patch: Partial<Preferences>) => setDraft((d) => ({ ...d, ...patch }))

  function save(e: FormEvent) {
    e.preventDefault()
    if (draft.dayEnd - draft.dayStart < 120) return setError('Leave at least two hours between the start and end of your day.')
    if (draft.minBlock < 10) return setError('The shortest session needs to be 10 minutes or more.')
    if (draft.maxBlock < draft.minBlock * 2) return setError('Make the longest session at least twice the shortest one.')
    if (draft.longBreak < draft.breakLength) return setError('Make the long break at least as long as the short one.')
    if (draft.stretch < draft.minBlock * 2) return setError('Set the long break to come after at least two short sessions of work.')
    if (draft.dailyGoal < 10) return setError('Set a daily goal of at least 10 minutes.')
    setError('')
    update((d) => ({ ...d, prefs: draft }), 'Settings saved and plan rebuilt')
  }

  const minutes = (key: 'buffer' | 'minBlock' | 'maxBlock' | 'breakLength' | 'longBreak' | 'stretch' | 'lunchLength' | 'dinnerLength' | 'dailyGoal', label: string, hint?: string) => (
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
        <div className="pair">
          <TimeField label="Day starts" value={draft.dayStart} onChange={(dayStart) => set({ dayStart })} />
          <TimeField label="Day ends" value={draft.dayEnd} onChange={(dayEnd) => set({ dayEnd })} />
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
          {minutes('buffer', 'Around classes (min)', 'Walking and settling time')}
        </div>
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

      {!NATIVE && (
      <section className="panel">
        <h2>Install the app</h2>
        {install ? (
          <button type="button" className="btn btn-dark" onClick={install}>
            Install InBit
          </button>
        ) : (
          <p className="hint">On Android, open the browser menu and choose “Install app” or “Add to Home screen”. On iPhone, use Share, then “Add to Home Screen”.</p>
        )}
        {/* The published site carries the Android package beside it. */}
        {NO_SERVER && (
          <a className="btn" href={`${import.meta.env.BASE_URL}InBit.apk`} download>
            Download for Android (APK)
          </a>
        )}
      </section>
      )}

      <section className="panel">
        <h2>Your data</h2>
        <p className="hint">Everything is stored in this browser only. Nothing is sent anywhere.</p>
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
