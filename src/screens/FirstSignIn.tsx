import { useEffect, useState, type ReactNode } from 'react'
import { GetApp } from '../components/GetApp'
import { SignIn } from '../components/SignIn'
import { Version } from '../components/UpdateBanner'
import { useSocial } from '../social'

const ANSWERED = 'inbit:account-asked'

function answeredBefore() {
  try {
    return localStorage.getItem(ANSWERED) === '1'
  } catch {
    return false
  }
}

/**
 * The first screen on a new device: sign up, sign in, or carry on without.
 * Asked once, and the planner works either way.
 */
export function FirstSignIn({ children }: { children: ReactNode }) {
  const { me } = useSocial()
  const [answered, setAnswered] = useState(answeredBefore)

  function done() {
    setAnswered(true)
    try {
      localStorage.setItem(ANSWERED, '1')
    } catch {
      // Without storage it simply asks again next visit.
    }
  }

  const signedIn = me !== null && me !== undefined
  useEffect(() => {
    if (signedIn) done()
  }, [signedIn])

  if (answered || signedIn) return children

  return (
    <main className="welcome">
      <p className="wordmark">InBit</p>
      <h1>
        Make every <em>bit</em> count.
      </h1>
      <p className="welcome-copy">Sign in to add friends and compare weeks. Your planner itself stays on this device.</p>
      <SignIn />
      <button type="button" className="btn btn-quiet" onClick={done}>
        Continue without an account
      </button>
      <GetApp />
      <Version />
    </main>
  )
}
