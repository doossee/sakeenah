// Pure logic: the user's progress, spaced review and the soft streak. No DOM, no storage: tested in tests/core.test.ts.
import type { Prayer } from '../content/types'

export interface Card {
  /** local date it is due, YYYY-MM-DD */
  due: string
  /** rung on the review ladder */
  step: number
}

export interface Plan {
  lessonId: string
  practiceId: string
  text: string
  prayer: Prayer
  /** the day the plan was made */
  since: string
}

export interface State {
  v: 1
  /** when this state last changed, ms; the newer copy wins when syncing */
  updated: number
  /** per lesson: ids of finished steps and the last position, seconds */
  lessons: Record<string, { done: string[]; pos: number }>
  /** questions already answered once become review cards */
  cards: Record<string, Card>
  plan?: Plan
  /** day → whether the plan's practice was done that day */
  checkins: Record<string, boolean>
  /** days with any learning, sorted */
  days: string[]
  /** streak pauses, inclusive; an open one has no `to` */
  pauses: { from: string; to?: string }[]
  /** "save this moment" */
  saved: { lessonId: string; t: number }[]
  speed: number
  /** day → the evening reflection (muhosaba), private */
  notes: Record<string, string>
}

export const empty = (): State => ({
  v: 1, updated: 0, lessons: {}, cards: {}, checkins: {}, days: [], pauses: [], saved: [], speed: 1, notes: {},
})

/** Local calendar day. */
export function dayKey(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  return dayKey(new Date(y, m - 1, d + n))
}

// ---------- spaced review ----------

/** Days until the next review on each rung: 1, 3, 7, 21, 60. */
export const LADDER = [1, 3, 7, 21, 60]

export function review(card: Card | undefined, good: boolean, today: string): Card {
  if (!good || !card) return { step: good ? 1 : 0, due: addDays(today, LADDER[0]!) }
  const step = Math.min(card.step + 1, LADDER.length)
  return { step, due: addDays(today, LADDER[Math.min(card.step, LADDER.length - 1)]!) }
}

export function dueCards(s: State, today: string): string[] {
  return Object.entries(s.cards).filter(([, c]) => c.due <= today).sort((a, b) => a[1].due.localeCompare(b[1].due))
    .map(([id]) => id)
}

// ---------- streak ----------

function paused(s: State, day: string): boolean {
  return s.pauses.some((p) => p.from <= day && (!p.to || day <= p.to))
}

/** Consecutive learning days up to today (or yesterday, if today has nothing yet). Paused days neither count
 *  nor break it. One review card is enough for a day. */
export function streak(s: State, today: string): number {
  const days = new Set(s.days)
  let day = days.has(today) || paused(s, today) ? today : addDays(today, -1)
  let n = 0
  for (let guard = 0; guard < 3660; guard++) {
    if (days.has(day)) n++
    else if (!paused(s, day)) break
    day = addDays(day, -1)
  }
  return n
}

export const isPaused = (s: State, today: string) => paused(s, today)

// ---------- changes ----------

const touch = (s: State, today: string): State =>
  ({ ...s, updated: Date.now(), days: s.days.includes(today) ? s.days : [...s.days, today].sort() })

export function finishStep(s: State, lessonId: string, stepId: string, today: string): State {
  const l = s.lessons[lessonId] ?? { done: [], pos: 0 }
  if (l.done.includes(stepId)) return s
  return touch({ ...s, lessons: { ...s.lessons, [lessonId]: { ...l, done: [...l.done, stepId] } } }, today)
}

export function setPosition(s: State, lessonId: string, pos: number): State {
  const l = s.lessons[lessonId] ?? { done: [], pos: 0 }
  return { ...s, updated: Date.now(), lessons: { ...s.lessons, [lessonId]: { ...l, pos } } }
}

export function answer(s: State, questionId: string, good: boolean, today: string): State {
  return touch({ ...s, cards: { ...s.cards, [questionId]: review(s.cards[questionId], good, today) } }, today)
}

export function makePlan(s: State, plan: Omit<Plan, 'since'>, today: string): State {
  return touch({ ...s, plan: { ...plan, since: today } }, today)
}

export function checkin(s: State, day: string, done: boolean, today: string): State {
  return touch({ ...s, checkins: { ...s.checkins, [day]: done } }, today)
}

/** The day whose practice we should ask about: yesterday, if the plan existed then and it is not answered. */
export function pendingCheckin(s: State, today: string): string | undefined {
  const y = addDays(today, -1)
  return s.plan && s.plan.since <= y && !(y in s.checkins) ? y : undefined
}

export function togglePause(s: State, today: string): State {
  const open = s.pauses.findIndex((p) => !p.to)
  const pauses = [...s.pauses]
  if (open < 0) pauses.push({ from: today })
  else if (pauses[open]!.from >= today) pauses.splice(open, 1) // started today: undo it
  else pauses[open] = { from: pauses[open]!.from, to: addDays(today, -1) }
  return { ...s, updated: Date.now(), pauses }
}

export function saveMoment(s: State, lessonId: string, t: number): State {
  if (s.saved.some((m) => m.lessonId === lessonId && Math.abs(m.t - t) < 5)) return s
  return { ...s, updated: Date.now(), saved: [...s.saved, { lessonId, t: Math.round(t) }] }
}

export function writeNote(s: State, day: string, text: string): State {
  return { ...s, updated: Date.now(), notes: { ...s.notes, [day]: text } }
}

/** Two copies of the progress (this device and the cloud) as one: nothing done on either is lost.
 *  Sets are joined; for single values the more recently changed copy wins. Notes always stay `local`'s. */
export function merge(local: State, remote: State): State {
  const [newer, older] = remote.updated > local.updated ? [remote, local] : [local, remote]
  const lessons: State['lessons'] = {}
  for (const id of new Set([...Object.keys(local.lessons), ...Object.keys(remote.lessons)])) {
    const a = newer.lessons[id], b = older.lessons[id]
    lessons[id] = { done: [...new Set([...(a?.done ?? []), ...(b?.done ?? [])])], pos: (a ?? b)!.pos }
  }
  const cards: State['cards'] = { ...older.cards }
  for (const [id, c] of Object.entries(newer.cards)) {
    const o = cards[id]
    cards[id] = !o || c.due >= o.due ? c : o
  }
  const saved = [...newer.saved]
  for (const m of older.saved) if (!saved.some((x) => x.lessonId === m.lessonId && Math.abs(x.t - m.t) < 5)) saved.push(m)
  return {
    ...newer,
    updated: Math.max(local.updated, remote.updated),
    lessons, cards, saved,
    plan: newer.plan ?? older.plan,
    checkins: { ...older.checkins, ...newer.checkins },
    days: [...new Set([...local.days, ...remote.days])].sort(),
    notes: local.notes,
  }
}

/** Whatever is stored, as a valid State (older or damaged copies included). */
export function revive(raw: unknown): State {
  const base = empty()
  if (!raw || typeof raw !== 'object' || (raw as State).v !== 1) return base
  const r = raw as Partial<State>
  return {
    ...base, ...r, v: 1,
    lessons: r.lessons ?? {}, cards: r.cards ?? {}, checkins: r.checkins ?? {}, days: r.days ?? [],
    pauses: r.pauses ?? [], saved: r.saved ?? [], notes: r.notes ?? {}, speed: r.speed ?? 1, updated: r.updated ?? 0,
  }
}

export function mmss(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`
}
