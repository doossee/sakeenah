// Hash routes: they work from any folder and inside the Telegram Mini App without server rules.
import { useSyncExternalStore } from 'react'

export type Route =
  | { name: 'kurs' }
  | { name: 'dars'; lessonId: string; step?: string; t?: number }
  | { name: 'savol'; lessonId: string; step: string }
  | { name: 'amal'; lessonId?: string }
  | { name: 'takrorlash' }
  | { name: 'profil' }

export function parse(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?')
  const q = new URLSearchParams(query)
  const [a, b, c] = path.split('/').filter(Boolean)
  const t = q.get('t')
  switch (a) {
    case 'dars':
      return b ? { name: 'dars', lessonId: b, step: c, t: t && Number.isFinite(Number(t)) && Number(t) >= 0 ? Number(t) : undefined } : { name: 'kurs' }
    case 'savol':
      return b && c ? { name: 'savol', lessonId: b, step: c } : { name: 'kurs' }
    case 'amal':
      return { name: 'amal', lessonId: b }
    case 'takrorlash':
      return { name: 'takrorlash' }
    case 'profil':
      return { name: 'profil' }
    default:
      return { name: 'kurs' }
  }
}

export function href(r: Route): string {
  switch (r.name) {
    case 'kurs':
      return '#/'
    case 'dars':
      return `#/dars/${r.lessonId}${r.step ? '/' + r.step : ''}${r.t !== undefined ? '?t=' + Math.round(r.t) : ''}`
    case 'savol':
      return `#/savol/${r.lessonId}/${r.step}`
    case 'amal':
      return `#/amal${r.lessonId ? '/' + r.lessonId : ''}`
    default:
      return `#/${r.name}`
  }
}

export const go = (r: Route) => {
  window.location.hash = href(r)
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(
    (cb) => {
      window.addEventListener('hashchange', cb)
      return () => window.removeEventListener('hashchange', cb)
    },
    () => window.location.hash,
  )
  return parse(hash)
}
