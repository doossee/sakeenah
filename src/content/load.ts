// Course content published by the lecture pipeline (`course.py build` + `publish` in the obsidian repo), read at start:
//
//   content/<course>/index.json     {"schema": 1, "id", "title", "author", "source",
//                                    "lessons": [{"id", "n", "title", "duration", "ready", "audio": "audio/<id>.mp3" | null}]}
//   content/<course>/<lessonId>.json one Lesson (types.ts), for every lesson the index marks ready
//
// Paths are relative to the app's own folder (the site root on GitHub Pages, any folder elsewhere); so is a lesson's
// audio ("audio/<id>.mp3"), unless it is a full URL. All ready lessons are read at start: they are small, the course
// path needs their steps for progress, and review cards need their questions.
//
// The bundled course (saodat.ts) is the fallback: without an index (first start offline, a broken file) the app shows
// it as it is. With an index, its lessons replace the bundled ones; a lesson not ready yet keeps the bundled title and
// steps and is marked `soon` ("Tez orada"), as is a ready lesson whose file could not be read and that has no bundled
// content. Nothing here touches the window: fetch and the base URL come in as arguments.
import type { Course, Lesson, Step } from './types'

export const SCHEMA = 1

export interface IndexLesson {
  id: string
  n: number
  title: string
  duration: number
  ready: boolean
  audio: string | null
}

export interface CourseIndex {
  schema: number
  id: string
  title: string
  author: string
  source: string
  lessons: IndexLesson[]
}

/** Where the course came from: 'published' (index + its lessons), 'partial' (index, some lesson files failed),
 *  'bundled' (no usable index). */
export type Origin = 'published' | 'partial' | 'bundled'

