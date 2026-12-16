// Telegram Mini App bridge. Everything here is optional: outside Telegram (a browser, the installed app), or on a client
// too old for a feature, each function does nothing and the app works the same. No call here may throw.

interface TgButton {
  show(): void
  hide(): void
  onClick(cb: () => void): void
  offClick(cb: () => void): void
}
interface TgCloud {
  getItem(key: string, cb: (err: string | null, value?: string) => void): void
  setItem(key: string, value: string, cb?: (err: string | null, ok?: boolean) => void): void
}
interface TgWebApp {
  ready(): void
  expand(): void
  isVersionAtLeast?(v: string): boolean
  setHeaderColor?(color: string): void
  setBackgroundColor?(color: string): void
  BackButton?: TgButton
  CloudStorage?: TgCloud
  HapticFeedback?: { impactOccurred(s: 'light' | 'medium'): void; notificationOccurred(s: 'success' | 'error'): void }
  initData?: string
}

export function tg(): TgWebApp | undefined {
  const w = (window as unknown as { Telegram?: { WebApp?: TgWebApp } }).Telegram?.WebApp
  // the script also defines WebApp in an ordinary browser; initData is only filled inside Telegram
  return w && w.initData ? w : undefined
}

const atLeast = (v: string) => {
  try {
    return !!tg()?.isVersionAtLeast?.(v)
  } catch {
    return false
  }
}

function safely(fn: () => void): void {
  try {
    fn()
  } catch {
    // an old client or a changed API: the feature is skipped
  }
}

let started = false
export function initTelegram(): void {
  const w = tg()
  if (!w || started) return
  started = true
  safely(() => w.ready())
  safely(() => w.expand())
  if (atLeast('6.9')) {
    safely(() => w.setHeaderColor?.('#F3F6F4'))
    safely(() => w.setBackgroundColor?.('#F3F6F4'))
  }
  document.documentElement.classList.add('in-telegram')
}

let backHandler: (() => void) | undefined

/** Telegram's own back button (top left of the Mini App), shown on every screen but the home tabs. */
export function setBack(handler: (() => void) | undefined): void {
  const b = tg()?.BackButton
  if (!b || !atLeast('6.1')) return
  safely(() => {
    if (backHandler) b.offClick(backHandler)
    backHandler = handler
    if (handler) {
      b.onClick(handler)
      b.show()
    } else b.hide()
  })
}

export function haptic(kind: 'tap' | 'good' | 'bad'): void {
  const h = tg()?.HapticFeedback
  if (!h || !atLeast('6.1')) return
  safely(() => (kind === 'tap' ? h.impactOccurred('light') : h.notificationOccurred(kind === 'good' ? 'success' : 'error')))
}

// ---------- CloudStorage ----------
// Telegram keeps up to 1024 keys per user, each value up to 4096 characters, keys of A-Z a-z 0-9 _ -.
// A long value is stored in parts: <key>_n holds the count, <key>_0 … the parts.

const PART = 4000
export const hasCloud = () => !!tg()?.CloudStorage && atLeast('6.9')

function get(key: string): Promise<{ ok: boolean; value?: string }> {
  return new Promise((resolve) => {
    const c = tg()?.CloudStorage
    if (!c) return resolve({ ok: false })
    const timer = setTimeout(() => resolve({ ok: false }), 5000)
    safely(() =>
      c.getItem(key, (err, value) => {
        clearTimeout(timer)
        resolve(err ? { ok: false } : { ok: true, value: value || undefined })
      }),
    )
  })
}

function set(key: string, value: string): void {
  const c = tg()?.CloudStorage
  if (c) safely(() => c.setItem(key, value, (err) => err && console.warn('CloudStorage', key, err)))
}

/** `ok` is false only when Telegram did not answer (offline, timeout): then the caller should try again later. */
export async function cloudLoad(key: string): Promise<{ ok: boolean; value?: string }> {
  if (!hasCloud()) return { ok: false }
  const n = await get(`${key}_n`)
  if (!n.ok) return { ok: false }
  const count = Number(n.value)
  if (!count) return { ok: true }
  const parts = await Promise.all(Array.from({ length: count }, (_, i) => get(`${key}_${i}`)))
  if (parts.some((p) => !p.ok)) return { ok: false }
  return { ok: true, value: parts.map((p) => p.value ?? '').join('') }
}

let lastSaved = ''
export function cloudSave(key: string, value: string): void {
  if (!hasCloud() || value === lastSaved) return
  const old = Math.ceil(lastSaved.length / PART)
  const count = Math.ceil(value.length / PART)
  for (let i = 0; i < count; i++) {
    const part = value.slice(i * PART, (i + 1) * PART)
    if (part !== lastSaved.slice(i * PART, (i + 1) * PART)) set(`${key}_${i}`, part)
  }
  for (let i = count; i < old; i++) set(`${key}_${i}`, '')
  set(`${key}_n`, String(count))
  lastSaved = value
}
