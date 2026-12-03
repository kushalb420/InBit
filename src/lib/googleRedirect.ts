/**
 * Google sign-in for the iPhone and iPad Home Screen app, where the usual pop-up
 * never reports back. The same window goes to Google and returns with a token.
 * The return address must be listed on the web client in Google Cloud.
 */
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

/** Leaves for Google. Throws if the request cannot be remembered for the way back. */
export function startRedirect() {
  const request: Request = { state: random(), nonce: random(), at: Date.now(), back: location.hash }
  localStorage.setItem(KEY, JSON.stringify(request))
  location.assign(authUrl(request, new URL('./', location.origin + location.pathname).href))
}

let returned: Return | null = null

/** Call before the app renders: takes the token out of the address and keeps it for sign-in. */
export function captureReturn() {
  let saved: Request | null = null
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {
    // Without storage the return cannot be matched, and is refused.
  }
  returned = readReturn(location.hash, saved, Date.now())
  if (!returned) return
  history.replaceState(null, '', location.pathname + location.search + returned.back)
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing to clear.
  }
}

/** Hands over a waiting return, once. */
export function takeReturn() {
  const value = returned
  returned = null
  return value
}
