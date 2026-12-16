// The progress store: one State in localStorage, mirrored to Telegram's CloudStorage inside the Mini App
// (the newer copy wins), read by components through useStore().
import { useSyncExternalStore } from 'react'
import { revive, type State } from './core'
import { cloudLoad, cloudSave } from './telegram'

const KEY = 'sakeenah:v1'
let state: State = load()
const listeners = new Set<() => void>()

function load(): State {
  try {
    return revive(JSON.parse(localStorage.getItem(KEY) || 'null'))
  } catch {
    return revive(null)
  }
}

/** The part worth syncing: notes stay on the device (private, and too long for CloudStorage). */
const forCloud = (s: State) => JSON.stringify({ ...s, notes: {} })

export function getState(): State {
  return state
}

export function update(change: (s: State) => State): void {
  const next = change(state)
  if (next === state) return
  state = next
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // storage full or blocked: progress lives until the app is closed
  }
  cloudSave(KEY, forCloud(state))
  listeners.forEach((l) => l())
}

export function useStore(): State {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state,
  )
}

/** On start inside Telegram: take the cloud copy if it is newer (the user switched phones). */
export async function syncFromCloud(): Promise<void> {
  const raw = await cloudLoad(KEY)
  if (!raw) return
  try {
    const remote = revive(JSON.parse(raw))
    if (remote.updated > state.updated) update(() => ({ ...remote, notes: state.notes }))
  } catch {
    // a damaged copy is ignored
  }
}

export function resetAll(): void {
  update(() => revive(null))
}