export interface Loaded {
  course: Course
  origin: Origin
  /** what went wrong, for the console; empty when everything loaded */
  problems: string[]
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>

/** A path from a content file made absolute against the app's base URL; full URLs stay as they are. */
export function resolveUrl(path: string, base: string): string {
  return new URL(path, base).href
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const isStr = (x: unknown): x is string => typeof x === 'string'

/** Why this is not a usable index, or null. */
export function checkIndex(x: unknown): string | null {
  if (!isObj(x)) return 'index is not an object'
  if (x.schema !== SCHEMA) return `index schema ${String(x.schema)}, the app reads ${SCHEMA}`
  for (const k of ['id', 'title', 'author', 'source']) if (!isStr(x[k]) || !x[k]) return `index has no ${k}`
  if (!Array.isArray(x.lessons) || !x.lessons.length) return 'index has no lessons'
  const ids = new Set<string>()
  for (const l of x.lessons as unknown[]) {
    if (!isObj(l) || !isStr(l.id) || !l.id) return 'index lesson without id'
    if (ids.has(l.id)) return `index lists ${l.id} twice`
    ids.add(l.id)
    if (!isNum(l.n) || !isStr(l.title) || !isNum(l.duration) || l.duration <= 0) return `index ${l.id}: bad n, title or duration`
    if (typeof l.ready !== 'boolean') return `index ${l.id}: no ready flag`
    if (l.audio !== null && l.audio !== undefined && !isStr(l.audio)) return `index ${l.id}: bad audio`
  }
  return null
}

/** Why this lesson file cannot be shown, or null. The same rules tests/content.test.ts applies to every course file. */
export function checkLesson(x: unknown, id?: string): string | null {
  if (!isObj(x)) return 'lesson is not an object'
  const name = isStr(x.id) ? x.id : '?'
  if (id !== undefined && x.id !== id) return `${id}: the file holds ${name}`
  if (!isStr(x.id) || !isNum(x.n) || !isStr(x.title) || !x.title) return `${name}: bad id, n or title`
  if (!isNum(x.duration) || x.duration <= 0) return `${name}: bad duration`
  if (x.audio !== undefined && !isStr(x.audio)) return `${name}: bad audio`
  if (!Array.isArray(x.steps) || !x.steps.length) return `${name}: no steps`
  for (const k of ['transcript', 'quotes', 'practices']) if (!Array.isArray(x[k])) return `${name}: no ${k}`
  const duration = x.duration
  const ids = new Set<string>()
  const steps = x.steps as unknown[]
  for (const [i, s] of steps.entries()) {
    if (!isObj(s) || !isStr(s.id) || !isNum(s.start) || !isNum(s.end) || !Array.isArray(s.questions)) return `${name}: bad step ${i + 1}`
    if (s.end <= s.start) return `${name}: step ${s.id} ends before it starts`
    const prev = steps[i - 1] as Step | undefined
    if (i === 0 ? s.start !== 0 : s.start !== prev!.end) return `${name}: step ${s.id} does not follow the one before`
    if (ids.has(s.id)) return `${name}: id ${s.id} twice`
    ids.add(s.id)
    for (const q of s.questions as unknown[]) {
      if (!isObj(q) || !isStr(q.id) || !isStr(q.prompt)) return `${name}: bad question in ${s.id}`
      if (ids.has(q.id)) return `${name}: id ${q.id} twice`
      ids.add(q.id)
      if (q.kind === 'choice') {
        if (!Array.isArray(q.options) || !q.options.every(isStr) || !isNum(q.answer) || q.answer < 0 || q.answer >= q.options.length || !isStr(q.explain))
          return `${name}: question ${q.id}: bad options or answer`
      } else if (q.kind === 'order') {
        if (!Array.isArray(q.items) || q.items.length < 2 || !q.items.every(isStr)) return `${name}: question ${q.id}: bad items`
      } else return `${name}: question ${q.id}: unknown kind`
      if (q.at !== undefined && (!isNum(q.at) || q.at < 0 || q.at > duration)) return `${name}: question ${q.id}: at outside the lesson`
    }
  }
  if ((steps.at(-1) as Step).end !== duration) return `${name}: steps do not reach the end (${duration} s)`
  for (const t of x.transcript as unknown[]) if (!isObj(t) || !isNum(t.t) || !isStr(t.text)) return `${name}: bad transcript line`
  for (const q of x.quotes as unknown[]) {
    if (!isObj(q) || (q.kind !== 'ayah' && q.kind !== 'hadith')) return `${name}: bad quote`
    if (!isNum(q.at) || q.at < 0 || q.at >= duration) return `${name}: quote outside the lesson`
    if (!isStr(q.arabic) || !/[؀-ۿ]/.test(q.arabic)) return `${name}: quote without Arabic text`
    if (!isStr(q.meaning) || !q.meaning || !isStr(q.source) || !q.source) return `${name}: quote without meaning or source`
  }
  for (const p of x.practices as unknown[]) if (!isObj(p) || !isStr(p.id) || !isStr(p.text)) return `${name}: bad practice`
  // content the author has not approved must say so: the app labels it "Namuna"
  if (((x.practices as unknown[]).length || steps.some((s) => (s as Step).questions.length)) && x.draft !== true && x.draft !== false)
    return `${name}: no draft flag`
  if (x.sample !== undefined && (x.sample !== true || x.draft !== true)) return `${name}: sample content must be a draft`
  return null
}

/** A lesson that is listed but not ready: what the path and progress need, nothing to play. */
function soon(entry: IndexLesson, bundled: Lesson | undefined, split: (id: string, duration: number) => Step[]): Lesson {
  const duration = bundled?.duration ?? entry.duration
  return {
    id: entry.id,
    n: entry.n,
    title: bundled?.title ?? entry.title,
    duration,
    steps: bundled?.steps.map((s) => ({ ...s, questions: [] })) ?? split(entry.id, duration),
    transcript: [],
    quotes: [],
    practices: [],
    soon: true,
  }
}

/** Without an index: a bundled lesson with nothing to listen to or read is "coming soon". */
export function markBundled(course: Course): Course {
  return { ...course, lessons: course.lessons.map((l) => (l.audio || l.transcript.length ? l : { ...l, soon: true })) }
}

/** The course to show: the index's lessons (with their loaded files) over the bundled ones, in playlist order. */
export function mergeCourse(
  bundled: Course,
  index: CourseIndex,
  files: Map<string, Lesson>,
  base: string,
  split: (id: string, duration: number) => Step[],
): Course {
  const byId = new Map(bundled.lessons.map((l) => [l.id, l]))
  const audio = (p: string | null | undefined) => (p ? resolveUrl(p, base) : undefined)
  const listed = index.lessons.map((e): Lesson => {
    const file = e.ready ? files.get(e.id) : undefined
    if (file) {
      const url = audio(file.audio ?? e.audio)
      const { audio: _drop, ...rest } = file
      return url ? { ...rest, audio: url } : rest
    }
    const old = byId.get(e.id)
    // ready, but its file did not load: the bundled lesson as it is (sample content included), else coming soon
    if (e.ready && old && (old.audio || old.transcript.length)) return old
    return soon(e, old, split)
  })
  const ids = new Set(index.lessons.map((e) => e.id))
  const kept = markBundled(bundled).lessons.filter((l) => !ids.has(l.id))
  return {
    id: index.id,
    title: index.title,
    author: index.author,
    source: index.source,
    lessons: [...listed, ...kept].sort((a, b) => a.n - b.n),
  }
}

async function getJson(fetch: Fetch, url: string): Promise<unknown> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  // a missing file may come back as the app's index.html (dev server, SPA fallback): that is not content
  const text = await res.text()
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`${url}: not JSON`)
  }
}

/** Reads the published course `id` from `<base>content/<id>/`, falling back to the bundled course. Never throws. */
export async function loadCourse(
  bundled: Course,
  opts: { fetch: Fetch; base: string; split: (id: string, duration: number) => Step[] },
): Promise<Loaded> {
  const folder = resolveUrl(`content/${bundled.id}/`, opts.base)
  let index: CourseIndex
  try {
    const got = await getJson(opts.fetch, resolveUrl('index.json', folder))
    const why = checkIndex(got)
    if (why) throw new Error(why)
    index = got as CourseIndex
  } catch (e) {
    return { course: markBundled(bundled), origin: 'bundled', problems: [String(e instanceof Error ? e.message : e)] }
  }
  const problems: string[] = []
  const files = new Map<string, Lesson>()
  await Promise.all(index.lessons.filter((e) => e.ready).map(async (e) => {
    try {
      const got = await getJson(opts.fetch, resolveUrl(`${e.id}.json`, folder))
      const why = checkLesson(got, e.id)
      if (why) throw new Error(why)
      files.set(e.id, got as Lesson)
    } catch (err) {
      problems.push(String(err instanceof Error ? err.message : err))
    }
  }))
  return {
    course: mergeCourse(bundled, index, files, opts.base, opts.split),
    origin: problems.length ? 'partial' : 'published',
    problems: problems.sort(),
  }
}
