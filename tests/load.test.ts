// The published-content loader (src/content/load.ts) with a mocked fetch: everything loads, nothing is there,
// broken files, some lesson files missing; the merging rules; and where paths point.
import { describe, expect, it } from 'vitest'
import { checkIndex, checkLesson, loadCourse, markBundled, resolveUrl, type CourseIndex } from '../src/content/load'
import { SAODAT, splitSteps } from '../src/content/saodat'
import type { Lesson } from '../src/content/types'

const BASE = 'https://doossee.github.io/sakeenah/'
const DIR = `${BASE}content/saodat/`

const entry = (l: Lesson, ready: boolean, audio: string | null = null) =>
  ({ id: l.id, n: l.n, title: l.title, duration: l.duration, ready, audio })

function index(ready: Record<string, string | null> = {}): CourseIndex {
  return {
    schema: 1, id: 'saodat', title: 'Saodatning sabablari', author: 'Abdulloh domla', source: 'Ilmnuri',
    lessons: SAODAT.lessons.map((l) => entry(l, l.id in ready, ready[l.id] ?? null)),
  }
}

/** A lesson file as the pipeline writes it: real steps, a transcript, the author's text approved. */
function lessonFile(n: number, extra: Partial<Lesson> = {}): Lesson {
  const l = SAODAT.lessons[n - 1]!
  return {
    id: l.id, n, title: l.title, duration: l.duration,
    steps: [
      { id: `${l.id}-q1`, start: 0, end: 300, questions: [] },
      { id: `${l.id}-q2`, start: 300, end: l.duration, questions: [
        { kind: 'choice', id: `${l.id}-q2-1`, prompt: 'Savol?', options: ['a', 'b'], answer: 1, explain: 'izoh' },
      ] },
    ],
    transcript: [{ t: 0, text: 'Bismillah' }],
    quotes: [],
    practices: [{ id: `${l.id}-a1`, text: 'Men: …' }],
    draft: true,
    ...extra,
  }
}

/** fetch over a map url → body (string as is, else JSON); a missing url is a 404, `null` a network error. */
function mockFetch(files: Record<string, unknown>) {
  const asked: string[] = []
  const f = async (url: string): Promise<Response> => {
    asked.push(url)
    if (!(url in files)) return new Response('<!doctype html><title>404</title>', { status: 404 })
    const body = files[url]
    if (body === null) throw new TypeError('Failed to fetch')
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: 200 })
  }
  return { fetch: f, asked }
}

const load = (files: Record<string, unknown>) => {
  const m = mockFetch(files)
  return loadCourse(SAODAT, { fetch: m.fetch, base: BASE, split: splitSteps }).then((r) => ({ ...r, asked: m.asked }))
}

describe('resolveUrl', () => {
  it('resolves against the app folder, keeps full URLs', () => {
    expect(resolveUrl('audio/saodat-05.mp3', BASE)).toBe('https://doossee.github.io/sakeenah/audio/saodat-05.mp3')
    expect(resolveUrl('audio/x.mp3', 'https://doossee.github.io/sakeenah/index.html')).toBe('https://doossee.github.io/sakeenah/audio/x.mp3')
    expect(resolveUrl('audio/x.mp3', 'http://localhost:4173/#/dars/saodat-02')).toBe('http://localhost:4173/audio/x.mp3')
    expect(resolveUrl('https://cdn.example.org/a.mp3', BASE)).toBe('https://cdn.example.org/a.mp3')
  })
})

