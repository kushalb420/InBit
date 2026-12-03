import { Download, Share, X } from 'lucide-react'
import { useState } from 'react'
import { NATIVE, useInstall } from '../install'

/** True on the published site, which has the Android package beside it. */
const PUBLISHED = import.meta.env.VITE_PUBLISHED === 'true'
const agent = navigator.userAgent
const ANDROID = /android/i.test(agent)
// iPads describe themselves as Macs, but a Mac has no touch screen.
const IOS = /iphone|ipad|ipod/i.test(agent) || (/macintosh/i.test(agent) && navigator.maxTouchPoints > 1)

/** True when already running as an installed app. */
const installed = () =>
  NATIVE || matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

const DISMISSED = 'inbit:app-banner-closed'

function closedBefore() {
  try {
    return localStorage.getItem(DISMISSED) === '1'
  } catch {
    return false
  }
}

/** A small offer of the app that stays closed once closed. */
export function AppBanner() {
  const install = useInstall()
  const [closed, setClosed] = useState(closedBefore)
  if (closed || installed()) return null

  function close() {
    setClosed(true)
    try {
      localStorage.setItem(DISMISSED, '1')
    } catch {
      // Without storage it simply returns next visit.
    }
  }

  return (
    <aside className="appbanner" aria-label="Get the app">
      <p>
        <strong>Get InBit as an app</strong>
        <span>{IOS ? 'Tap Share, then “Add to Home Screen”.' : 'One tap from your home screen.'}</span>
      </p>
      {!IOS && PUBLISHED ? (
        <a className="btn btn-primary" href={`${import.meta.env.BASE_URL}InBit.apk`} download="InBit.apk">
          <Download size={16} aria-hidden="true" /> {ANDROID ? 'Download' : 'Android APK'}
        </a>
      ) : !IOS && install ? (
        <button type="button" className="btn btn-primary" onClick={install}>
          Install
        </button>
      ) : null}
      <button type="button" className="appbanner-close" onClick={close} aria-label="Close this banner">
        <X size={18} aria-hidden="true" />
      </button>
    </aside>
  )
}

/** Ways to get InBit as an app, matched to the device, plus the link to pass on. */
export function GetApp() {
  const install = useInstall()
  const [copied, setCopied] = useState('')
  const link = `${location.origin}${location.pathname}`
  if (NATIVE) return null

  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: 'InBit', text: 'Make every bit count.', url: link })
      else {
        await navigator.clipboard.writeText(link)
        setCopied('Link copied')
      }
    } catch (error) {
      // Closing the share menu is not a failure.
      if ((error as Error).name !== 'AbortError') setCopied(link)
    }
  }

  return (
    <section className="panel getapp">
      <h2>Get the app</h2>
      {!installed() && (
        <>
          {/* Only the published site carries the Android package beside it. */}
          {PUBLISHED && !IOS && (
            <>
              <a className="btn btn-primary" href={`${import.meta.env.BASE_URL}InBit.apk`} download="InBit.apk">
                <Download size={18} aria-hidden="true" /> Download for Android (APK)
              </a>
              <p className="hint">Open the downloaded file. Android asks you to allow installing from your browser, because the app is not from the Play Store.</p>
            </>
          )}
          {IOS ? (
            <ol className="steps">
              <li>
                Tap the <strong>Share</strong> button in your browser.
              </li>
              <li>
                Choose <strong>Add to Home Screen</strong>.
              </li>
              <li>
                Tap <strong>Add</strong>. InBit opens like any other app.
              </li>
            </ol>
          ) : install ? (
            <button type="button" className="btn" onClick={install}>
              Install from the browser
            </button>
          ) : (
            <p className="hint">{ANDROID ? 'Or use the browser menu and choose “Add to Home screen”.' : 'On iPhone, open this link, tap Share, then “Add to Home Screen”.'}</p>
          )}
        </>
      )}
      <button type="button" className="btn btn-quiet" onClick={share}>
        <Share size={18} aria-hidden="true" /> Share this link
      </button>
      <p className="hint" role="status">
        {copied}
      </p>
    </section>
  )
}
