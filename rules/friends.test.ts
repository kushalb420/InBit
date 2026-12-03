/**
 * Runs the real friends code against Firebase's local emulators, with the real
 * rules. Skipped unless the emulators are running (see .github/workflows).
 */
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, createUserWithEmailAndPassword, inMemoryPersistence, initializeAuth } from 'firebase/auth'
import { collection, connectFirestoreEmulator, doc, getDoc, getDocs, getFirestore, setDoc, updateDoc, deleteDoc } from 'firebase/firestore/lite'
import { beforeAll, describe, expect, it } from 'vitest'
import { accept, addFriend, ensureProfile, friendDetail, friendLists, pairId, publishSnapshot, remove, setSharing } from '../src/lib/cloud'
import type { Snapshot } from '../src/lib/share'

const running = !!process.env.FIRESTORE_EMULATOR_HOST

/** A separate signed-in student with their own connection. */
async function student(name: string) {
  const app = initializeApp({ apiKey: 'emulator', projectId: 'demo-inbit' }, `${name}-${Math.random()}`)
  const auth = initializeAuth(app, { persistence: inMemoryPersistence })
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  const { user } = await createUserWithEmailAndPassword(auth, `${name.toLowerCase()}-${Date.now()}@example.test`, `pw-${Math.random()}`)
  const db = getFirestore(app)
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  const profile = await ensureProfile(db, user.uid, name)
  return { db, id: user.uid, username: profile.username }
}

const week: Snapshot = {
  timetable: [{ title: 'Maths', room: 'A1', weekday: 0, start: 540, end: 600 }],
  gaps: [{ date: '2026-12-07', start: 600, end: 660, kind: 'task', title: 'Revise' }],
}

describe.skipIf(!running)('friends and privacy', { timeout: 30_000 }, () => {
  let asha: Awaited<ReturnType<typeof student>>
  let ben: Awaited<ReturnType<typeof student>>
  let cara: Awaited<ReturnType<typeof student>>

  beforeAll(async () => {
    asha = await student('Asha')
    ben = await student('Ben')
    cara = await student('Cara')
    await publishSnapshot(asha.db, asha.id, week)
  }, 60_000)

  it('keeps one profile per account', async () => {
    expect((await ensureProfile(asha.db, asha.id, 'Someone else')).username).toBe(asha.username)
  })

  it('shows strangers nothing', async () => {
    await expect(getDoc(doc(ben.db, 'users', asha.id, 'shared', 'timetable'))).rejects.toThrow()
    await expect(getDocs(collection(ben.db, 'users'))).rejects.toThrow()
    await expect(getDocs(collection(ben.db, 'usernames'))).rejects.toThrow()
    await expect(getDocs(collection(ben.db, 'links'))).rejects.toThrow()
  })

  it('needs the other person to accept', async () => {
    await addFriend(asha.db, asha.id, `@${ben.username}`)
    expect((await friendLists(asha.db, asha.id)).outgoing.map((p) => p.id)).toEqual([ben.id])
    expect((await friendLists(ben.db, ben.id)).incoming.map((p) => p.id)).toEqual([asha.id])
    // Neither the sender nor an outsider can accept it.
    await expect(accept(asha.db, asha.id, ben.id)).rejects.toThrow()
    await expect(updateDoc(doc(cara.db, 'links', pairId(asha.id, ben.id)), { accepted: true })).rejects.toThrow()
    await expect(getDoc(doc(ben.db, 'users', asha.id, 'shared', 'timetable'))).rejects.toThrow()
    await accept(ben.db, ben.id, asha.id)
    expect((await friendLists(asha.db, asha.id)).friends.map((f) => f.id)).toEqual([ben.id])
  })

  it('shares the timetable but not gap plans with a new friend', async () => {
    const seen = await friendDetail(ben.db, ben.id, asha.id)
    expect(seen.timetable).toEqual(week.timetable)
    expect(seen.gaps).toBeNull()
    await expect(getDoc(doc(ben.db, 'users', asha.id, 'shared', 'gaps'))).rejects.toThrow()
  })

  it('lets the owner choose for each friend separately', async () => {
    await addFriend(cara.db, cara.id, asha.username)
    // Asking back counts as yes.
    await addFriend(asha.db, asha.id, cara.username)
    await setSharing(asha.db, asha.id, ben.id, { timetable: false, gaps: false })
    await setSharing(asha.db, asha.id, cara.id, { timetable: true, gaps: true })

    expect(await friendDetail(ben.db, ben.id, asha.id)).toMatchObject({ timetable: null, gaps: null })
    await expect(getDoc(doc(ben.db, 'users', asha.id, 'shared', 'timetable'))).rejects.toThrow()
    expect((await friendDetail(cara.db, cara.id, asha.id)).gaps).toEqual(week.gaps)
  })

  it('does not let a friend change or reset what they are shown', async () => {
    const choice = doc(ben.db, 'users', asha.id, 'shares', ben.id)
    await expect(setDoc(choice, { timetable: true, gaps: true })).rejects.toThrow()
    await expect(deleteDoc(choice)).rejects.toThrow()
    await expect(setDoc(doc(ben.db, 'users', asha.id, 'shared', 'gaps'), { items: [], updated: 1 })).rejects.toThrow()
  })

  it('ends access when the friendship is removed', async () => {
    await remove(cara.db, cara.id, asha.id)
    await expect(getDoc(doc(cara.db, 'users', asha.id, 'shared', 'timetable'))).rejects.toThrow()
    expect((await friendLists(asha.db, asha.id)).friends.map((f) => f.id)).toEqual([ben.id])
  })
})
