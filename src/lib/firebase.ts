/** Connects to the InBit Firebase project. Loaded after the app has started. */
import { initializeApp } from 'firebase/app'
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth'
import { getFirestore } from 'firebase/firestore/lite'

export * from './cloud'

// These identify the project and are meant to be public. firestore.rules protects the data.
const app = initializeApp({
  apiKey: 'AIzaSyArzhHTo4A_Xr1YVVFc-IL6rMpc4R7xvX0',
  authDomain: 'inbit-edc98.firebaseapp.com',
  projectId: 'inbit-edc98',
  appId: '1:823240889930:web:e19d9cf0bec28374c0f8b3',
})

// No pop-up machinery here: it is passed only when Google is chosen, which the Android app never does.
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })
export const db = getFirestore(app)

/** The name typed at sign-up, which the new account does not carry yet when it first appears. */
let typedName = ''

export const watch = (changed: (user: User | null) => void) => onAuthStateChanged(auth, changed)

export const nameFor = (user: User) => typedName || user.displayName || 'Student'

export async function register(name: string, email: string, password: string) {
  typedName = name.trim()
  const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password)
  await updateProfile(user, { displayName: typedName })
}

export async function login(email: string, password: string) {
  typedName = ''
  await signInWithEmailAndPassword(auth, email.trim(), password)
}

export async function google() {
  typedName = ''
  await signInWithPopup(auth, new GoogleAuthProvider(), browserPopupRedirectResolver)
}

/** Finishes a sign-in that went to Google and back in the same window. */
export async function googleToken(token: string) {
  typedName = ''
  await signInWithCredential(auth, GoogleAuthProvider.credential(token))
}

export const resetPassword = (email: string) => sendPasswordResetEmail(auth, email.trim())

export const logout = () => signOut(auth)
