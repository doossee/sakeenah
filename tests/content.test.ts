// Checks every course file the way the pipeline's output must look before the app shows it: the bundled course
// (src/content/saodat.ts) and every published file under public/content/** (written by the pipeline's publish).
import { describe, expect, it } from 'vitest'
import { checkIndex, checkLesson, mergeCourse, type CourseIndex } from '../src/content/load'
import { SAODAT, splitSteps } from '../src/content/saodat'
import type { Course, Lesson } from '../src/content/types'
import { shuffled } from '../src/screens/Savol'
import { nodeLabel } from '../src/screens/Kurs'

function checkCourse(c: Course) {
  it('has its lessons in playlist order with unique ids', () => {
    c.lessons.forEach((l, i) => expect(l.n).toBe(i + 1))
    expect(new Set(c.lessons.map((l) => l.id)).size).toBe(c.lessons.length)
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
  it('places quotes inside their lesson, with Arabic text and a source', () => {
    for (const l of c.lessons) {
      for (const q of l.quotes) {
        expect(q.at).toBeLessThan(l.duration)
        expect(q.arabic).toMatch(/[؀-ۿ]/)
        expect(q.source).toBeTruthy()
        expect(q.meaning).toBeTruthy()
      }
    }
  })
  it('passes the checks the app applies when it loads a lesson file', () => {
    for (const l of c.lessons) if (!l.soon) expect(checkLesson(l, l.id)).toBeNull()
  })
}

describe('Saodatning sabablari (bundled)', () => {
  const c = SAODAT
  checkCourse(c)
  it('has the 32 lessons of the playlist', () => {
    expect(c.lessons).toHaveLength(32)
    expect(c.lessons[0]!.title).toMatch(/^Muqaddima/)
    expect(c.lessons[31]!.title).toMatch(/^Xulosa/)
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

// public/content/<course>/index.json + <lesson id>.json, as course.py publish writes them (read by Vite's glob)
const PUBLISHED = import.meta.glob<unknown>('../public/content/*/*.json', { eager: true, import: 'default' })
const bundledCourses: Record<string, Course> = { [SAODAT.id]: SAODAT }
const folders = [...new Set(Object.keys(PUBLISHED).map((p) => p.split('/').at(-2)!))].sort()

describe('published content', () => {
  it('exists for the first course', () => expect(folders).toContain('saodat'))
})

for (const folder of folders) {
  const inFolder = Object.entries(PUBLISHED).filter(([p]) => p.split('/').at(-2) === folder)
  const index = inFolder.find(([p]) => p.endsWith('/index.json'))?.[1] as CourseIndex
  const files = new Map(inFolder.filter(([p]) => !p.endsWith('/index.json'))
    .map(([p, l]): [string, Lesson] => [p.split('/').at(-1)!.replace(/\.json$/, ''), l as Lesson]))

  describe(`public/content/${folder}`, () => {
    it('has a valid index for this folder', () => {
      expect(checkIndex(index)).toBeNull()
      expect(index.id).toBe(folder)
      index.lessons.forEach((l, i) => expect(l.n).toBe(i + 1))
    })
    it('has a valid file for every ready lesson, and no other lesson files', () => {
      const ready = index.lessons.filter((l) => l.ready).map((l) => l.id).sort()
      expect([...files.keys()].sort()).toEqual(ready)
      for (const [id, l] of files) {
        expect(checkLesson(l, id)).toBeNull()
        const entry = index.lessons.find((e) => e.id === id)!
        expect(l.n).toBe(entry.n)
        expect(l.duration).toBe(entry.duration)
        expect(l.soon).toBeUndefined()
      }
    })
    it('marks unreviewed lessons as draft', () => {
      for (const l of files.values()) if (l.practices.length || l.steps.some((s) => s.questions.length)) expect(typeof l.draft).toBe('boolean')
      // placeholder text (the bundled sample copied here until the first publish) is always labelled
      for (const l of files.values()) if (l.sample) expect(l.draft).toBe(true)
    })
    it('points lesson audio into the app folder or at a full URL', () => {
      for (const e of index.lessons) if (e.audio) expect(e.audio).toMatch(/^(audio\/[\w-]+\.mp3|https:\/\/.+)$/)
      for (const l of files.values()) if (l.audio) expect(l.audio).toMatch(/^(audio\/[\w-]+\.mp3|https:\/\/.+)$/)
    })
  })
  const bundled = bundledCourses[folder] ?? { id: folder, title: '', author: '', source: '', lessons: [] }
  describe(`public/content/${folder} merged with the bundled course`, () => {
    checkCourse(mergeCourse(bundled, index, files, 'https://example.org/app/', splitSteps))
  })
}

describe('shuffled', () => {
  it('is a stable permutation', () => {
    const items = ['a', 'b', 'c', 'd', 'e']
    const x = shuffled(items, 'q1')
    expect([...x].sort()).toEqual(items)
    expect(shuffled(items, 'q1')).toEqual(x)
  })
})
