// The author's offline review (/tekshir/): the parts without the page around them, so they can be tested in node.
// A pack (obsidian/.bot/asr: course.sh pack) carries lessons and the review page's own code; the page runs in a
// sandboxed iframe (srcdoc, scripts only: an opaque origin that cannot touch this site's storage) with the backend
// shim below put before its script, and talks to this page only by postMessage. Russian copy: a private tool of
// the author, not part of the app.

export const PACK = 'tekshir-pack'
export const RESULT = 'tekshir-result'
export const VERSION = 1
export const PAGE_FILES = ['index.html', 'review.js', 'review.css']
const ID = /^[a-z0-9_-]{1,80}$/
const COURSE = /^[a-z0-9_-]{1,40}$/
const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x)

/** Why a parsed file is not a pack this page can use (Russian), or null. */
export function packProblem(p) {
  if (!isObj(p)) return 'это не файл урока для телефона'
  if (p.format === RESULT) return 'это файл результата: его открывает Mac (course.sh unpack), а сюда — файл из course.sh pack'
  if (p.format !== PACK) return 'это не файл урока для телефона (нужен файл из course.sh pack)'
  if (p.version !== VERSION) {
    return typeof p.version === 'number' && p.version > VERSION
      ? 'файл сделан более новой версией: откройте эту страницу один раз с интернетом, чтобы она обновилась'
      : `неизвестная версия файла: ${p.version}`
  }
  if (typeof p.course !== 'string' || !COURSE.test(p.course)) return 'в файле нет курса'
  if (typeof p.id !== 'string' || !ID.test(p.id) || typeof p.made !== 'number') return 'в файле нет его номера'
  if (!isObj(p.page) || PAGE_FILES.some((f) => typeof p.page[f] !== 'string' || !p.page[f])) return 'в файле нет страницы проверки'
  if (!Array.isArray(p.lessons) || !p.lessons.length) return 'в файле нет уроков'
  for (const l of p.lessons) {
    const name = isObj(l) && typeof l.id === 'string' ? l.id : '?'
    if (!isObj(l) || !ID.test(name) || !isObj(l.lesson) || l.lesson.id !== l.id) return `урок ${name}: неверная запись`
    if (!isObj(l.raw) || !Array.isArray(l.raw.segments) || !l.raw.segments.length) return `урок ${name}: нет кусков`
    if (!isObj(l.suggest)) return `урок ${name}: нет предложения Claude`
    if (l.verified != null && !isObj(l.verified)) return `урок ${name}: неверный проверенный файл`
    if (!isObj(l.base) || typeof l.base.raw !== 'string' || !(l.base.verified === null || typeof l.base.verified === 'string')) return `урок ${name}: нет отпечатков`
    const a = l.audio
    if (!isObj(a) || a.type !== 'audio/mpeg' || typeof a.base64 !== 'string' || typeof a.bytes !== 'number') return `урок ${name}: нет звука`
  }
  return null
}

/** Base64 to bytes, in pieces (a lesson's audio is tens of megabytes: no single huge binary string). */
export function decodeBase64(text) {
  const clean = text.replace(/\s+/g, '')
  const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0
  const out = new Uint8Array((clean.length / 4) * 3 - pad)
  const STEP = 1 << 20                              // characters per piece, a multiple of 4
  let at = 0
  for (let k = 0; k < clean.length; k += STEP) {
    const bin = atob(clean.slice(k, k + STEP))
    for (let j = 0; j < bin.length; j++) out[at++] = bin.charCodeAt(j)
  }
  if (at !== out.length) throw new Error('неверный base64')
  return out
}

/** How far a lesson's review is, as review.py's progress() counts it. */
export function progress(raw, suggest, verified) {
  const segs = raw?.segments || []
  const vsegs = verified?.segments || []
  const status = vsegs.length === segs.length ? vsegs.map((s) => s.status) : segs.map(() => null)
  const checks = (suggest?.segments || []).map((s) => s.check)
  const quotes = (verified || suggest || {}).quotes || []
  const approved = verified?.approved || {}
  return {
    segments: segs.length, done: status.filter(Boolean).length, suggest: !!suggest,
    check_left: checks.filter((c, k) => c && k < status.length && !status[k]).length,
    quotes: quotes.length, approved: { text: !!approved.text, content: !!approved.content },
  }
}

/** JSON with sorted keys, for comparing verified files however they were written. */
function canon(x) {
  if (Array.isArray(x)) return '[' + x.map(canon).join(',') + ']'
  if (isObj(x)) return '{' + Object.keys(x).sort().map((k) => JSON.stringify(k) + ':' + canon(x[k])).join(',') + '}'
  return JSON.stringify(x ?? null)
}

/** Are two verified files the same work (the save time `updated` aside: the Mac sets its own)? */
export function sameWork(a, b) {
  const strip = (v) => (isObj(v) ? { ...v, updated: null } : v ?? null)
  return canon(strip(a)) === canon(strip(b))
}

