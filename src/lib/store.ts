// The progress store: one State in localStorage, mirrored to Telegram's CloudStorage inside the Mini App,
// read by components through useStore().
//
// Cloud rules: nothing is written to the cloud before its copy has been read (else a new phone's empty state would
// overwrite the user's progress), and the two copies are merged, never one thrown away (core.merge).
import { useSyncExternalStore } from 'react'
import { merge, revive, type State } from './core'
import { cloudLoad, cloudSave, hasCloud } from './telegram'

const KEY = 'sakeenah:v1'
const CLOUD_KEY = 'sakeenah_v1' // Telegram allows only A-Z a-z 0-9 _ - in keys
let state: State = load()
let cloudRead = false
const listeners = new Set<() => void>()

function load(): State {
  try {
    return revive(JSON.parse(localStorage.getItem(KEY) || 'null'))
  } catch {
    return revive(null)
  }
}

/** The part worth syncing: notes stay on the device (private). */
const forCloud = (s: State) => JSON.stringify({ ...s, notes: {} })

function persist(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // storage full or blocked: progress lives until the app is closed
  }
  if (cloudRead) cloudSave(CLOUD_KEY, forCloud(state))
}

export function getState(): State {
  return state
}

export function update(change: (s: State) => State): void {
  // another tab (or a page that was open before) may have saved since: build on the newest copy, never over it
  const stored = load()
  if (stored.updated > state.updated) state = stored
  const next = change(state)
  if (next === state) return
  state = next
  persist()
  listeners.forEach((l) => l())
}

export function useStore(): State {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => {
        listeners.delete(cb)
      }
    },
    () => state,
  )
}

// another tab or window of the website changed the progress: take it, so the two do not overwrite each other
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return
    state = load()
    listeners.forEach((l) => l())
  })

/** Inside Telegram: read the cloud copy, merge it with this device's, and from then on keep the cloud up to date.
 *  If Telegram does not answer, try again a little later (and whenever the app comes back to the screen). */
export async function syncFromCloud(attempt = 0): Promise<void> {
  if (cloudRead || !hasCloud()) return
  const got = await cloudLoad(CLOUD_KEY)
  if (!got.ok) {
    if (attempt < 5) setTimeout(() => void syncFromCloud(attempt + 1), 5000 * (attempt + 1))
    return
  }
  cloudRead = true
  if (got.value) {
    try {
      state = merge(state, revive(JSON.parse(got.value)))
      listeners.forEach((l) => l())
    } catch {
      // a damaged cloud copy: this device's copy replaces it
    }
  }
  persist()
}

if (typeof document !== 'undefined')
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncFromCloud()
  })

export function resetAll(): void {
  update(() => ({ ...revive(null), updated: Date.now() }))
}