describe('loadCourse', () => {
  it('reads the index and only the ready lessons', async () => {
    const r = await load({
      [`${DIR}index.json`]: index({ 'saodat-02': null, 'saodat-05': 'audio/saodat-05.mp3' }),
      [`${DIR}saodat-02.json`]: lessonFile(2),
      [`${DIR}saodat-05.json`]: lessonFile(5, { audio: 'audio/saodat-05.mp3', draft: false }),
    })
    expect(r.origin).toBe('published')
    expect(r.problems).toEqual([])
    expect(r.asked.sort()).toEqual([`${DIR}index.json`, `${DIR}saodat-02.json`, `${DIR}saodat-05.json`])
    const c = r.course
    expect(c.lessons).toHaveLength(32)
    expect(c.lessons.map((l) => l.n)).toEqual(SAODAT.lessons.map((l) => l.n))
    const l5 = c.lessons[4]!
    expect(l5.soon).toBeUndefined()
    expect(l5.audio).toBe(`${BASE}audio/saodat-05.mp3`)
    expect(l5.steps.map((s) => s.id)).toEqual(['saodat-05-q1', 'saodat-05-q2'])
    expect(c.lessons[1]!.audio).toBeUndefined()
    expect(c.lessons[1]!.draft).toBe(true)
  })

  it('takes the audio from the index when the lesson file has none', async () => {
    const r = await load({ [`${DIR}index.json`]: index({ 'saodat-05': 'audio/saodat-05.mp3' }), [`${DIR}saodat-05.json`]: lessonFile(5) })
    expect(r.course.lessons[4]!.audio).toBe(`${BASE}audio/saodat-05.mp3`)
  })

  it('keeps the bundled title and steps of lessons not ready, marked soon, with nothing to show', async () => {
    const r = await load({ [`${DIR}index.json`]: index({ 'saodat-05': null }), [`${DIR}saodat-05.json`]: lessonFile(5) })
    const l1 = r.course.lessons[0]!
    const b1 = SAODAT.lessons[0]!
    expect(l1.soon).toBe(true)
    expect(l1.title).toBe(b1.title)
    expect(l1.steps.map((s) => [s.id, s.start, s.end])).toEqual(b1.steps.map((s) => [s.id, s.start, s.end]))
    expect(l1.audio).toBeUndefined()
    // the bundled sample of lesson 2 is not shown when the published index says it is not ready
    const l2 = r.course.lessons[1]!
    expect(l2.soon).toBe(true)
    expect(l2.transcript).toEqual([])
    expect(l2.practices).toEqual([])
    expect(l2.steps.every((s) => s.questions.length === 0)).toBe(true)
  })

  it('falls back to the bundled course when there is no index', async () => {
    const r = await load({})
    expect(r.origin).toBe('bundled')
    expect(r.problems[0]).toMatch(/404/)
    expect(r.course.lessons).toHaveLength(32)
    expect(r.course.lessons[1]!.transcript.length).toBeGreaterThan(0)
    expect(r.course.lessons[1]!.soon).toBeUndefined()
    expect(r.course.lessons[0]!.soon).toBe(true)
  })

  it('falls back on a network error', async () => {
    const r = await load({ [`${DIR}index.json`]: null })
    expect(r.origin).toBe('bundled')
    expect(r.problems[0]).toMatch(/Failed to fetch/)
  })

  it('falls back on a broken index: HTML from a dev server, bad JSON, a wrong shape, a newer schema', async () => {
    for (const body of ['<!doctype html><div id=root></div>', '{"schema": 1, "id": "sao', { schema: 1, id: 'saodat' },
      { ...index(), schema: 2 }, { ...index(), lessons: [] }]) {
      const r = await load({ [`${DIR}index.json`]: body })
      expect(r.origin).toBe('bundled')
      expect(r.course.lessons).toHaveLength(32)
    }
  })

  it('is partial when some lesson files fail: the bundled lesson stays, else soon', async () => {
    const r = await load({
      [`${DIR}index.json`]: index({ 'saodat-02': null, 'saodat-05': null, 'saodat-06': null, 'saodat-07': null }),
      // 02 missing: the bundled sample stays; 05 broken JSON; 06 the wrong lesson; 07 fine
      [`${DIR}saodat-05.json`]: '{"id": "saodat-05", ',
      [`${DIR}saodat-06.json`]: lessonFile(8),
      [`${DIR}saodat-07.json`]: lessonFile(7),
    })
    expect(r.origin).toBe('partial')
    expect(r.problems).toHaveLength(3)
    const [l2, l5, l6, l7] = [1, 4, 5, 6].map((i) => r.course.lessons[i]!) as [Lesson, Lesson, Lesson, Lesson]
    expect(l2).toBe(SAODAT.lessons[1])
    expect(l5.soon).toBe(true)
    expect(l6.soon).toBe(true)
    expect(l6.id).toBe('saodat-06')
    expect(l7.soon).toBeUndefined()
    expect(l7.transcript).toHaveLength(1)
  })

  it('takes course details and new lessons from the index, keeps bundled lessons it does not list', async () => {
    const idx = index({ 'saodat-33': null })
    idx.title = 'Saodatning sabablari (2-nashr)'
    idx.lessons = [...idx.lessons.slice(0, 30), { id: 'saodat-33', n: 33, title: 'Qo‘shimcha', duration: 700, ready: true, audio: null }]
    const r = await load({ [`${DIR}index.json`]: idx, [`${DIR}saodat-33.json`]: { ...lessonFile(1), id: 'saodat-33', n: 33, title: 'Qo‘shimcha', duration: 700,
      steps: [{ id: 'saodat-33-q1', start: 0, end: 700, questions: [] }] } })
    expect(r.origin).toBe('published')
    expect(r.course.title).toBe('Saodatning sabablari (2-nashr)')
    expect(r.course.lessons.map((l) => l.n)).toEqual([...Array.from({ length: 32 }, (_, i) => i + 1), 33])
    expect(r.course.lessons[31]!.title).toMatch(/^Xulosa/)
    expect(r.course.lessons[32]!.soon).toBeUndefined()
  })
})

