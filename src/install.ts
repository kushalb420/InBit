import { Capacitor } from '@capacitor/core'
import { useSyncExternalStore } from 'react'

/** True inside the Android app. */
export const NATIVE = Capacitor.isNativePlatform()

interface InstallPrompt extends Event {
  prompt: () => Promise<void>
}

let saved: InstallPrompt | null = null
const listeners = new Set<() => void>()
const set = (next: InstallPrompt | null) => {
  saved = next
  listeners.forEach((l) => l())
}

/** Call once at start-up: the browser may offer installation very early. */
export function setUpApp() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    set(event as InstallPrompt)
  })
  window.addEventListener('appinstalled', () => set(null))
  if (!NATIVE && import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {})
  }
}

/** A function that opens the install dialog, when this browser offers one. */
export function useInstall() {
  const prompt = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => saved,
  )
  return prompt && (() => prompt.prompt().then(() => set(null)))
}