/** What to do when a pack brings a lesson that is already here: new, same (keep all), replace (no work on it
 *  here, or the new file already holds exactly this work: it was unpacked on the Mac), or ask. "Sent" is not
 *  enough to replace without asking: a sent file may never have reached the Mac. */
export function importDecision(existing, work, pack, lessonOfPack) {
  if (!existing) return 'new'
  if (existing.pack === pack.id) return 'same'
  if ((existing.packMade || 0) > pack.made) return 'ask'
  if (!work || (lessonOfPack && sameWork(work.ver, lessonOfPack.verified))) return 'replace'
  return 'ask'
}

/** The result file of one course for the Mac (course.sh unpack): per lesson the verified file as the page saves
 *  it, the pack's fingerprints and its verified file (the merge on the Mac needs to know what changed). */
export function resultOf(course, items, now = new Date()) {
  return {
    format: RESULT, version: VERSION, course, made: now.toISOString(), made_on: 'phone',
    lessons: items.map(({ lesson, work }) => ({
      id: lesson.lid, pack: lesson.pack, base: lesson.entry.base, base_verified: lesson.entry.verified ?? null,
      verified: work.ver, saved: new Date(work.savedAt).toISOString(),
    })),
  }
}

/** A file name for the result: <course>-<lesson numbers>-<date time>.result.json */
export function resultName(course, lessons, now = new Date()) {
  const two = (x) => String(x).padStart(2, '0')
  const nums = lessons.map((l) => two(l.n)).join('-')
  const stamp = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}`
  return `${course}-${nums}-${stamp}.result.json`
}

/** Is this a verified file the page could have saved (its shape, enough to keep it; the Mac checks it all)? */
export function verShape(ver, lesson) {
  return isObj(ver) && ver.schema === 1 && ver.id === lesson.id && Array.isArray(ver.segments) &&
    ver.segments.length === lesson.raw.segments.length && Array.isArray(ver.quotes || [])
}

// ---------- the page in the iframe ----------

// Runs inside the sandboxed iframe before review.js (as its source text: it must not use anything from here).
// window.REVIEW_BACKEND answers review.js's requests from what this page sends over postMessage.
export function shim(open, prefs) {
  const host = window.parent
  const waiting = new Map()
  const fail = (status, message) => Object.assign(new Error(message), { status })
  let seq = 0, data = null, ready = null, url = null, urlLid = null, blob = null
  const got = new Promise((resolve) => { ready = resolve })
  const send = (msg, transfer) => host.postMessage({ t: 'tekshir', ...msg }, '*', transfer || [])
  const ask = (msg) => new Promise((resolve, reject) => {
    const id = ++seq
    waiting.set(id, { resolve, reject })
    send({ ...msg, id })
  })
  const B = {
    offline: true,
    pref: (key) => (Object.prototype.hasOwnProperty.call(prefs, key) ? String(prefs[key]) : null),
    setPref: (key, value) => { prefs[key] = String(value); send({ type: 'pref', key, value: String(value) }) },
    audioUrl: (lid) => (lid === urlLid ? url : ''),
    flush: null,
    unsaved: null,
    async api(path, opts = {}) {
      const method = (opts.method || 'GET').toUpperCase()
      const parts = String(path).split('?')[0].split('/').filter(Boolean).map(decodeURIComponent)
      await got
      const entry = (lid) => {
        const l = data.pack.lessons.find((x) => x.id === lid)
        if (!l) throw fail(404, `нет урока ${lid} в этом файле`)
        return l
      }
      const verOf = (l) => data.work[l.id] ?? l.verified ?? null
      if (parts[0] !== 'api') throw fail(404, 'нет такого запроса')
      if (parts[1] === 'course' && method === 'GET') {
        return {
          course: data.pack.course, title: data.pack.title,
          lessons: data.pack.lessons.map((l) => ({ id: l.id, n: l.lesson.n, title: l.lesson.title, duration: l.lesson.duration, vid: l.lesson.vid, state: progressOf(l.raw, l.suggest, verOf(l)) })),
        }
      }
      if (parts[1] === 'lesson' && parts.length === 3) {
        const l = entry(parts[2])
        if (method === 'GET') {
          if (urlLid !== l.id) {
            const buf = await ask({ type: 'audio', lid: l.id })
            if (url) URL.revokeObjectURL(url)
            blob = new Blob([buf], { type: 'audio/mpeg' })
            url = URL.createObjectURL(blob)
            urlLid = l.id
          }
          return structuredClone({ lesson: l.lesson, raw: l.raw, suggest: l.suggest, verified: verOf(l) })
        }
        if (method === 'PUT') {
          const ver = JSON.parse(opts.body)
          const was = verOf(l)?.updated || 0
          ver.updated = Math.max(Math.floor(Date.now() / 1000), was + 1)
          await ask({ type: 'save', lid: l.id, ver })
          data.work[l.id] = ver
          return { updated: ver.updated }
        }
      }
      if (parts[1] === 'readable') {
        if (method === 'GET') return { state: 'none' }
        throw fail(503, 'читаемый текст делает Claude — доступно на Маке')
      }
      if (parts[1] === 'corpus') throw fail(503, 'поиск по базе Корана и хадисов — доступно на Маке')
      throw fail(404, 'нет такого запроса')
    },
  }
  // review.py's progress(), for the list of the lessons in this file
  function progressOf(raw, suggest, verified) {
    const segs = raw?.segments || [], vsegs = verified?.segments || []
    const status = vsegs.length === segs.length ? vsegs.map((s) => s.status) : segs.map(() => null)
    const checks = (suggest?.segments || []).map((s) => s.check)
    const approved = verified?.approved || {}
    return {
      segments: segs.length, done: status.filter(Boolean).length, suggest: !!suggest,
      check_left: checks.filter((c, k) => c && k < status.length && !status[k]).length,
      quotes: ((verified || suggest || {}).quotes || []).length, approved: { text: !!approved.text, content: !!approved.content },
    }
  }
  addEventListener('message', (e) => {
    const m = e.data
    if (e.source !== host || !m || typeof m !== 'object' || m.t !== 'tekshir') return
    if (m.type === 'init' && !data && m.pack && Array.isArray(m.pack.lessons) && m.work && typeof m.work === 'object') {
      data = { pack: m.pack, work: m.work }
      ready()
    } else if (m.type === 'flush' && typeof m.id === 'number') {
      // ok: nothing of the open lesson is left unsaved (else the host keeps the page open and says so)
      Promise.resolve(B.flush && B.flush()).catch(() => {})
        .then(() => send({ type: 'flushed', id: m.id, ok: !(B.unsaved && B.unsaved()) }))
    } else if (m.type === 'reply' && waiting.has(m.id)) {
      const w = waiting.get(m.id)
      waiting.delete(m.id)
      if (typeof m.error === 'string') w.reject(fail(500, m.error)); else w.resolve(m.value)
    }
  })
  // In a srcdoc document links resolve against the host page's address: "#/..." would load the host page into
  // the frame. Only the fragment is changed instead.
  document.addEventListener('click', (e) => {
    const a = e.target instanceof Element ? e.target.closest('a[href^="#"]') : null
    if (!a) return
    e.preventDefault()
    location.hash = a.getAttribute('href')
  }, true)
  // A browser that cannot play a blob: address in an opaque origin gets the same bytes as a data: address.
  const tried = new Set()
  document.addEventListener('DOMContentLoaded', () => {
    const el = document.getElementById('audio')
    el?.addEventListener('error', () => {
      if (!blob || !urlLid || tried.has(urlLid) || !el.src.startsWith('blob:')) return
      tried.add(urlLid)
      const reader = new FileReader()
      reader.onload = () => { url = String(reader.result); el.src = url }
      reader.readAsDataURL(blob)
    })
  })
  if (open) {
    const hash = '#/lesson/' + encodeURIComponent(open)
    try { history.replaceState(null, '', hash) } catch { location.hash = hash }
  }
  window.REVIEW_BACKEND = B
  send({ type: 'hello' })
}

// The content policy of the page in the frame: its own inline code only, no network at all, audio from memory.
export const FRAME_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; media-src blob: data:; img-src data: blob:; font-src data:"

const inlineSafe = (text, tag) => text.replace(new RegExp(`</(${tag})`, 'gi'), '<\\/$1')

/** The review page of a pack as one document for <iframe srcdoc>: its index.html with review.css inline, the shim
 *  (opening lesson `open`, the page's settings `prefs`) and then review.js inline as the module it is. */
export function buildSrcdoc(page, open, prefs, parser = new DOMParser()) {
  const doc = parser.parseFromString(page['index.html'], 'text/html')
  for (const el of doc.querySelectorAll('link[rel~="stylesheet"], script[src], base, meta[http-equiv]')) el.remove()
  const head = doc.head
  const meta = doc.createElement('meta')
  meta.setAttribute('http-equiv', 'Content-Security-Policy')
  meta.setAttribute('content', FRAME_CSP)
  const style = doc.createElement('style')
  style.textContent = inlineSafe(page['review.css'], 'style')
  const args = JSON.stringify([open ?? null, prefs || {}]).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
  const boot = doc.createElement('script')
  boot.textContent = `(${shim.toString()}).apply(null, ${args})`
  const code = doc.createElement('script')
  code.setAttribute('type', 'module')
  code.textContent = inlineSafe(page['review.js'], 'script')
  const charset = head.querySelector('meta[charset]')
  head.insertBefore(meta, charset ? charset.nextSibling : head.firstChild)
  head.append(style, boot, code)
  return '<!doctype html>\n' + doc.documentElement.outerHTML
}
