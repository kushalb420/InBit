import { useEffect, useState, type FormEvent } from 'react'
import { Empty, Field, Sheet } from '../components/ui'
import { api, NO_SERVER, type Friend, type FriendDetail, type Sharing } from '../lib/api'
import { clock, formatDate, DAY_NAMES } from '../lib/time'
import { useSocial } from '../social'
import { useStore } from '../store'

function SignIn() {
  const { signIn, offline, refresh } = useSocial()
  const { data } = useStore()
  const [mode, setMode] = useState<'login' | 'register'>('register')
  const [username, setUsername] = useState('')
  const [name, setName] = useState(data.prefs.name)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await signIn(mode, { username, password, name })
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <>
      <div className="tabs" role="group" aria-label="Account">
        <button type="button" aria-pressed={mode === 'register'} onClick={() => setMode('register')}>
          Create account
        </button>
        <button type="button" aria-pressed={mode === 'login'} onClick={() => setMode('login')}>
          Sign in
        </button>
      </div>
      <form className="folder" onSubmit={submit} noValidate>
        {offline && (
          <p className="error" role="alert">
            {offline}{' '}
            <button type="button" className="chip" onClick={refresh}>
              Try again
            </button>
          </p>
        )}
        <Field label="Username" hint={mode === 'register' ? 'Friends use this to find you.' : undefined}>
          {(id) => <input id={id} value={username} autoComplete="username" autoCapitalize="none" spellCheck={false} onChange={(e) => setUsername(e.target.value)} />}
        </Field>
        {mode === 'register' && (
          <Field label="Name friends see">{(id) => <input id={id} value={name} autoComplete="name" onChange={(e) => setName(e.target.value)} />}</Field>
        )}
        <Field label="Password" hint={mode === 'register' ? 'At least 8 characters. It cannot be reset yet, so keep it safe.' : undefined}>
          {(id) => (
            <input id={id} type="password" value={password} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} onChange={(e) => setPassword(e.target.value)} />
          )}
        </Field>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-dark" disabled={busy}>
          {mode === 'register' ? 'Create my account' : 'Sign in'}
        </button>
      </form>
    </>
  )
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="switch">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

function ago(time: number | null) {
  if (!time) return 'Nothing shared yet'
  const minutes = Math.round((Date.now() - time) / 60_000)
  if (minutes < 2) return 'Updated just now'
  if (minutes < 60) return `Updated ${minutes} min ago`
  if (minutes < 1440) return `Updated ${Math.round(minutes / 60)} h ago`
  return `Updated ${Math.round(minutes / 1440)} days ago`
}

