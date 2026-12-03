import { useState, type FormEvent } from 'react'
import { NATIVE } from '../install'
import { explain } from '../lib/errors'
import { useSocial } from '../social'
import { useStore } from '../store'
import { Field } from './ui'

/** Google, sign up and sign in. Used on the first screen and on Friends. */
export function SignIn() {
  const social = useSocial()
  const { data } = useStore()
  const [mode, setMode] = useState<'register' | 'login'>('register')
  const [name, setName] = useState(data.prefs.name)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(action: () => Promise<void>, done = '') {
    setBusy(true)
    setError('')
    setNote('')
    try {
      await action()
      setNote(done)
    } catch (err) {
      setError(explain(err))
    }
    setBusy(false)
  }

  // Not marked busy: some browsers never report back from the Google window, and email must stay usable.
  function google() {
    setError('')
    setNote('')
    social.google().catch((err) => setError(explain(err)))
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (mode === 'register' && !name.trim()) return setError('Type the name your friends should see.')
    if (!email.trim()) return setError('Type your email address.')
    if (mode === 'register' && password.length < 8) return setError('Use a password of at least 8 characters.')
    if (!password) return setError('Type your password.')
    run(() => (mode === 'register' ? social.register(name, email, password) : social.login(email, password)))
  }

  function forgot() {
    if (!email.trim()) return setError('Type your email address first, then choose “Forgot password?”.')
    run(() => social.resetPassword(email), 'If that email has an account, a reset link is on its way.')
  }

  return (
    <div className="signin">
      {/* Google refuses to sign people in from inside the Android app's web view. */}
      {NATIVE ? (
        <p className="hint">Use email here. Google sign-in does not work in the Android app yet.</p>
      ) : (
        <button type="button" className="btn btn-google" disabled={busy} onClick={google}>
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#4285F4" d="M45 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.800c-.5 2.7-2 5-4.4 6.6v5.5h7.100C42.700 36.800 45 31.200 45 24.500Z" />
            <path fill="#34A853" d="M24 46c5.900 0 10.900-2 14.500-5.400l-7.100-5.500c-2 1.3-4.5 2.1-7.4 2.1-5.700 0-10.500-3.800-12.300-9H4.400v5.700C8 41.100 15.4 46 24 46Z" />
            <path fill="#FBBC05" d="M11.7 28.2c-.4-1.3-.7-2.7-.7-4.2s.3-2.900.7-4.200v-5.700H4.400C2.900 17.100 2 20.4 2 24s.9 6.9 2.400 9.9l7.300-5.7Z" />
            <path fill="#EA4335" d="M24 10.8c3.200 0 6.100 1.100 8.400 3.3l6.300-6.3C34.900 4.2 29.900 2 24 2 15.4 2 8 6.9 4.4 14.1l7.3 5.7c1.8-5.2 6.600-9 12.3-9Z" />
          </svg>
          Continue with Google
        </button>
      )}

      {social.returning.busy && (
        <p className="hint" role="status">
          Signing you in with Google…
        </p>
      )}
      {social.returning.error && !error && (
        <p className="error" role="alert">
          {social.returning.error}
        </p>
      )}

      <div className="signin-box">
        <div className="tabs" role="group" aria-label="Account">
          <button type="button" aria-pressed={mode === 'register'} onClick={() => setMode('register')}>
            Create account
          </button>
          <button type="button" aria-pressed={mode === 'login'} onClick={() => setMode('login')}>
            Sign in
          </button>
        </div>
        <form className="folder" onSubmit={submit} noValidate>
          {mode === 'register' && (
            <Field label="Name friends see">{(id) => <input id={id} value={name} autoComplete="name" maxLength={40} onChange={(e) => setName(e.target.value)} />}</Field>
          )}
          <Field label="Email">
            {(id) => <input id={id} type="email" value={email} autoComplete="email" autoCapitalize="none" spellCheck={false} onChange={(e) => setEmail(e.target.value)} />}
          </Field>
          <Field label="Password" hint={mode === 'register' ? 'At least 8 characters.' : undefined}>
            {(id) => (
              <input id={id} type="password" value={password} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} onChange={(e) => setPassword(e.target.value)} />
            )}
          </Field>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {note && (
            <p className="hint" role="status">
              {note}
            </p>
          )}
          <button type="submit" className="btn btn-dark" disabled={busy}>
            {mode === 'register' ? 'Create my account' : 'Sign in'}
          </button>
          {mode === 'login' && (
            <button type="button" className="btn btn-quiet" disabled={busy} onClick={forgot}>
              Forgot password?
            </button>
          )}
        </form>
      </div>
    </div>
  )
}
