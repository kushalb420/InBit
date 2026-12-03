import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, ApiError, buildSnapshot, NO_SERVER, type FriendLists, type Person } from './lib/api'
import { useStore } from './store'

interface Social {
  /** undefined while checking, null when signed out. */
  me: Person | null | undefined
  lists: FriendLists | null
  offline: string
  /** Runs a request that returns the new friend lists. */
  change: (method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) => Promise<void>
  signIn: (mode: 'login' | 'register', details: { username: string; password: string; name: string }) => Promise<void>
  signOut: () => Promise<void>
  refresh: () => Promise<void>
}

const Context = createContext<Social | null>(null)

export function SocialProvider({ children }: { children: ReactNode }) {
  const { data, plan, now, notify } = useStore()
  const [me, setMe] = useState<Person | null | undefined>(undefined)
  const [lists, setLists] = useState<FriendLists | null>(null)
  const [offline, setOffline] = useState('')

  const forget = useCallback(() => {
    setMe(null)
    setLists(null)
  }, [])

  const refresh = useCallback(async () => {
    if (NO_SERVER) return forget()
    try {
      const { me } = await api<{ me: Person | null }>('GET', '/me')
      setOffline('')
      if (!me) return forget()
      setMe(me)
      setLists(await api<FriendLists>('GET', '/friends'))
    } catch (error) {
      setOffline((error as Error).message)
      setMe((current) => current ?? null)
    }
  }, [forget])

  useEffect(() => {
    refresh()
  }, [refresh])

  useEffect(() => {
    if (!me) return
    const id = setInterval(() => document.visibilityState === 'visible' && refresh(), 20_000)
    return () => clearInterval(id)
  }, [me, refresh])

  // Keep what friends can see in step with the plan.
  const snapshot = useMemo(
    () => (me && lists ? JSON.stringify(buildSnapshot(data, plan, now.date, lists.friends)) : ''),
    [me, lists, data, plan, now.date],
  )
  useEffect(() => {
    if (!snapshot) return
    const id = setTimeout(() => {
      api('PUT', '/snapshot', JSON.parse(snapshot)).catch((error: Error) => notify(`Friends are seeing an older plan. ${error.message}`))
    }, 800)
    return () => clearTimeout(id)
    // notify is recreated on each render; only a changed snapshot should upload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, me?.id])

  const expired = (error: unknown) => {
    if (error instanceof ApiError && error.status === 401) forget()
    throw error
  }

  const value: Social = {
    me,
    lists,
    offline,
    refresh,
    change: async (method, path, body) => {
      try {
        setLists(await api<FriendLists>(method, path, body))
      } catch (error) {
        expired(error)
      }
    },
    signIn: async (mode, details) => {
      const result = await api<{ me: Person }>('POST', `/${mode}`, details)
      setLists(await api<FriendLists>('GET', '/friends'))
      setMe(result.me)
    },
    signOut: async () => {
      await api('POST', '/logout').catch(() => {})
      forget()
    },
  }

  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useSocial() {
  const social = useContext(Context)
  if (!social) throw new Error('useSocial must be used inside SocialProvider')
  return social
}
