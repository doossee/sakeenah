import { describe, expect, it } from 'vitest'
import {
  addDays, answer, checkin, dueCards, empty, finishStep, isPaused, makePlan, merge, mmss, pendingCheckin, review, revive,
  saveMoment, streak, togglePause, writeNote,
} from '../src/lib/core'
import { href, parse } from '../src/lib/router'

describe('dates', () => {
  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
  it('formats times', () => {
    expect(mmss(0)).toBe('0:00')
    expect(mmss(460)).toBe('7:40')
    expect(mmss(3725)).toBe('1:02:05')
  })
})

describe('spaced review', () => {
  const today = '2026-12-16'
  it('climbs the ladder 1, 3, 7, 21 days when remembered', () => {
    let c = review(undefined, true, today)
    expect(c).toEqual({ step: 1, due: '2026-12-17' })
    c = review(c, true, c.due)
    expect(c.due).toBe('2026-12-20')
    c = review(c, true, c.due)
    expect(c.due).toBe('2026-12-27')
    c = review(c, true, c.due)
    expect(c.due).toBe('2027-01-17')
  })
  it('starts over tomorrow when forgotten', () => {
    const c = review({ step: 3, due: today }, false, today)
    expect(c).toEqual({ step: 0, due: '2026-12-17' })
  })
  it('lists only due cards, oldest first', () => {
    let s = answer(empty(), 'a', true, '2026-12-10')
    s = answer(s, 'b', false, '2026-12-14')
    s = answer(s, 'c', true, '2026-12-16')
    expect(dueCards(s, '2026-12-16')).toEqual(['a', 'b'])
  })
})

describe('streak', () => {
  it('counts consecutive days, and still counts yesterday before today is done', () => {
    let s = empty()
    for (const d of ['2026-12-13', '2026-12-14', '2026-12-15']) s = finishStep(s, 'l', 'step-' + d, d)
    expect(streak(s, '2026-12-15')).toBe(3)
    expect(streak(s, '2026-12-16')).toBe(3)
    expect(streak(s, '2026-12-17')).toBe(0)
  })
  it('undoes a pause started the same day', () => {
    let s = togglePause(empty(), '2026-12-16')
    expect(isPaused(s, '2026-12-16')).toBe(true)
    s = togglePause(s, '2026-12-16')
    expect(s.pauses).toEqual([])
    expect(isPaused(s, '2026-12-16')).toBe(false)
  })
  it('keeps the streak across a pause', () => {
    let s = empty()
    s = finishStep(s, 'l', 'a', '2026-12-10')
    s = finishStep(s, 'l', 'b', '2026-12-11')
    s = togglePause(s, '2026-12-12')
    s = togglePause(s, '2026-12-15') // pause covers 12th-14th
    s = finishStep(s, 'l', 'c', '2026-12-15')
    expect(s.pauses).toEqual([{ from: '2026-12-12', to: '2026-12-14' }])
    expect(streak(s, '2026-12-15')).toBe(3)
  })
})

describe('progress', () => {
  it('finishes a step once and records the day', () => {
    let s = finishStep(empty(), 'l1', 's1', '2026-12-16')
    const again = finishStep(s, 'l1', 's1', '2026-12-16')
    expect(again).toBe(s)
    s = finishStep(s, 'l1', 's2', '2026-12-16')
    expect(s.lessons.l1!.done).toEqual(['s1', 's2'])
    expect(s.days).toEqual(['2026-12-16'])
  })
  it('asks about yesterday only once a plan has existed for a day', () => {
    let s = makePlan(empty(), { lessonId: 'l', practiceId: 'p', text: 'x', prayer: 'bomdod' }, '2026-12-15')
    expect(pendingCheckin(s, '2026-12-15')).toBeUndefined()
    expect(pendingCheckin(s, '2026-12-16')).toBe('2026-12-15')
    s = checkin(s, '2026-12-15', true, '2026-12-16')
    expect(pendingCheckin(s, '2026-12-16')).toBeUndefined()
  })
  it('does not save the same moment twice', () => {
    const s = saveMoment(saveMoment(empty(), 'l', 100), 'l', 102)
    expect(s.saved).toHaveLength(1)
  })
  it('revives damaged or old storage as a valid state', () => {
    expect(revive(null).v).toBe(1)
    expect(revive({ v: 1, lessons: { a: { done: [], pos: 3 } } }).cards).toEqual({})
    expect(revive({ v: 9 }).lessons).toEqual({})
  })
})

describe('merge (this device + cloud)', () => {
  it('loses nothing done on either copy', () => {
    let phone = finishStep(empty(), 'l1', 's1', '2026-12-10')
    phone = answer(phone, 'q1', true, '2026-12-10')
    phone = writeNote(phone, '2026-12-10', 'private')
    let cloud = finishStep(empty(), 'l1', 's2', '2026-12-12')
    cloud = finishStep(cloud, 'l2', 's1', '2026-12-12')
    cloud = saveMoment(cloud, 'l2', 40)
    const m = merge(phone, cloud)
    expect(m.lessons.l1!.done.sort()).toEqual(['s1', 's2'])
    expect(m.lessons.l2!.done).toEqual(['s1'])
    expect(m.days).toEqual(['2026-12-10', '2026-12-12'])
    expect(m.cards.q1).toBeDefined()
    expect(m.saved).toHaveLength(1)
    expect(m.notes).toEqual({ '2026-12-10': 'private' })
  })
  it('an empty new device does not wipe the cloud', () => {
    const cloud = finishStep(empty(), 'l1', 's1', '2026-12-12')
    const fresh = { ...empty(), updated: Date.now() + 1000, lessons: { l1: { done: [], pos: 12 } } }
    expect(merge(fresh, cloud).lessons.l1!.done).toEqual(['s1'])
  })
})

describe('routes', () => {
  it('round-trips every route', () => {
    for (const r of [
      { name: 'kurs' }, { name: 'dars', lessonId: 'saodat-02', step: 'saodat-02-q2', t: 460 },
      { name: 'savol', lessonId: 'saodat-02', step: 'saodat-02-q2' }, { name: 'amal', lessonId: 'saodat-02' },
      { name: 'takrorlash' }, { name: 'profil' },
    ] as const) expect(parse(href(r))).toEqual({ ...r, ...(r.name === 'dars' ? {} : {}) })
  })
  it('ignores a malformed time', () => {
    expect(parse('#/dars/x?t=abc')).toEqual({ name: 'dars', lessonId: 'x', step: undefined, t: undefined })
  })
  it('falls back to the course for unknown paths', () => {
    expect(parse('#/nope')).toEqual({ name: 'kurs' })
    expect(parse('')).toEqual({ name: 'kurs' })
  })
})
