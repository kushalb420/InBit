import { useEffect } from 'react'

/** Shown in the phone's browser after Google, on the way back to the Android app. */
export function Handoff({ link }: { link: string }) {
  // Some browsers only follow a link into an app when it is tapped, hence the button.
  useEffect(() => {
    location.href = link
  }, [link])

  return (
    <main className="welcome">
      <p className="wordmark">InBit</p>
      <h1>Almost there.</h1>
      <p className="welcome-copy">Return to the app to finish signing in.</p>
      <a className="btn btn-primary" href={link}>
        Return to InBit
      </a>
    </main>
  )
}
