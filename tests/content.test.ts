// Checks every course file the way the pipeline's output must look before the app shows it.
import { describe, expect, it } from 'vitest'
import { SAODAT } from '../src/content/saodat'
import { shuffled } from '../src/screens/Savol'
import { nodeLabel } from '../src/screens/Kurs'

describe('Saodatning sabablari', () => {
  const c = SAODAT
  it('has the 32 lessons of the playlist in order', () => {
    expect(c.lessons).toHaveLength(32)
    c.lessons.forEach((l, i) => expect(l.n).toBe(i + 1))
    expect(c.lessons[0]!.title).toMatch(/^Muqaddima/)
    expect(c.lessons[31]!.title).toMatch(/^Xulosa/)
    expect(new Set(c.lessons.map((l) => l.id)).size).toBe(32)
  })
  it('covers each lesson with contiguous steps', () => {
    for (const l of c.lessons) {
      expect(l.steps[0]!.start).toBe(0)
      expect(l.steps.at(-1)!.end).toBe(l.duration)
      l.steps.forEach((s, i) => {
        expect(s.end).toBeGreaterThan(s.start)
        if (i) expect(s.start).toBe(l.steps[i - 1]!.end)
      })
    }
  })
  it('keeps ids unique and answers valid', () => {
    const ids = new Set<string>()
    for (const l of c.lessons)
      for (const s of l.steps) {
        expect(ids.has(s.id)).toBe(false)
        ids.add(s.id)
        for (const q of s.questions) {
          expect(ids.has(q.id)).toBe(false)
          ids.add(q.id)
          if (q.kind === 'choice') expect(q.answer).toBeLessThan(q.options.length)
          if (q.at !== undefined) expect(q.at).toBeLessThanOrEqual(l.duration)
        }
      }
  })
  it('places quotes inside their lesson and marks unreviewed content', () => {
    for (const l of c.lessons) {
      for (const q of l.quotes) {
        expect(q.at).toBeLessThan(l.duration)
        expect(q.arabic).toMatch(/[؀-ۿ]/)
        expect(q.source).toBeTruthy()
      }
    }
  })
  it('marks the sample lesson as draft (not reviewed by the author yet)', () => {
    for (const l of c.lessons) if (l.transcript.length || l.practices.length) expect(l.draft).toBe(true)
  })
  it('labels path nodes by cause number', () => {
    expect(nodeLabel('Muqaddima: Saodatning sabablari')).toBe('M')
    expect(nodeLabel('12-sabab: Taxir limondan shirin ichimlik tayyorlab ol')).toBe('12')
    expect(nodeLabel('Xulosa: Rozilik saodatdir')).toBe('X')
  })
})

describe('shuffled', () => {
  it('is a stable permutation', () => {
    const items = ['a', 'b', 'c', 'd', 'e']
    const x = shuffled(items, 'q1')
    expect([...x].sort()).toEqual(items)
    expect(shuffled(items, 'q1')).toEqual(x)
  })
})
