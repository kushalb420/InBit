import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { explain } from './lib/errors'
import { NATIVE } from './install'
import { onReturn, startRedirect } from './lib/googleRedirect'
import { buildSnapshot, type FriendDetail, type FriendLists, type Person, type Sharing } from './lib/share'
import { useStore } from './store'

type Cloud = typeof import('./lib/firebase')

// Fetched after the first screen, so the planner never waits for it.
let loading: Promise<Cloud> | null = null
const cloud = () =>
  (loading ??= import('./lib/firebase').catch((error) => {
    loading = null
    throw Object.assign(new Error(), { code: 'unavailable', cause: error })
  }))

interface Social {
  /** undefined while checking, null when signed out. */
  me: Person | null | undefined
  lists: FriendLists | null
  offline: string
  /** What happened to a sign-in that returned from Google: progress or a problem. */
  returning: { busy: boolean; error: string }
  register: (name: string, email: string, password: string) => Promise<void>
  login: (email: string, password: string) => Promise<void>
  google: () => Promise<void>
  resetPassword: (email: string) => Promise<void>
  signOut: () => Promise<void>
  refresh: () => Promise<void>
  addFriend: (username: string) => Promise<void>
  accept: (id: string) => Promise<void>
  remove: (id: string) => Promise<void>
  share: (id: string, sharing: Sharing) => Promise<void>
  detail: (id: string) => Promise<FriendDetail>
}

const Context = createContext<Social | null>(null)

export function SocialProvider({ children }: { children: ReactNode }) {
  const { data, plan, now, notify, update } = useStore()
  const [me, setMe] = useState<Person | null | undefined>(undefined)
  const [lists, setLists] = useState<FriendLists | null>(null)
  const [offline, setOffline] = useState('')
  const [returning, setReturning] = useState({ busy: false, error: '' })
  const uid = useRef<string | null>(null)
  const name = useRef('')

  /** Loads the profile and friend lists of whoever is signed in. */
  const refresh = useCallback(async () => {
    try {
      const api = await cloud()
      const id = uid.current
      if (!id) return
      const profile = await api.ensureProfile(api.db, id, name.current)
      const next = await api.friendLists(api.db, id)
      if (uid.current !== id) return
      setMe(profile)
      setLists(next)
      setOffline('')
    } catch (error) {
      setOffline(explain(error))
    }
  }, [])

  useEffect(() => {
    let stop = () => {}
    let live = true
    cloud()
      .then((api) => {
        if (!live) return
        stop = api.watch((user) => {
          uid.current = user?.uid ?? null
          if (!user) {
            setMe(null)
            setLists(null)
            setOffline('')
            return
          }
          name.current = api.nameFor(user)
          setMe(undefined)
          refresh()
        })
      })
      .catch((error) => {
        setOffline(explain(error))
        setMe(null)
      })
    return () => {
      live = false
      stop()
    }
  }, [refresh])

  // Back from Google without a pop-up: finish signing in.
  useEffect(() => onReturn((result) => {
    if ('error' in result) return setReturning({ busy: false, error: result.error })
    setReturning({ busy: true, error: '' })
    cloud()
      .then((api) => api.googleToken(result.token))
      .then(() => setReturning({ busy: false, error: '' }))
      .catch((error) => {
        // A refused token is not about a typed password, which the usual wording assumes.
        setReturning({ busy: false, error: error?.code === 'auth/invalid-credential' ? 'Google sign-in did not finish. Try again.' : explain(error) })
      })
  }), [])

  // The planner greets people by name; fill it in if they have not.
  useEffect(() => {
    if (me && !data.prefs.name) update((d) => ({ ...d, prefs: { ...d.prefs, name: me.name.split(' ')[0] } }))
    // Only when the account changes, so a name cleared on purpose stays cleared.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.id, data.onboarded])

  useEffect(() => {
    if (!me) return
    const id = setInterval(() => document.visibilityState === 'visible' && refresh(), 60_000)
    return () => clearInterval(id)
  }, [me, refresh])

  // Keep what friends can see in step with the plan.
  const snapshot = useMemo(
    () => (me && lists ? JSON.stringify(buildSnapshot(data, plan, now.date, lists.friends)) : ''),
    [me, lists, data, plan, now.date],
  )
  useEffect(() => {
    if (!snapshot || !me) return
    const id = setTimeout(() => {
      cloud()
        .then((api) => api.publishSnapshot(api.db, me.id, JSON.parse(snapshot)))
        .catch((error) => notify(`Friends are seeing an older plan. ${explain(error)}`))
    }, 1500)
    return () => clearTimeout(id)
    // notify is recreated on each render; only a changed snapshot should upload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, me?.id])

  /** Runs one change as the signed-in student, then reloads the lists. */
  const change = async (run: (api: Cloud, me: string) => Promise<unknown>) => {
    const api = await cloud()
    await run(api, uid.current!)
    await refresh()
  }

  const value: Social = {
    me,
    lists,
    offline,
    returning,
    refresh,
    register: async (typed, email, password) => (await cloud()).register(typed, email, password),
    login: async (email, password) => (await cloud()).login(email, password),
    google: async () => {
      // Google will not show its sign-in inside the Android app, so use the browser.
      if (NATIVE) return startRedirect(true)
      // An iPhone or iPad Home Screen app never hears back from a pop-up.
      if ((navigator as Navigator & { standalone?: boolean }).standalone === true) return startRedirect()
      await (await cloud()).google()
    },
    resetPassword: async (email) => (await cloud()).resetPassword(email),
    signOut: async () => (await cloud()).logout(),
    addFriend: (username) => change((api, id) => api.addFriend(api.db, id, username)),
    accept: (other) => change((api, id) => api.accept(api.db, id, other)),
    remove: (other) => change((api, id) => api.remove(api.db, id, other)),
    share: (other, sharing) => change((api, id) => api.setSharing(api.db, id, other, sharing)),
    detail: async (other) => {
      const api = await cloud()
      return api.friendDetail(api.db, uid.current!, other)
    },
  }

  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useSocial() {
  const social = useContext(Context)
  if (!social) throw new Error('useSocial must be used inside SocialProvider')
  return social
}