function FriendSheet({ friend, onClose }: { friend: Friend; onClose: () => void }) {
  const { now } = useStore()
  const [detail, setDetail] = useState<FriendDetail | null>(null)
  const [error, setError] = useState('')
  const [view, setView] = useState<'timetable' | 'gaps'>('timetable')

  // Reload when they change what they show, which arrives with the friend list.
  useEffect(() => {
    let live = true
    api<FriendDetail>('GET', `/friends/${friend.id}`)
      .then((d) => live && setDetail(d))
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [friend.id, friend.updated, friend.theyShare.timetable, friend.theyShare.gaps])

  const days = detail?.timetable ? DAY_NAMES.map((name, weekday) => ({ name, classes: detail.timetable!.filter((c) => c.weekday === weekday).sort((a, b) => a.start - b.start) })).filter((d) => d.classes.length) : []
  const upcoming = detail?.gaps?.filter((g) => g.date > now.date || (g.date === now.date && g.end > now.minute)) ?? []
  const dates = [...new Set(upcoming.map((g) => g.date))]

  return (
    <Sheet title={friend.name} onClose={onClose}>
      <p className="hint">
        @{friend.username}. {ago(friend.updated)}.
      </p>
      <div className="chips" role="group" aria-label="What to view">
        <button type="button" className="chip" aria-pressed={view === 'timetable'} onClick={() => setView('timetable')}>
          Timetable
        </button>
        <button type="button" className="chip" aria-pressed={view === 'gaps'} onClick={() => setView('gaps')}>
          Gap plans
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!detail && !error && <p role="status">Loading…</p>}

      {detail && view === 'timetable' &&
        (detail.timetable === null ? (
          <Empty title={detail.allowed.timetable ? 'Nothing here yet' : 'Kept private'}>
            <p>{detail.allowed.timetable ? `${friend.name} has not opened InBit since you connected.` : `${friend.name} is not showing you their timetable.`}</p>
          </Empty>
        ) : days.length ? (
          days.map((d) => (
            <section key={d.name} className="shared-day">
              <h3>{d.name}</h3>
              <ul className="plain">
                {d.classes.map((c) => (
                  <li key={`${c.start}-${c.title}`} className="shared shared-class">
                    <span className="mono">
                      {clock(c.start)}–{clock(c.end)}
                    </span>
                    <strong>{c.title}</strong>
                    <span>{c.room}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))
        ) : (
          <Empty title="No classes yet" />
        ))}

      {detail && view === 'gaps' &&
        (detail.gaps === null ? (
          <Empty title={detail.allowed.gaps ? 'Nothing here yet' : 'Kept private'}>
            <p>{detail.allowed.gaps ? `${friend.name} has not opened InBit since you connected.` : `${friend.name} is not showing you their gap plans.`}</p>
          </Empty>
        ) : dates.length ? (
          dates.map((date) => (
            <section key={date} className="shared-day">
              <h3>{date === now.date ? 'Today' : formatDate(date, { weekday: 'long', day: 'numeric', month: 'short' })}</h3>
              <ul className="plain">
                {upcoming
                  .filter((g) => g.date === date)
                  .map((g) => (
                    <li key={g.start} className={`shared shared-${g.kind}`}>
                      <span className="mono">
                        {clock(g.start)}–{clock(g.end)}
                      </span>
                      <strong>{g.kind === 'task' ? g.title : 'Free'}</strong>
                    </li>
                  ))}
              </ul>
            </section>
          ))
        ) : (
          <Empty title="No upcoming gaps shared" />
        ))}
    </Sheet>
  )
}

export function Friends() {
  return NO_SERVER ? (
    <div className="page">
      <header className="page-head">
        <h1>Friends</h1>
      </header>
      <div className="folder">
        <Empty title="Not on this version yet">
          <p>Sharing timetables with friends needs the InBit server, which this free web version does not have. Everything else works.</p>
        </Empty>
      </div>
    </div>
  ) : (
    <FriendsHome />
  )
}

function FriendsHome() {
  const { me, lists, offline, change, signOut, refresh } = useSocial()
  const { notify } = useStore()
  const [username, setUsername] = useState('')
  const [error, setError] = useState('')
  const [openId, setOpenId] = useState<number | null>(null)
  const [removing, setRemoving] = useState<Friend | null>(null)

  const run = (method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, done?: string) =>
    change(method, path, body)
      .then(() => {
        setError('')
        if (done) notify(done)
        return true
      })
      .catch((e: Error) => {
        setError(e.message)
        return false
      })

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!username.trim()) return setError('Type your friend’s username.')
    if (await run('POST', '/friends', { username }, 'Request sent')) setUsername('')
  }

  const share = (friend: Friend, patch: Partial<Sharing>) => run('PUT', `/friends/${friend.id}/sharing`, { ...friend.iShare, ...patch })

  async function gapsForAll(gaps: boolean) {
    for (const f of lists!.friends) await share(f, { gaps })
    notify(gaps ? 'All friends can see your gap plans' : 'Your gap plans are private')
  }

  const open = lists?.friends.find((f) => f.id === openId)

  // Show new requests and replies as soon as the screen opens.
  useEffect(() => {
    refresh()
    // refresh is recreated on each render; this runs once per visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="page">
      <header className="page-head">
        <h1>Friends</h1>
        <p>Compare weeks. You decide who sees what.</p>
      </header>

      {me === undefined ? (
        <p role="status">Loading…</p>
      ) : !me || !lists ? (
        <SignIn />
      ) : (
        <>
          <form className="panel add-friend" onSubmit={add} noValidate>
            <p className="hint">
              Signed in as <strong>@{me.username}</strong>. Share that name so friends can add you.
            </p>
            <Field label="Add a friend by username">
              {(id) => <input id={id} value={username} autoCapitalize="none" spellCheck={false} onChange={(e) => setUsername(e.target.value)} />}
            </Field>
            <button type="submit" className="btn btn-primary">
              Send request
            </button>
          </form>

          {(error || offline) && (
            <p className="error" role="alert">
              {error || offline}
            </p>
          )}

          {lists.incoming.length > 0 && (
            <section className="panel requests">
              <h2>Wants to be friends</h2>
              <ul className="plain">
                {lists.incoming.map((p) => (
                  <li key={p.id}>
                    <span>
                      <strong>{p.name}</strong>
                      <small>@{p.username}</small>
                    </span>
                    <button type="button" className="btn btn-primary" onClick={() => run('POST', `/friends/${p.id}/accept`, undefined, `You and ${p.name} are friends`)}>
                      Accept
                    </button>
                    <button type="button" className="btn btn-quiet" onClick={() => run('DELETE', `/friends/${p.id}`, undefined, 'Request declined')}>
                      Decline
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {lists.outgoing.length > 0 && (
            <section className="panel requests">
              <h2>Waiting for a reply</h2>
              <ul className="plain">
                {lists.outgoing.map((p) => (
                  <li key={p.id}>
                    <span>
                      <strong>{p.name}</strong>
                      <small>@{p.username}</small>
                    </span>
                    <button type="button" className="btn btn-quiet" onClick={() => run('DELETE', `/friends/${p.id}`, undefined, 'Request cancelled')}>
                      Cancel request
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {lists.friends.length ? (
            <>
              <div className="chips">
                <button type="button" className="chip" onClick={() => gapsForAll(true)}>
                  Show gap plans to all
                </button>
                <button type="button" className="chip" onClick={() => gapsForAll(false)}>
                  Hide gap plans from all
                </button>
              </div>
              <ul className="plain friendlist">
                {lists.friends.map((f) => (
                  <li key={f.id} className="panel">
                    <div className="friend-head">
                      <span className="avatar" aria-hidden="true">
                        {f.name.slice(0, 1).toUpperCase()}
                      </span>
                      <span>
                        <strong>{f.name}</strong>
                        <small>@{f.username}</small>
                      </span>
                      <button type="button" className="btn" onClick={() => setOpenId(f.id)}>
                        View
                      </button>
                    </div>
                    <fieldset>
                      <legend>{f.name} can see my</legend>
                      <Switch label="Timetable" checked={f.iShare.timetable} onChange={(timetable) => share(f, { timetable })} />
                      <Switch label="Gap plans" checked={f.iShare.gaps} onChange={(gaps) => share(f, { gaps })} />
                    </fieldset>
                    <button type="button" className="btn btn-quiet remove" onClick={() => setRemoving(f)}>
                      Remove friend
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="folder">
              <Empty title="No friends yet">
                <p>Ask a classmate for their username, or give them yours.</p>
              </Empty>
            </div>
          )}

          <p className="hint">Gap plans include your task names for the next 7 days. They start hidden for every new friend.</p>
          <button type="button" className="btn btn-quiet" onClick={signOut}>
            Sign out
          </button>
        </>
      )}

      {open && <FriendSheet friend={open} onClose={() => setOpenId(null)} />}
      {removing && (
        <Sheet title={`Remove ${removing.name}?`} onClose={() => setRemoving(null)}>
          <p className="lede">You will both lose access to each other’s timetable and gap plans.</p>
          <div className="actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                run('DELETE', `/friends/${removing.id}`, undefined, `Removed ${removing.name}`)
                setRemoving(null)
              }}
            >
              Remove friend
            </button>
            <button type="button" className="btn" onClick={() => setRemoving(null)}>
              Keep friend
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
