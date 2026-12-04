import { App } from '@capacitor/app'
import { CapacitorUpdater } from '@capgo/capacitor-updater'
import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { NATIVE } from '../install'
import { BUILD, checkForUpdate, downloaded, type Update } from '../lib/appUpdate'
import { SITE } from '../lib/site'

let started = false

/**
 * Runs the Android app's updates. A build already downloaded is switched to as
 * the app opens; one found while it is open waits for a tap or the next start.
 */
export function UpdateBanner() {
  const [update, setUpdate] = useState<Update>(null)

  useEffect(() => {
    if (!NATIVE) return
    const check = () =>
      checkForUpdate()
        .then(setUpdate)
        // Offline, or the site is unreachable: try again another time.
        .catch(() => {})
    const start = async () => {
      // Tells the updater this build works; without it the previous one returns.
      await CapacitorUpdater.notifyAppReady()
      const waiting = started ? undefined : await downloaded()
      started = true
      if (waiting) await CapacitorUpdater.set({ id: waiting.id })
      else await check()
    }
    start().catch(() => {})
    const resumed = App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) check()
    })
    return () => {
      resumed.then((handle) => handle.remove())
    }
  }, [])

  if (!update) return null
  return (
    <aside className="appbanner update" aria-label="App update">
      <p>
        <strong>{update.kind === 'ready' ? 'A new version is ready' : 'A new app file is needed'}</strong>
        <span>{update.kind === 'ready' ? 'Your planner stays as it is.' : 'Download it and install it over this one.'}</span>
      </p>
      {update.kind === 'ready' ? (
        <button type="button" className="btn btn-primary" onClick={() => CapacitorUpdater.set({ id: update.bundle.id })}>
          Restart
        </button>
      ) : (
        <a className="btn btn-primary" href={`${SITE}InBit.apk`}>
          Download
        </a>
      )}
      <button type="button" className="appbanner-close" onClick={() => setUpdate(null)} aria-label="Not now">
        <X size={18} aria-hidden="true" />
      </button>
    </aside>
  )
}

/** Which build the Android app is running. */
export function Version() {
  return NATIVE && BUILD ? <p className="hint">{`Version ${BUILD}. InBit updates itself.`}</p> : null
}
