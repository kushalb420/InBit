import { useEffect, useState, type FormEvent } from 'react'
import { SignIn } from '../components/SignIn'
import { Empty, Field, Sheet } from '../components/ui'
import { explain } from '../lib/errors'
import type { Friend, FriendDetail, Sharing } from '../lib/share'
import { clock, formatDate, DAY_NAMES } from '../lib/time'
import { useSocial } from '../social'
import { useStore } from '../store'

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
  const { detail: load } = useSocial()
  const [detail, setDetail] = useState<FriendDetail | null>(null)
  const [error, setError] = useState('')
  const [view, setView] = useState<'timetable' | 'gaps'>('timetable')

  // Reload when they change what they show, which arrives with the friend list.
  useEffect(() => {
    let live = true
    load(friend.id)
      .then((d) => {
        if (!live) return
        setDetail(d)
        setError('')
      })
      .catch((e) => live && setError(explain(e)))
    return () => {
      live = false
    }
    // load is recreated on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [friend.id, friend.theyShare.timetable, friend.theyShare.gaps])

  const days = detail?.timetable ? DAY_NAMES.map((name, weekday) => ({ name, classes: detail.timetable!.filter((c) => c.weekday === weekday).sort((a, b) => a.start - b.start) })).filter((d) => d.classes.length) : []
  const upcoming = detail?.gaps?.filter((g) => g.date > now.date || (g.date === now.date && g.end > now.minute)) ?? []
  const dates = [...new Set(upcoming.map((g) => g.date))]

  return (
    <Sheet title={friend.name} onClose={onClose}>
      <p className="hint">
        @{friend.username}.{detail && ` ${ago(detail.updated)}.`}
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
  const social = useSocial()
  const { me, lists, offline, signOut, refresh } = social
  const { notify } = useStore()
  const [username, setUsername] = useState('')
  const [error, setError] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [removing, setRemoving] = useState<Friend | null>(null)

  const run = (action: Promise<void>, done?: string) =>
    action
      .then(() => {
        setError('')
        if (done) notify(done)
        return true
      })
      .catch((e) => {
        setError(explain(e))
        return false
      })

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!username.trim()) return setError('Type your friend’s username.')
    if (await run(social.addFriend(username), 'Done')) setUsername('')
  }

  const share = (friend: Friend, patch: Partial<Sharing>) => run(social.share(friend.id, { ...friend.iShare, ...patch }))

  async function gapsForAll(gaps: boolean) {
    for (const f of lists!.friends) if (!(await share(f, { gaps }))) return
    notify(gaps ? 'All friends can see your gap plans' : 'Your gap plans are private')
  }

  const open = lists?.friends.find((f) => f.id === openId)

  // Show new requests and replies as soon as the screen opens.
  useEffect(() => {
    refresh()
  }, [refresh])

  return (
    <div className="page">
      <header className="page-head">
        <h1>Friends</h1>
        <p>Compare weeks. You decide who sees what.</p>
      </header>

      {me === null ? (
        <SignIn />
      ) : !me || !lists ? (
        offline ? (
          <div className="panel">
            <p className="error" role="alert">
              {offline}
            </p>
            <button type="button" className="btn" onClick={refresh}>
              Try again
            </button>
            <button type="button" className="btn btn-quiet" onClick={signOut}>
              Sign out
            </button>
          </div>
        ) : (
          <p role="status">Loading…</p>
        )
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
                    <button type="button" className="btn btn-primary" onClick={() => run(social.accept(p.id), `You and ${p.name} are friends`)}>
                      Accept
                    </button>
                    <button type="button" className="btn btn-quiet" onClick={() => run(social.remove(p.id), 'Request declined')}>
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
                    <button type="button" className="btn btn-quiet" onClick={() => run(social.remove(p.id), 'Request cancelled')}>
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
                run(social.remove(removing.id), `Removed ${removing.name}`)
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
