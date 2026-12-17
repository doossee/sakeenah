// The author's offline review page (public/tekshir/core.js): what a pack must hold, base64 of the audio, the
// progress count, what a second import of a lesson does, the result file for the Mac, and the GitHub branch's
// helpers (the API address, git's blob ids, what a refused request means, the send state of a lesson).
import { describe, expect, it } from 'vitest'
import {
  GH_API, apiBase, branchOk, decodeBase64, encodeBase64, ghProblem, gitBlobSha, importDecision, isPackPath, packProblem,
  progress, repoOk, resultName, resultOf, resultPath, sameWork, sendLabel, tokenOf, verShape, workHash,
} from '../public/tekshir/core.js'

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

describe('the GitHub branch', () => {
  it('talks to api.github.com; another address only on this computer (tests)', () => {
    expect(GH_API).toBe('https://api.github.com')
    expect(apiBase(null)).toBe(GH_API)
    expect(apiBase('http://127.0.0.1:5123/x')).toBe('http://127.0.0.1:5123')
    expect(apiBase('http://localhost:8')).toBe('http://localhost:8')
    for (const bad of ['https://evil.example', 'http://127.0.0.1.evil.example', 'javascript:alert(1)', 'nonsense', 'file:///etc']) expect(apiBase(bad)).toBe(GH_API)
  })
  it('checks the repository and the branch names, the packs and the result files', () => {
    expect(repoOk('doossee/obsidian')).toBe(true)
    for (const bad of ['doossee', 'a/b/c', '../x', 'a/..', 'a b/c', '']) expect(repoOk(bad)).toBe(false)
    expect(branchOk('tekshir')).toBe(true)
    for (const bad of ['', '../x', 'a..b', 'x/', 'x.lock', '-x', 'a b']) expect(branchOk(bad)).toBe(false)
    expect(isPackPath('packs/saodat-02.tekshir.json')).toBe(true)
    for (const bad of ['packs/../x.tekshir.json', 'results/a.json', 'packs/a.json', 'packs/x/y.tekshir.json']) expect(isPackPath(bad)).toBe(false)
    expect(resultPath('saodat-02', 'p1a2b3c4d')).toBe('results/saodat-02--p1a2b3c4d.json')
  })
  it("computes git's blob id as GitHub answers it, and base64 in pieces", async () => {
    const bytes = new TextEncoder().encode('{"a":"ш"}\n'.repeat(70000))
    expect(await gitBlobSha(bytes)).toBe('41c0b13659880c2466f1cf4c1b40cbc3a9c49022')    // git hash-object
    expect(await gitBlobSha(new TextEncoder().encode('hello\n'))).toBe('ce013625030ba8dba906f756967f9e9ca394464a')
    expect(await gitBlobSha(new Uint8Array())).toBe('e69de29bb2d1d6434b8b29ae775ad8c2e48c5391')
    expect(decodeBase64(encodeBase64(bytes))).toEqual(bytes)
    let bin = ''
    for (const b of bytes) bin += String.fromCharCode(b)
    expect(encodeBase64(bytes)).toBe(btoa(bin))
  })
  it('names refused requests in Russian', () => {
    const ctx = { repo: 'doossee/obsidian', branch: 'tekshir' }
    expect(ghProblem(401, {}, 'Bad credentials')).toMatchObject({ code: 'auth', text: 'ключ не подходит или нет прав Contents' })
    expect(ghProblem(403, {}, 'Resource not accessible by personal access token').code).toBe('auth')
    const now = Date.UTC(2026, 11, 17, 9, 0)
    const rate = ghProblem(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(now / 1000 + 600) }, 'API rate limit exceeded', 'branch', ctx, now)
    expect(rate.code).toBe('rate')
    expect(rate.retryAt).toBe(now + 600_000)
    expect(ghProblem(429, new Headers(), '', '', ctx, now)).toMatchObject({ code: 'rate', retryAt: now + 60_000 })
    expect(ghProblem(404, {}, 'Branch not found', 'branch', ctx).text).toBe('ветка tekshir не найдена: запустите course.sh pocket на Маке')
    expect(ghProblem(404, {}, 'Not Found', 'put', ctx).code).toBe('nobranch')
    expect(ghProblem(422, {}, 'Branch tekshir not found', 'put', ctx).code).toBe('nobranch')
    expect(ghProblem(404, {}, 'Not Found', 'repo', ctx).text).toMatch(/doossee\/obsidian не найден/)
    expect(ghProblem(409, {}, 'is at abc but expected def', 'put', ctx).code).toBe('conflict')
    expect(ghProblem(502, {}, '', '', ctx).code).toBe('server')
  })
  it('shows per lesson: sent HH:MM, waiting for internet, the error', () => {
    const now = new Date(2026, 11, 17, 9, 5).getTime()
    const g = { configured: true, online: true, error: null }
    expect(sendLabel(undefined, g)).toBeNull()
    expect(sendLabel({ savedAt: 5 }, { ...g, configured: false })).toBeNull()
    expect(sendLabel({ savedAt: 5, ghSavedAt: 5, ghSentAt: now }, g, now)).toEqual({ text: 'отправлено 09:05', cls: 'ok' })
    expect(sendLabel({ savedAt: 5, ghSavedAt: 5, ghSentAt: now - 86400_000 }, g, now)?.text).toMatch(/^отправлено 16 дек\.? 09:05$/)
    expect(sendLabel({ savedAt: 6, ghSavedAt: 5 }, { ...g, online: false })).toEqual({ text: 'ждёт интернета', cls: 'warn' })
    expect(sendLabel({ savedAt: 6 }, { ...g, error: { code: 'net', text: 'нет связи' } })?.text).toBe('ждёт интернета')
    expect(sendLabel({ savedAt: 6 }, { ...g, error: { code: 'auth', text: 'ключ не подходит или нет прав Contents' } })).toEqual({ text: 'ключ не подходит или нет прав Contents', cls: 'bad' })
    expect(sendLabel({ savedAt: 6, ghError: 'GitHub ответил 500, повторю позже' }, g)?.cls).toBe('bad')
    expect(sendLabel({ savedAt: 6 }, g)?.text).toBe('отправляю…')
  })
  it('replaces without asking only a work the Mac says it took (its hash in the pack), and sends that hash', async () => {
    const ver = { schema: 1, id: 'fake-01', updated: 9, segments: [{ status: 'ok' }] }
    const h = await workHash(ver)
    expect(h).toMatch(/^[0-9a-f]{20}$/)
    expect(await workHash({ ...ver, updated: 12345 })).toBe(h)
    expect(await workHash({ ...ver, segments: [{ status: 'skip' }] })).not.toBe(h)
    const p = { id: 'fake-01-2', made: 2 }
    const work = { ver, savedAt: 5, exportedAt: 6 }
    expect(importDecision({ pack: 'fake-01-1', packMade: 1 }, work, p, { verified: null, applied: [h] }, h)).toBe('replace')
    expect(importDecision({ pack: 'fake-01-1', packMade: 1 }, work, p, { verified: null, applied: ['0'.repeat(20)] }, h)).toBe('ask')
    expect(importDecision({ pack: 'fake-01-3', packMade: 3 }, work, p, { verified: null, applied: [h] }, h)).toBe('ask')
    const entry = lessonEntry()
    const r = resultOf('fake', [{ lesson: { lid: 'fake-01', pack: 'fake-01-1', entry }, work: { ver, savedAt: 1 }, hash: h }])
    expect(r.lessons[0].work).toBe(h)
    expect(r.phone).toBeUndefined()
    const mine = resultOf('fake', [{ lesson: { lid: 'fake-01', pack: 'fake-01-1', entry }, work: { ver, savedAt: 1 }, hash: h }], new Date(), 'p0a1b2c3d')
    expect(mine.phone).toBe('p0a1b2c3d')               // the Mac keeps what it took per phone
  })
  it('takes the key without invisible characters, and refuses what is not a key', () => {
    const key = 'github_pat_11ABCDEFG0123456789_abcdefXYZ'
    expect(tokenOf(key)).toEqual({ token: key })
    expect(tokenOf('ghp_' + 'a'.repeat(36))).toEqual({ token: 'ghp_' + 'a'.repeat(36) })
    expect(tokenOf(` ${key}\u200b\n`)).toEqual({ token: key })      // zero-width space pasted with it
    expect(tokenOf(`\ufeff${key.slice(0, 10)}\u200d${key.slice(10)}`)).toEqual({ token: key })
    expect(tokenOf('').problem).toMatch(/Впишите ключ/)
    expect(tokenOf('github pat').problem).toMatch(/пробелов/)
    expect(tokenOf(key.replace('A', 'А')).problem).toMatch(/лишние символы/)   // a Cyrillic look-alike
    expect(tokenOf('github_pat_short').problem).toMatch(/лишние символы/)
  })
})
