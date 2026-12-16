// Telegram Mini App bridge. Everything here is optional: outside Telegram (a browser, the installed app)
// each function does nothing and the app works the same.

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
  setHeaderColor?(color: string): void
  setBackgroundColor?(color: string): void
  BackButton?: TgButton
  CloudStorage?: TgCloud
  HapticFeedback?: { impactOccurred(s: 'light' | 'medium'): void; notificationOccurred(s: 'success' | 'error'): void }
  initData?: string
  version?: string
}

export function tg(): TgWebApp | undefined {
  const w = (window as unknown as { Telegram?: { WebApp?: TgWebApp } }).Telegram?.WebApp
  // the script also defines WebApp in an ordinary browser; initData is only filled inside Telegram
  return w && w.initData ? w : undefined
}

export function initTelegram(): void {
  const w = tg()
  if (!w) return
  w.ready()
  w.expand()
  w.setHeaderColor?.('#F3F6F4')
  w.setBackgroundColor?.('#F3F6F4')
  document.documentElement.classList.add('in-telegram')
}

let backHandler: (() => void) | undefined

/** Telegram's own back button (top left of the Mini App), shown on every screen but the home tabs. */
export function setBack(handler: (() => void) | undefined): void {
  const b = tg()?.BackButton
  if (!b) return
  if (backHandler) b.offClick(backHandler)
  backHandler = handler
  if (handler) {
    b.onClick(handler)
    b.show()
  } else b.hide()
}

export function haptic(kind: 'tap' | 'good' | 'bad'): void {
  const h = tg()?.HapticFeedback
  if (!h) return
  if (kind === 'tap') h.impactOccurred('light')
  else h.notificationOccurred(kind === 'good' ? 'success' : 'error')
}

/** Telegram keeps up to 4096 characters per key for each user: enough for progress, not for long notes. */
export function cloudSave(key: string, value: string): void {
  const c = tg()?.CloudStorage
  if (c && value.length <= 4096) c.setItem(key, value)
}

export function cloudLoad(key: string): Promise<string | undefined> {
  const c = tg()?.CloudStorage
  if (!c) return Promise.resolve(undefined)
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(undefined), 3000)
    c.getItem(key, (err, value) => {
      clearTimeout(timer)
      resolve(err ? undefined : value || undefined)
    })
  })
}
