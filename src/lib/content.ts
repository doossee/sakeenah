// The course being shown, read by components through useCourse(): the bundled course until the published content
// (content/load.ts) has loaded, then that, once per start. Progress lives in the store (lib/store.ts) by lesson and
// step id, so swapping the course never touches it.
//
// No flash: for a short while (WAIT_MS) the app waits for the content instead of drawing the bundled course and then
// redrawing; the service worker answers content/** from its cache at once, so normally the wait is not seen. A slow
// first start without that cache shows the bundled course after WAIT_MS and swaps when the content arrives.
import { useSyncExternalStore } from 'react'
import { loadCourse, markBundled, type Loaded } from '../content/load'
import { SAODAT, splitSteps } from '../content/saodat'
import type { Course } from '../content/types'

const WAIT_MS = 1200
const FETCH_MS = 15000

let loaded: Loaded = { course: markBundled(SAODAT), origin: 'bundled', problems: [] }
let waiting = true
let started = false
const listeners = new Set<() => void>()
let snapshot = { course: loaded.course, waiting }

function publish(): void {
  snapshot = { course: loaded.course, waiting }
  listeners.forEach((l) => l())
}

const timed: typeof fetch = (url, init) =>
  fetch(url, { ...init, signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(FETCH_MS) : undefined })

/** Starts loading the published course (once); safe to call more than once. */
export function startContent(): void {
  if (started || typeof window === 'undefined') return
  started = true
  setTimeout(() => {
    if (waiting) { waiting = false; publish() }
  }, WAIT_MS)
  void loadCourse(SAODAT, { fetch: timed, base: document.baseURI, split: splitSteps }).then((got) => {
    if (got.problems.length) console.info(`content (${got.origin}):`, got.problems.join('; '))
    loaded = got
    waiting = false
    publish()
  })
}

/** The course to show, and whether the app is still in its short wait for the published content. */
export function useCourse(): { course: Course; waiting: boolean } {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => {
        listeners.delete(cb)
      }
    },
    () => snapshot,
  )
}
