/**
 * Updates for the Android app. Each publish puts the new web build beside the
 * site; the app downloads it and switches to it, on the next start or when
 * asked. Only a change to the native side needs a new APK.
 */
import { App } from '@capacitor/app'
import { CapacitorUpdater, type BundleInfo } from '@capgo/capacitor-updater'
import { SITE } from './site'

/** The publishing run this build came from. 0 for a local build, which never updates itself. */
export const BUILD = Number(import.meta.env.VITE_BUILD ?? 0)

/** What app/update.json says is published. */
export interface Manifest {
  build: number
  /** The lowest versionName whose native side can run this build. */
  native: number
  checksum: string
}

export type Update = { kind: 'ready'; bundle: BundleInfo } | { kind: 'reinstall' } | null

export function decide(manifest: Manifest, build: number, native: number) {
  if (!build || !(manifest.build > build)) return 'none'
  return manifest.native > native ? 'reinstall' : 'update'
}

/** A downloaded build newer than the one running, if there is one. */
export async function downloaded() {
  const { bundles } = await CapacitorUpdater.list()
  return bundles
    .filter((b) => Number(b.version) > BUILD && (b.status === 'pending' || b.status === 'success'))
    .sort((a, b) => Number(b.version) - Number(a.version))[0]
}

/** Looks for a newer build and downloads it. */
export async function checkForUpdate(): Promise<Update> {
  const response = await fetch(`${SITE}app/update.json?t=${Date.now()}`, { cache: 'no-store' })
  if (!response.ok) return null
  const manifest = (await response.json()) as Manifest
  const native = Number((await App.getInfo()).version)
  const action = decide(manifest, BUILD, native)
  if (action === 'none') return null
  if (action === 'reinstall') return { kind: 'reinstall' }

  const version = String(manifest.build)
  const { bundles } = await CapacitorUpdater.list()
  const known = bundles.find((b) => b.version === version)
  // A build that failed to start here is not tried again.
  if (known?.status === 'error') return null
  if (known && known.status !== 'downloading') return { kind: 'ready', bundle: known }
  const bundle = await CapacitorUpdater.download({ url: `${SITE}app/bundle.zip?v=${version}`, version, checksum: manifest.checksum })
  return { kind: 'ready', bundle }
}