describe('markBundled', () => {
  it('marks only bundled lessons without audio or text as soon', () => {
    const c = markBundled(SAODAT)
    expect(c.lessons.filter((l) => !l.soon).map((l) => l.id)).toEqual(['saodat-02'])
    expect(SAODAT.lessons[0]!.soon).toBeUndefined() // the bundled course itself is not changed
  })
})

describe('checkIndex / checkLesson', () => {
  it('accepts what the pipeline writes', () => {
    expect(checkIndex(index({ 'saodat-02': 'audio/saodat-02.mp3' }))).toBeNull()
    expect(checkLesson(lessonFile(3), 'saodat-03')).toBeNull()
  })
  it('rejects broken index entries', () => {
    const dup = index()
    dup.lessons.push(dup.lessons[0]!)
    expect(checkIndex(dup)).toMatch(/twice/)
    const noFlag = index() as unknown as { lessons: Record<string, unknown>[] }
    delete noFlag.lessons[3]!.ready
    expect(checkIndex(noFlag)).toMatch(/ready/)
  })
  it('rejects lessons the app could not play through', () => {
    const l = lessonFile(3)
    expect(checkLesson({ ...l, steps: [{ ...l.steps[0]!, end: 200 }, l.steps[1]!] })).toMatch(/follow/)
    expect(checkLesson({ ...l, steps: [l.steps[0]!] })).toMatch(/end/)
    expect(checkLesson({ ...l, quotes: [{ kind: 'ayah', at: 10, arabic: 'no arabic', meaning: 'm', source: 's' }] })).toMatch(/Arabic/)
    expect(checkLesson({ ...l, quotes: [{ kind: 'ayah', at: 9999, arabic: 'لَئِنْ', meaning: 'm', source: 's' }] })).toMatch(/outside/)
    const q = l.steps[1]!.questions[0]!
    expect(checkLesson({ ...l, steps: [l.steps[0]!, { ...l.steps[1]!, questions: [{ ...q, answer: 5 }] }] })).toMatch(/answer/)
    expect(checkLesson({ ...l, steps: [l.steps[0]!, { ...l.steps[1]!, questions: [q, q] }] })).toMatch(/twice/)
    const { draft: _d, ...noDraft } = l
    expect(checkLesson(noDraft)).toMatch(/draft/)
    expect(checkLesson({ ...l, sample: true, draft: false })).toMatch(/sample/)
    expect(checkLesson({ ...l, sample: true, draft: true })).toBeNull()
    expect(checkLesson(l, 'saodat-04')).toMatch(/holds/)
  })
})
