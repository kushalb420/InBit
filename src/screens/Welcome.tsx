import { useState } from 'react'
import { GetApp } from '../components/GetApp'
import { Burst, Field, Sprig } from '../components/ui'
import { emptyData, sampleData } from '../data/sample'
import { useStore } from '../store'

export function Welcome() {
  const { update, now } = useStore()
  const [name, setName] = useState('')

  function begin(sample: boolean) {
    const data = sample ? sampleData(now.date) : { ...emptyData(), onboarded: true }
    update(() => ({ ...data, prefs: { ...data.prefs, name: name.trim() } }))
    location.hash = sample ? '#/today' : '#/week'
  }

  return (
    <main className="welcome">
      <p className="wordmark">InBit</p>
      <h1>
        Make every
        <br />
        <em>bit</em> count.
      </h1>
      <div className="collage" aria-hidden="true">
        <Burst tone="pink">
          <span>9:00</span>
          <strong>class</strong>
        </Burst>
        <span className="swatch swatch-butter">
          <strong>1h gap</strong>
          <span>revise trees</span>
        </span>
        <span className="swatch swatch-sage">
          <strong>gym</strong>
          <span>18:00</span>
        </span>
        <Sprig />
      </div>
      <p className="welcome-copy">Add your classes and what you need to get done. InBit fits the work into the time between.</p>
      <Field label="What should we call you?">{(id) => <input id={id} value={name} autoComplete="given-name" onChange={(e) => setName(e.target.value)} />}</Field>
      <div className="actions actions-stack">
        <button type="button" className="btn btn-dark" onClick={() => begin(false)}>
          Set up my timetable
        </button>
        <button type="button" className="btn" onClick={() => begin(true)}>
          Try it with a sample week
        </button>
      </div>
      <GetApp />
    </main>
  )
}
