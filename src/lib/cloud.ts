/**
 * Friends and sharing in Firestore. Who may read what is enforced by
 * firestore.rules, not by this file.
 *
 *   usernames/{username}          who owns a username
 *   users/{uid}                   name and username
 *   users/{uid}/shares/{friend}   what this person lets that friend see
 *   users/{uid}/shared/{part}     the saved timetable or gap plans
 *   links/{uidA_uidB}             a friend request or friendship
 */
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where, writeBatch, type Firestore } from 'firebase/firestore/lite'
import type { FriendDetail, FriendLists, Person, Sharing, Snapshot } from './share'

/** What a friend sees until the owner says otherwise: classes yes, gap plans no. */
const DEFAULT_SHARING: Sharing = { timetable: true, gaps: false }

export const pairId = (a: string, b: string) => (a < b ? `${a}_${b}` : `${b}_${a}`)

async function person(db: Firestore, uid: string): Promise<Person | null> {
  const found = await getDoc(doc(db, 'users', uid))
  return found.exists() ? { id: uid, name: found.get('name'), username: found.get('username') } : null
}

/** Returns this account's profile, creating it with a free username the first time. */
export async function ensureProfile(db: Firestore, uid: string, name: string): Promise<Person> {
  const shown = name.trim().slice(0, 40) || 'Student'
  const stem = shown.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'student'
  let last: unknown
  for (let attempt = 0; attempt < 4; attempt++) {
    const existing = await person(db, uid)
    if (existing) return existing
    const username = `${stem}${1000 + Math.floor(Math.random() * 9000)}`
    const batch = writeBatch(db)
    batch.set(doc(db, 'usernames', username), { uid })
    batch.set(doc(db, 'users', uid), { name: shown, username })
    try {
      await batch.commit()
      return { id: uid, name: shown, username }
    } catch (error) {
      // The username was taken, or the profile appeared meanwhile. Look again.
      last = error
    }
  }
  throw last
}

async function myLinks(db: Firestore, me: string) {
  const found = await getDocs(query(collection(db, 'links'), where('members', 'array-contains', me)))
  return found.docs.map((d) => ({
    other: (d.get('members') as string[]).find((m) => m !== me)!,
    from: d.get('from') as string,
    accepted: d.get('accepted') as boolean,
  }))
}

async function sharing(db: Firestore, owner: string, viewer: string): Promise<Sharing> {
  const found = await getDoc(doc(db, 'users', owner, 'shares', viewer))
  return found.exists() ? { timetable: found.get('timetable') === true, gaps: found.get('gaps') === true } : DEFAULT_SHARING
}

export async function friendLists(db: Firestore, me: string): Promise<FriendLists> {
  const lists: FriendLists = { friends: [], incoming: [], outgoing: [] }
  await Promise.all(
    (await myLinks(db, me)).map(async (link) => {
      const who = await person(db, link.other)
      if (!who) return
      if (!link.accepted) return void (link.from === me ? lists.outgoing : lists.incoming).push(who)
      const [iShare, theyShare] = await Promise.all([sharing(db, me, who.id), sharing(db, who.id, me)])
      lists.friends.push({ ...who, iShare, theyShare })
    }),
  )
  const byName = (a: Person, b: Person) => a.name.localeCompare(b.name)
  lists.friends.sort(byName)
  lists.incoming.sort(byName)
  lists.outgoing.sort(byName)
  return lists
}

export async function addFriend(db: Firestore, me: string, typed: string) {
  const username = typed.trim().toLowerCase().replace(/^@/, '')
  const nobody = 'No one has that username. Check the spelling.'
  if (!/^[a-z0-9_.]{3,30}$/.test(username)) throw new Error(nobody)
  const found = await getDoc(doc(db, 'usernames', username))
  if (!found.exists()) throw new Error(nobody)
  const other = found.get('uid') as string
  if (other === me) throw new Error('That is your own username.')

  const existing = (await myLinks(db, me)).find((l) => l.other === other)
  if (existing?.accepted) throw new Error('You are already friends.')
  // Asking someone who already asked you counts as saying yes.
  if (existing?.from === other) return accept(db, me, other)
  if (!existing) await setDoc(doc(db, 'links', pairId(me, other)), { members: [me, other].sort(), from: me, accepted: false })
}

export function accept(db: Firestore, me: string, other: string) {
  return updateDoc(doc(db, 'links', pairId(me, other)), { accepted: true })
}

/** Declines, cancels or unfriends, and forgets what each side had chosen to show. */
export function remove(db: Firestore, me: string, other: string) {
  const batch = writeBatch(db)
  batch.delete(doc(db, 'links', pairId(me, other)))
  batch.delete(doc(db, 'users', me, 'shares', other))
  batch.delete(doc(db, 'users', other, 'shares', me))
  return batch.commit()
}

/** Only ever changes what the signed-in student shows. */
export function setSharing(db: Firestore, me: string, friend: string, { timetable, gaps }: Sharing) {
  return setDoc(doc(db, 'users', me, 'shares', friend), { timetable, gaps })
}

export function publishSnapshot(db: Firestore, me: string, snapshot: Snapshot) {
  const updated = Date.now()
  const batch = writeBatch(db)
  batch.set(doc(db, 'users', me, 'shared', 'timetable'), { items: snapshot.timetable, updated })
  batch.set(doc(db, 'users', me, 'shared', 'gaps'), { items: snapshot.gaps, updated })
  return batch.commit()
}

export async function friendDetail(db: Firestore, me: string, friend: string): Promise<FriendDetail> {
  const allowed = await sharing(db, friend, me)
  // A part that is not allowed is never asked for; the rules would refuse it anyway.
  const read = async (part: 'timetable' | 'gaps') => (allowed[part] ? getDoc(doc(db, 'users', friend, 'shared', part)) : null)
  const [timetable, gaps] = await Promise.all([read('timetable'), read('gaps')])
  return {
    allowed,
    updated: timetable?.get('updated') ?? gaps?.get('updated') ?? null,
    timetable: timetable?.exists() ? timetable.get('items') : null,
    gaps: gaps?.exists() ? gaps.get('items') : null,
  }
}
