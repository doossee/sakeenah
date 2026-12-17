// The author's offline review page (public/tekshir/core.js): what a pack must hold, base64 of the audio, the
// progress count, what a second import of a lesson does, and the result file for the Mac.
import { describe, expect, it } from 'vitest'
import { decodeBase64, importDecision, packProblem, progress, resultName, resultOf, sameWork, verShape } from '../public/tekshir/core.js'

const lessonEntry = (id = 'fake-01') => ({
  id, lesson: { id, n: 1, title: '1-dars', duration: 60 },
  raw: { segments: [{ i: 0, start: 1, end: 2, youtube: 'a', model: 'a' }, { i: 1, start: 3, end: 4, youtube: 'b', model: 'b' }] },
  suggest: { segments: [{ i: 0, text: 'a', check: true }, { i: 1, text: 'b', check: false }], quotes: [] },
  verified: null, base: { verified: null, raw: 'abc' },
  audio: { type: 'audio/mpeg', bytes: 3, sha256: 'x', base64: 'AQID' },
})
const pack = (extra: Record<string, unknown> = {}) => ({
  format: 'tekshir-pack', version: 1, id: 'fake-01-1700000000', course: 'fake', title: 'Sinov', made: 1700000000,
  page: { 'index.html': '<html></html>', 'review.js': 'x', 'review.css': 'y' }, lessons: [lessonEntry()], ...extra,
})

describe('a pack', () => {
  it('is accepted with everything in it', () => expect(packProblem(pack())).toBeNull())
  it('is refused with a reason in Russian', () => {
    expect(packProblem(null)).toMatch(/не файл/)
    expect(packProblem({ format: 'tekshir-result' })).toMatch(/unpack/)
    expect(packProblem(pack({ version: 2 }))).toMatch(/новой версией/)
    expect(packProblem(pack({ page: { 'index.html': 'a', 'review.js': 'b' } }))).toMatch(/страницы/)
    expect(packProblem(pack({ lessons: [] }))).toMatch(/нет уроков/)
    expect(packProblem(pack({ lessons: [{ ...lessonEntry(), audio: null }] }))).toMatch(/нет звука/)
    expect(packProblem(pack({ lessons: [{ ...lessonEntry(), suggest: null }] }))).toMatch(/предложения/)
    expect(packProblem(pack({ course: '../x' }))).toMatch(/курса/)
  })
})

describe('base64', () => {
  it('decodes in pieces, any padding', () => {
    for (const n of [0, 1, 2, 3, 100, 3 * (1 << 19) + 2]) {
      const bytes = Uint8Array.from({ length: n }, (_, k) => (k * 7 + 3) & 255)
      let bin = ''
      for (const b of bytes) bin += String.fromCharCode(b)
      expect(decodeBase64(btoa(bin))).toEqual(bytes)
    }
  })
})

describe('progress', () => {
  it('counts as review.py does', () => {
    const l = lessonEntry()
    expect(progress(l.raw, l.suggest, null)).toEqual({ segments: 2, done: 0, suggest: true, check_left: 1, quotes: 0, approved: { text: false, content: false } })
    const ver = { segments: [{ status: 'ok' }, { status: null }], quotes: [{}], approved: { text: false, content: true } }
    expect(progress(l.raw, l.suggest, ver)).toMatchObject({ done: 1, check_left: 0, quotes: 1, approved: { content: true } })
  })
})

describe('a second import of a lesson', () => {
  const p = { id: 'fake-01-2', made: 2 }
  it('keeps the same file and its work', () => expect(importDecision({ pack: 'fake-01-2', packMade: 2 }, { savedAt: 5 }, p)).toBe('same'))
  it('asks when there is work not sent yet', () => {
    expect(importDecision({ pack: 'fake-01-1', packMade: 1 }, { savedAt: 5, exportedAt: 4 }, p)).toBe('ask')
    expect(importDecision({ pack: 'fake-01-1', packMade: 1 }, { savedAt: 5 }, p)).toBe('ask')
  })
  it('asks for an older file', () => expect(importDecision({ pack: 'fake-01-3', packMade: 3 }, null, p)).toBe('ask'))
  it('asks when the work was sent but the new file does not hold it (a sent file may never have reached the Mac)', () => {
    const ver = { schema: 1, id: 'fake-01', updated: 9, segments: [{ status: 'ok' }] }
    expect(importDecision({ pack: 'fake-01-1', packMade: 1 }, { ver, savedAt: 5, exportedAt: 6 }, p, { verified: null })).toBe('ask')
    expect(importDecision({ pack: 'fake-01-1', packMade: 1 }, { ver, savedAt: 5, exportedAt: 6 }, p, { verified: { ...ver, segments: [{ status: null }] } })).toBe('ask')
    expect(importDecision({ pack: 'fake-01-1', packMade: 1 }, { ver, savedAt: 5, exportedAt: 6 }, p)).toBe('ask')
  })
  it('replaces when there is no work here, or the new file holds exactly this work (unpacked on the Mac)', () => {
    const ver = { schema: 1, id: 'fake-01', updated: 9, segments: [{ status: 'ok', text: 'a' }] }
    const onMac = { segments: [{ text: 'a', status: 'ok' }], updated: 1700000500, id: 'fake-01', schema: 1 }
    expect(sameWork(ver, onMac)).toBe(true)
    expect(importDecision({ pack: 'fake-01-1', packMade: 1 }, { ver, savedAt: 5 }, p, { verified: onMac })).toBe('replace')
    expect(importDecision({ pack: 'fake-01-1', packMade: 1 }, undefined, p, { verified: null })).toBe('replace')
  })
  it('is new otherwise', () => expect(importDecision(undefined, undefined, p)).toBe('new'))
})

describe('the result', () => {
  it('holds per lesson the saved file, the fingerprints and the base, no audio', () => {
    const entry = lessonEntry()
    const ver = { schema: 1, id: 'fake-01', segments: [{}, {}], quotes: [] }
    const now = new Date(2026, 11, 17, 9, 5)
    const r = resultOf('fake', [{ lesson: { lid: 'fake-01', pack: 'fake-01-1', entry }, work: { ver, savedAt: now.getTime() } }], now)
    expect(r).toMatchObject({ format: 'tekshir-result', version: 1, course: 'fake', made_on: 'phone' })
    expect(r.lessons[0]).toEqual({ id: 'fake-01', pack: 'fake-01-1', base: entry.base, base_verified: null, verified: ver, saved: now.toISOString() })
    expect(JSON.stringify(r)).not.toContain('AQID')
    expect(resultName('fake', [{ n: 1 }, { n: 12 }], now)).toBe('fake-01-12-20261217-0905.result.json')
    expect(verShape(ver, entry)).toBe(true)
    expect(verShape({ ...ver, segments: [{}] }, entry)).toBe(false)
    expect(verShape({ ...ver, id: 'other' }, entry)).toBe(false)
  })
})
