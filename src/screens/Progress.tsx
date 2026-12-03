import { Insights } from './Insights'
import { Rewards } from './Rewards'

/** What your time has added up to: points and prizes, and the week in numbers. */
export function Progress({ week }: { week: boolean }) {
  return (
    <div className="page">
      <header className="page-head">
        <h1>Your progress</h1>
        <p>Every filled gap adds up.</p>
      </header>
      <nav className="chips" aria-label="Progress views">
        <a className="chip" href="#/progress" aria-current={week ? undefined : 'page'}>
          Rewards
        </a>
        <a className="chip" href="#/progress/week" aria-current={week ? 'page' : undefined}>
          This week
        </a>
      </nav>
      {week ? <Insights /> : <Rewards />}
    </div>
  )
}
