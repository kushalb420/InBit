/**
 * Google sign-in without a pop-up, for the places where one cannot work.
 *
 * The iPhone and iPad Home Screen app goes to Google in the same window and
 * returns with a token. The Android app may not show Google inside itself, so it
 * opens the browser; Google returns to the website, which hands the token back
 * to the app. Either way the return address must be listed on the web client in
 * Google Cloud.
 */
import { App } from '@capacitor/app'
import { Browser } from '@capacitor/browser'
import { SITE } from './site'

const APP_PACKAGE = 'io.github.kushalb420.inbit'
const APP_LINK = 'inbit://auth'
/** Marks a request that began in the Android app. */
const FROM_APP = 'app.'
const CLIENT_ID = '823240889930-q32mk58spcluvc0pgr3lablirlgekmiq.apps.googleusercontent.com'
const KEY = 'inbit:google-request'
const MAX_AGE = 10 * 60_000

export interface Request {
  state: string
  nonce: string
  at: number
  /** Screen to come back to. */
  back: string
}

export type Return = { token: string; back: string } | { error: string; back: string }

export function authUrl(request: Request, redirect: string) {
  const query = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: redirect,
    response_type: 'id_token',
    scope: 'openid email profile',
    state: request.state,
    nonce: request.nonce,
    prompt: 'select_account',
  })
  return `https://accounts.google.com/o/oauth2/v2/auth?${query}`
}

function nonceOf(token: string): unknown {
  try {
    return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).nonce
  } catch {
    return undefined
  }
}

/**
 * Reads what Google put after the # on the way back. Null means this is not a
 * return from Google. A token is accepted only if it answers our own request.
 */
export function readReturn(hash: string, saved: Request | null, now: number): Return | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const token = params.get('id_token')
  const refused = params.get('error')
  if (!params.get('state') || (!token && !refused)) return null

  const back = saved?.back ?? ''
  const ours = saved && params.get('state') === saved.state && now - saved.at < MAX_AGE
  if (refused) return { error: ours && refused === 'access_denied' ? '' : 'Google sign-in did not finish. Try again.', back }
  if (!ours || nonceOf(token!) !== saved.nonce) return { error: 'That Google sign-in could not be matched to this app. Try again from here.', back }
  return { token: token!, back }
}

const random = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

/**
 * On the website: the link that carries an Android app's sign-in back to it, or
 * null if the address is anything else. Naming the package means no other app
 * can receive it.
 */
export function appLink(hash: string) {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  if (!params.get('state')?.startsWith(FROM_APP)) return null
  const keep = new URLSearchParams()
  for (const name of ['state', 'id_token', 'error']) {
    const value = params.get(name)
    if (value) keep.set(name, value)
  }
  return `intent://auth?${keep}#Intent;scheme=inbit;package=${APP_PACKAGE};end`
}

/** In the app: what a link from the website says about the request we made. */
export function readAppLink(url: string, saved: Request | null, now: number) {
  // With no request waiting, the link is an old one being replayed.
  if (!saved || !url.startsWith(`${APP_LINK}?`)) return null
  return readReturn(url.slice(url.indexOf('?') + 1), saved, now)
}

function remembered(): Request | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {
    // Without storage the return cannot be matched, and is refused.
    return null
  }
}

function forget() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing to clear.
  }
}

/** Leaves for Google. Throws if the request cannot be remembered for the way back. */
export async function startRedirect(fromApp = false) {
  const request: Request = { state: (fromApp ? FROM_APP : '') + random(), nonce: random(), at: Date.now(), back: location.hash }
  localStorage.setItem(KEY, JSON.stringify(request))
  if (fromApp) await Browser.open({ url: authUrl(request, SITE) })
  else location.assign(authUrl(request, new URL('./', location.origin + location.pathname).href))
}

let returned: Return | null = null
let listener: ((value: Return) => void) | null = null

function deliver(value: Return) {
  if (listener) listener(value)
  else returned = value
}

/** Calls back with each return from Google, including one already waiting. */
export function onReturn(callback: (value: Return) => void) {
  listener = callback
  if (returned) {
    callback(returned)
    returned = null
  }
  return () => {
    listener = null
  }
}

/** Call before the app renders: takes the token out of the address and keeps it for sign-in. */
export function captureReturn() {
  const value = readReturn(location.hash, remembered(), Date.now())
  if (!value) return
  history.replaceState(null, '', location.pathname + location.search + value.back)
  forget()
  deliver(value)
}

/** In the Android app: waits for the website to hand a sign-in back. */
export function listenForApp() {
  const open = (url: string) => {
    const value = readAppLink(url, remembered(), Date.now())
    if (!value) return
    forget()
    if (value.back) location.hash = value.back
    deliver(value)
  }
  App.addListener('appUrlOpen', ({ url }) => open(url))
  // The link may be what started the app.
  App.getLaunchUrl().then((launch) => launch && open(launch.url))
}
