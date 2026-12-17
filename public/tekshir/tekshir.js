// The author's offline review on the phone (/tekshir/): import a pack (course.sh pack) from the Files app, keep it
// and the work in IndexedDB, run the pack's own review page in a sandboxed iframe, send the result back to the Mac
// (course.sh unpack). Or, with his token, the same through his private GitHub branch (course.sh pocket): packs are
// downloaded and results put there by themselves when there is internet ("GitHub" below). Plain JS, no framework;
// precached by the app's service worker. Russian copy: the author's private tool, not part of the app, which
// never links here. The token stays in this page's IndexedDB: never in the frame, a pack, a result or a log.
import {
  GH_API, GH_DEFAULT, apiBase, branchOk, buildSrcdoc, decodeBase64, encodeBase64, ghProblem, gitBlobSha, hhmm,
  importDecision, isPackPath, packProblem, progress, repoOk, resultName, resultOf, resultPath, sendLabel, tokenOf, verShape, workHash,
} from './core.js'

const $ = (sel) => document.querySelector(sel)
const PREF_KEYS = { 'review.rate': /^(0\.75|1|1\.25|1\.5|1\.75|2)$/, 'review.auto': /^[01]$/ }

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue
    if (k === 'class') el.className = v
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'disabled' || k === 'hidden') el[k] = v
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid))
  return el
}

const mb = (n) => `${(n / (1 << 20)).toFixed(1).replace('.', ',')} МБ`
const when = (t) => new Date(t).toLocaleString('ru', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// ---------- storage ----------

let DB = null

function openDB() {
  DB = new Promise((resolve, reject) => {
    const req = indexedDB.open('tekshir', 2)
    req.onupgradeneeded = () => {
      const db = req.result
      const make = (name, opts) => { if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, opts) }
      make('lessons', { keyPath: 'key' })      // a pack's lesson: what the page loads, its page code
      make('audio')                            // key → Blob (the lesson's mp3)
      make('work', { keyPath: 'key' })         // key → the verified file as the page saved it, and its send state
      make('prefs')                            // the review page's settings (speed…): the only thing it is given
      make('sync')                             // GitHub: config (with the token), phone id, packs seen — never to the frame
      make('pending', { keyPath: 'key' })      // a lesson's newer pack from GitHub not taken yet (it asked, «Отмена»)
    }
    req.onsuccess = () => {
      const db = req.result
      db.onclose = () => { DB = null }                         // closed by the browser: open again next time
      db.onversionchange = () => { db.close(); DB = null }
      resolve(db)
    }
    req.onerror = () => { DB = null; reject(req.error) }
  })
  return DB
}

// A connection the browser dropped (WebKit: "Connection to Indexed Database server lost" after the app was in the
// background) fails every later transaction: such a failure opens the database again and tries once more.
const LOST = new Set(['UnknownError', 'InvalidStateError', 'TransactionInactiveError'])

async function tx(stores, mode, fn, again = true) {
  try {
    const db = await (DB || openDB())
    return await new Promise((resolve, reject) => {
      const t = db.transaction(stores, mode)
      let out
      Promise.resolve(fn(...[].concat(stores).map((s) => t.objectStore(s)))).then((v) => { out = v }, reject)
      t.oncomplete = () => resolve(out)
      t.onerror = () => reject(t.error)
      t.onabort = () => reject(t.error || new Error('не сохранено'))
    })
  } catch (e) {
    if (!again || !LOST.has(e?.name)) throw e
    try { (await DB)?.close() } catch { /* already gone */ }
    DB = null
    return tx(stores, mode, fn, false)
  }
}

const reqP = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error) })
const getAll = (store) => tx(store, 'readonly', (s) => reqP(s.getAll()))
const getOne = (store, key) => tx(store, 'readonly', (s) => reqP(s.get(key)))
const keyOf = (course, lid) => `${course}/${lid}`

async function prefsAll() {
  return tx('prefs', 'readonly', async (s) => {
    const [keys, vals] = await Promise.all([reqP(s.getAllKeys()), reqP(s.getAll())])
    return Object.fromEntries(keys.map((k, i) => [k, vals[i]]))
  })
}

// ---------- the list ----------

const S = { lessons: [], work: new Map(), pending: new Map(), frame: null, group: null, busy: false }

async function load() {
  S.lessons = (await getAll('lessons')).sort((a, b) => a.course.localeCompare(b.course) || a.n - b.n)
  S.work = new Map((await getAll('work')).map((w) => [w.key, w]))
  S.pending = new Map((await getAll('pending')).map((p) => [p.key, p]))
}

const unsent = (w) => !!w && (w.savedAt || 0) > (w.exportedAt || 0)

function say(text, cls = '') {
  const el = $('#msg')
  el.className = 'msg ' + cls
  el.textContent = text
  el.hidden = !text
}

function renderList() {
  const list = $('#lessons')
  if (!S.lessons.length) {
    list.replaceChildren(h('li', { class: 'empty' }, 'Уроков пока нет. Импортируйте файл из course.sh pack.'))
  } else {
    list.replaceChildren(...S.lessons.map((l) => {
      const w = S.work.get(l.key)
      const st = progress(l.entry.raw, l.entry.suggest, w?.ver ?? l.entry.verified)
      const gh = sendLabel(w, { configured: configured(), online: navigator.onLine, error: G.error })
      const gone = l.gh && G.branchKeys && !G.branchKeys.includes(l.key)
      return h('li', { class: 'lesson' },
        h('button', { type: 'button', class: 'open', onclick: () => openReview(l), 'aria-label': `Открыть урок ${l.n}: ${l.name}` },
          h('span', { class: 'n' }, l.n),
          h('span', { class: 'body' },
            h('span', { class: 't' }, l.name),
            h('span', { class: 'sub' }, `проверено ${st.done} из ${st.segments}`,
              st.approved.text && h('span', { class: 'chip ok' }, 'текст проверен'),
              gh ? h('span', { class: `chip ${gh.cls} send` }, gh.text)
                : unsent(w) ? h('span', { class: 'chip warn' }, 'не отправлено') : w?.exportedAt ? h('span', { class: 'chip' }, `отправлено ${when(w.exportedAt)}`) : null,
              S.pending.has(l.key) && h('span', { class: 'chip warn' }, 'на Маке новее'),
              gone && h('span', { class: 'chip' }, 'убран с Мака')),
            h('progress', { max: Math.max(1, st.segments), value: st.done, 'aria-hidden': 'true' }))),
        h('button', { type: 'button', class: 'del', onclick: () => remove(l), 'aria-label': `Удалить урок ${l.n} с телефона` }, 'Удалить'))
    }))
  }
  const any = [...S.work.values()].some((w) => S.lessons.some((l) => l.key === w.key))
  $('#export').disabled = !any
  const left = [...S.work.values()].filter(unsent).length
  $('#export-note').textContent = !any ? 'Пока нечего отправлять.' : left ? `Не отправлено уроков: ${left}.` : 'Всё отправлено; можно отправить ещё раз.'
}

async function remove(l) {
  const w = S.work.get(l.key)
  const q = unsent(w)
    ? `Работа по уроку ${l.n} НЕ отправлена на Mac. Удалить урок вместе с ней?`
    : `Удалить урок ${l.n} с телефона (файл урока и звук)?`
  if (!confirm(q)) return
  clearDownloads()
  await tx(['lessons', 'audio', 'work', 'pending'], 'readwrite', (a, b, c, d) => { a.delete(l.key); b.delete(l.key); c.delete(l.key); d.delete(l.key) })
  await load()
  renderList()
  say(`Урок ${l.n} удалён.`)
}

// ---------- import ----------

const permanent = (text) => Object.assign(new Error(text), { permanent: true })

/** A pack's lessons into storage, by the rules of core.js importDecision (asking where it must). src: the file's
 *  place on GitHub ({ path, sha }) or null for a file from Files. Returns { done: [lines], kept: [lesson keys
 *  left as they were], later: [lesson keys not touched because they are open in the review] }. A pack that
 *  cannot be used throws with .permanent. Callers hold S.busy (one import at a time, no lesson opened meanwhile). */
async function importPack(pack, src, progressNote = say) {
  const problem = packProblem(pack)
  if (problem) throw permanent(problem)
  const done = [], kept = [], later = []
  for (const l of pack.lessons) {
    const key = keyOf(pack.course, l.id)
    if (S.group?.lessons.some((x) => x.key === key)) {     // open in the review: never replaced under it
      later.push(key)
      done.push(`урок ${l.lesson.n}: открыт — новый файл возьму, когда вы закроете урок`)
      continue
    }
    const existing = await getOne('lessons', key), work = await getOne('work', key)
    const what = importDecision(existing, work, pack, l, work ? await workHash(work.ver) : null)
    if (what === 'same') {
      if (src && !existing.gh) await tx('lessons', 'readwrite', (s) => s.put({ ...existing, gh: src }))
      done.push(`урок ${l.lesson.n}: этот файл уже ${src ? 'на телефоне' : 'импортирован'}, работа на месте`)
      continue
    }
    if (what === 'ask') {
      const why = (existing.packMade || 0) > pack.made ? 'этот файл старее уже импортированного'
        : unsent(work) ? 'на телефоне есть НЕ отправленная работа по нему'
          : `работа по нему отправлена ${when(work.exportedAt)}, но в новом файле её нет (на Маке ещё не сделан course.sh unpack?)`
      const from = src ? 'С Мака (GitHub) пришёл новый файл урока' : 'Урок'
      if (!confirm(`${from} ${l.lesson.n} — урок уже есть, и ${why}.\n\nЗаменить урок новым файлом? Работа по нему на телефоне будет потеряна.\n\n«Отмена» — оставить как есть (сначала отправьте работу на Mac: ${src ? 'она уходит сама при интернете' : '«Отправить результат» и course.sh unpack'}).`)) {
        if (src) await tx('pending', 'readwrite', (s) => s.put({ key, src, n: l.lesson.n, at: Date.now(), pack: { ...pack, lessons: [l] } }))
        done.push(`урок ${l.lesson.n}: оставлен как был`)
        kept.push(key)
        continue
      }
    }
    progressNote(`Урок ${l.lesson.n}: звук…`)
    const bytes = decodeBase64(l.audio.base64)
    if (bytes.length !== l.audio.bytes) throw permanent(`урок ${l.lesson.n}: звук повреждён (размер)`)
    if (crypto.subtle && l.audio.sha256) {
      const hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('')
      if (hex !== l.audio.sha256) throw permanent(`урок ${l.lesson.n}: звук повреждён (контрольная сумма)`)
    }
    const blob = new Blob([bytes], { type: 'audio/mpeg' })
    const { audio, ...entry } = l
    const rec = {
      key, course: pack.course, title: pack.title, lid: l.id, n: l.lesson.n, name: l.lesson.title, pack: pack.id,
      packMade: pack.made, entry, page: pack.page, audioBytes: audio.bytes, importedAt: Date.now(), gh: src || null,
    }
    await tx(['lessons', 'audio', 'work', 'pending'], 'readwrite', (a, b, c, d) => { a.put(rec); b.put(blob, key); if (what !== 'new') c.delete(key); d.delete(key) })
    done.push(`урок ${l.lesson.n} «${l.lesson.title}»: ${what === 'new' ? 'импортирован' : 'заменён новым'} (${mb(audio.bytes)})`)
  }
  return { done, kept, later }
}

async function importFile(file) {
  if (S.busy) return say('Сейчас импортируется урок с Мака — подождите несколько секунд и выберите файл снова.', 'warn')
  S.busy = true
  clearDownloads()
  say(`Читаю ${file.name} (${mb(file.size)})…`)
  try {
    let pack
    try { pack = JSON.parse(await file.text()) } catch { throw new Error('файл не читается как JSON: нужен файл из course.sh pack') }
    const { done } = await importPack(pack, null)
    await load()
    renderList()
    say('Готово: ' + done.join('; ') + '.', 'ok')
  } catch (e) {
    say('Не импортировано: ' + e.message, 'bad')
  } finally {
    S.busy = false
    $('#file').value = ''
  }
}

// ---------- the review page in the frame ----------

const waits = new Map()
let seq = 0

function post(msg, transfer = []) { S.frame?.contentWindow?.postMessage({ t: 'tekshir', ...msg }, '*', transfer) }

async function openReview(l) {
  if (S.busy) return say('Импортирую урок — подождите несколько секунд и откройте его снова.', 'warn')
  if (S.frame) return
  const group = S.lessons.filter((x) => x.pack === l.pack)
  const prefs = Object.fromEntries(Object.entries(await prefsAll()).filter(([k, v]) => PREF_KEYS[k]?.test(String(v))))
  S.group = { pack: l.pack, course: l.course, lessons: group }
  const frame = h('iframe', { id: 'frame', title: `Проверка: урок ${l.n}`, sandbox: 'allow-scripts', allow: 'autoplay' })
  frame.srcdoc = buildSrcdoc(l.page, l.lid, prefs)
  S.frame = frame
  clearDownloads()                             // links of an earlier export hold the work as it was then
  barMsg('')
  $('#review').replaceChildren(frame)
  document.body.classList.add('reviewing')
  $('#home').hidden = true
  $('#bar').hidden = false
}

function barMsg(text) {
  const el = $('#bar-msg')
  el.textContent = text
  el.hidden = !text
  document.body.style.setProperty('--note', text ? `${el.offsetHeight}px` : '0px')
}

/** Close the review page after it saved everything. If it could not (the phone's storage failed, or the page did
 *  not answer), the page stays open unless the author agrees to lose the unsaved marks. true: closed. */
async function closeReview() {
  if (!S.frame) return true
  const id = ++seq
  const ok = await new Promise((resolve) => {  // the page saves what is not saved yet; at most a few seconds
    waits.set(id, resolve)
    post({ type: 'flush', id })
    setTimeout(() => resolve(null), 4000)
  })
  waits.delete(id)
  if (ok !== true) {
    const why = ok === false ? 'Последние отметки НЕ сохранены на телефоне (ошибка хранилища).' : 'Страница проверки не ответила: последние отметки, возможно, не сохранены.'
    if (!confirm(`${why}\n\nЗакрыть урок и потерять их?\n\n«Отмена» — остаться (отметки ещё на экране; попробуйте ещё раз через минуту).`)) {
      barMsg(why + ' Урок не закрыт.')
      return false
    }
  }
  barMsg('')
  S.frame.remove()
  S.frame = S.group = null
  document.body.classList.remove('reviewing')
  $('#bar').hidden = true
  $('#home').hidden = false
  await load()
  renderList()
  sync('auto')                                 // leaving a lesson: its work goes, newer lessons come
  return true
}

const reply = (id, value, transfer) => post({ type: 'reply', id, value }, transfer)
const replyError = (id, error) => post({ type: 'reply', id, error })

window.addEventListener('message', async (e) => {
  const m = e.data
  if (!S.frame || e.source !== S.frame.contentWindow || e.origin !== 'null') return     // only the sandboxed page
  if (!m || typeof m !== 'object' || m.t !== 'tekshir' || typeof m.type !== 'string') return
  const g = S.group
  const lesson = typeof m.lid === 'string' ? g.lessons.find((x) => x.lid === m.lid) : null
  try {
    if (m.type === 'hello') {
      const work = {}
      for (const x of g.lessons) work[x.lid] = S.work.get(x.key)?.ver ?? null
      post({ type: 'init', pack: { course: g.course, title: g.lessons[0].title, lessons: g.lessons.map((x) => x.entry) }, work })
    } else if (m.type === 'flushed' && waits.has(m.id)) {
      waits.get(m.id)(m.ok === true)
    } else if (m.type === 'audio' && typeof m.id === 'number' && lesson) {
      const blob = await getOne('audio', lesson.key)
      if (!blob) return replyError(m.id, 'нет звука урока: импортируйте файл заново')
      const buf = await blob.arrayBuffer()
      reply(m.id, buf, [buf])
    } else if (m.type === 'save' && typeof m.id === 'number' && lesson) {
      if (!verShape(m.ver, lesson.entry)) return replyError(m.id, 'неверные данные урока')
      let rec
      await tx('work', 'readwrite', async (s) => {   // what is stored now: its send state stays
        const old = await reqP(s.get(lesson.key))
        rec = { ...(old || {}), key: lesson.key, course: lesson.course, lid: lesson.lid, pack: lesson.pack, ver: m.ver, savedAt: Date.now(), exportedAt: old?.exportedAt || 0 }
        s.put(rec)
      })
      S.work.set(lesson.key, rec)
      reply(m.id, true)
      sendSoon()
    } else if (m.type === 'pref' && PREF_KEYS[m.key]?.test(String(m.value))) {
      await tx('prefs', 'readwrite', (s) => s.put(String(m.value), m.key))
    }
  } catch (err) {
    if (typeof m.id === 'number') replyError(m.id, 'не сохранено на телефоне: ' + (err?.message || err))
  }
})

// ---------- the result ----------

function clearDownloads() {
  const box = $('#downloads')
  for (const a of box.querySelectorAll('a[href^="blob:"]')) URL.revokeObjectURL(a.href)
  box.replaceChildren()
  box.hidden = true
}

async function exportResult() {
  if (S.frame && !(await closeReview())) return      // not exported: the open lesson is not saved
  clearDownloads()
  const byCourse = new Map()
  for (const l of S.lessons) {
    const w = S.work.get(l.key)
    if (!w) continue
    if (!byCourse.has(l.course)) byCourse.set(l.course, [])
    byCourse.get(l.course).push({ lesson: l, work: w, hash: await workHash(w.ver) })
  }
  if (!byCourse.size) return say('Пока нечего отправлять.')
  const now = new Date()
  const files = [...byCourse].map(([course, items]) => new File(
    [JSON.stringify(resultOf(course, items, now, G.phone))], resultName(course, items.map((x) => x.lesson), now), { type: 'application/json' }))
  const items = [...byCourse.values()].flat()
  const built = Date.now()
  // "sent": on what is in storage now, and only where nothing was saved after these files were made
  const mark = async () => {
    const t = Date.now()
    await tx('work', 'readwrite', async (s) => {
      for (const { work } of items) {
        const cur = await reqP(s.get(work.key))
        if (cur && (cur.savedAt || 0) <= built) s.put({ ...cur, exportedAt: t })
      }
    })
    await load()
    renderList()
  }
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files, title: 'Проверка уроков' })
      await mark()
      return say('Отправлено. На Маке: course.sh unpack <курс> <файл> --dry-run, затем без --dry-run.', 'ok')
    } catch (e) {
      if (e?.name === 'AbortError') return say('Не отправлено (отменено). Работа на телефоне на месте.')
      say('Поделиться не вышло (' + (e?.message || e) + '): ниже ссылки на файлы.')
    }
  }
  // A tapped link proves nothing (iOS may only show a preview, or the author cancels): "sent" only when he says so.
  const box = $('#downloads')
  const sent = h('button', {
    type: 'button',
    onclick: async () => { await mark(); clearDownloads(); say('Отмечено как отправленное. Работа остаётся на телефоне.', 'ok') },
  }, 'Файл сохранён и отправлен на Mac')
  sent.hidden = true
  box.replaceChildren(h('p', {}, 'Файлы результата (нажмите, сохраните или отправьте на Mac, затем подтвердите):'), ...files.map((f) => {
    const a = h('a', { href: URL.createObjectURL(f), download: f.name, class: 'button' }, `Скачать ${f.name}`)
    a.addEventListener('click', () => { sent.hidden = false })
    return a
  }), sent)
  box.hidden = false
}

// ---------- GitHub: the author's private branch (obsidian: course.sh pocket) ----------
// Only api.github.com (CORS), with the token as a Bearer header: the branch's packs/ are downloaded once each (by
// their blob sha) and imported like a file; each lesson's work goes to results/<lesson>--<phone>.json when it changed
// since the last send, and counts as sent only when GitHub answers with the file's sha. Nothing is lost on a
// failure: the work stays here and is sent again.

const G = { cfg: null, phone: null, seen: {}, branchKeys: null, running: false, again: null, error: null, okAt: 0,
  progress: '', note: '', noteCls: '', timer: 0, retry: 0, done: 0, held: null, ctrls: new Set() }
const SEEN_MAX = 200
// No request may hang the sync (a captive or half-dead mobile network, a stale socket after the app was in the
// background): each has a time limit, a download only while no bytes come (a slow 15 MB lesson still arrives).
const REQ_MS = () => G.cfg?.timeout || 20_000
const STALL_MS = () => (G.cfg?.timeout || 20_000) * 1.5
const ABORTED = {
  timeout: { code: 'slow', text: 'GitHub не отвечает, повторю через минуту' },
  offline: { code: 'net', text: 'нет интернета' },
  restart: { code: 'restart', text: 'начинаю заново' },
}

/** Stop every request in flight (the phone went offline, or «Обновить» restarts a sync that hangs). */
function abortAll(why) {
  for (const c of G.ctrls) c.abort(why)
}

class GhError extends Error {
  constructor(p) { super(p.text); Object.assign(this, p) }
}

/** Lessons whose work changed since GitHub last confirmed it. */
const unsentGh = () => S.lessons.filter((l) => { const w = S.work.get(l.key); return w && (w.savedAt || 0) > (w.ghSavedAt || 0) }).length
const configured = () => !!(G.cfg?.token && repoOk(G.cfg.repo) && branchOk(G.cfg.branch))
const syncPut = (key, value) => tx('sync', 'readwrite', (s) => s.put(value, key))
const R = () => `/repos/${G.cfg.repo.split('/').map(encodeURIComponent).join('/')}`
const enc = encodeURIComponent

async function loadSync() {
  const [cfg, phone, seen, branchKeys, last] = await tx('sync', 'readonly', (s) =>
    Promise.all(['config', 'phone', 'seen', 'branchKeys', 'last'].map((k) => reqP(s.get(k)))))
  G.cfg = { ...GH_DEFAULT, token: '', api: GH_API, ...(cfg || {}) }
  G.seen = seen || {}
  G.branchKeys = Array.isArray(branchKeys) ? branchKeys : null
  G.okAt = last || 0
  G.phone = phone
  if (!G.phone) {
    const rnd = crypto.getRandomValues(new Uint8Array(4))
    G.phone = 'p' + [...rnd].map((b) => b.toString(16).padStart(2, '0')).join('')
    await syncPut('phone', G.phone)
  }
  // tests only: ?api=http://127.0.0.1:<port> (anything else means GitHub's own); kept, and taken off the address
  // so that the page opens offline from the precache
  const q = new URLSearchParams(location.search)
  if (q.has('api')) {
    G.cfg.api = apiBase(q.get('api'))
    const t = Number(q.get('timeout'))                // tests only, and only with a local API: shorter time limits
    G.cfg.timeout = G.cfg.api !== GH_API && t >= 100 ? t : undefined
    await syncPut('config', G.cfg)
    history.replaceState(null, '', location.pathname)
  }
}

/** A request to the API: what read(res, poke) makes of the answer (its JSON by default), or GhError (key, net,
 *  slow, restart, auth, rate, nobranch, notfound, conflict, server). Within REQ_MS, or abortAll; read may call
 *  poke() while bytes come: then only STALL_MS without any counts. */
async function gh(path, { method = 'GET', body, accept = 'application/vnd.github+json', where = '' } = {}, read = (res) => res.json()) {
  let headers
  try {
    headers = new Headers({ Accept: accept, Authorization: `Bearer ${G.cfg.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) })
  } catch {                                    // not a key a header can carry (an invisible character pasted with it)
    throw new GhError({ code: 'key', text: 'в ключе лишние символы — впишите его заново' })
  }
  const c = new AbortController()
  G.ctrls.add(c)
  let timer = setTimeout(() => c.abort('timeout'), REQ_MS())
  const poke = () => { clearTimeout(timer); timer = setTimeout(() => c.abort('timeout'), STALL_MS()) }
  const lost = (text) => new GhError(c.signal.aborted ? ABORTED[c.signal.reason] || ABORTED.timeout : { code: 'net', text })
  try {
    let res
    try {
      res = await fetch(G.cfg.api + path, {
        method, headers, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: c.signal,
        body: body ? JSON.stringify(body) : undefined,
      })
    } catch {
      throw lost('нет связи с GitHub')
    }
    if (!res.ok) {
      let message = ''
      try { message = String((await res.json())?.message || '') } catch { /* no JSON */ }
      throw new GhError({ ...ghProblem(res.status, res.headers, message, where, G.cfg), status: res.status })
    }
    try {
      return await read(res, poke)
    } catch (e) {
      if (e instanceof GhError || e?.permanent) throw e
      throw lost('связь прервалась, повторю')
    }
  } finally {
    clearTimeout(timer)
    G.ctrls.delete(c)
  }
}

async function branchInfo() {
  try {
    return await gh(`${R()}/branches/${enc(G.cfg.branch)}`, { where: 'branch' })
  } catch (e) {
    if (e.code === 'nobranch') await gh(R(), { where: 'repo' })     // a 404 here: the repository or the key's access
    throw e
  }
}

// ---------- sending the work ----------

async function setWork(key, fn) {
  await tx('work', 'readwrite', async (s) => {
    const cur = await reqP(s.get(key))
    if (cur) s.put(fn(cur))
  })
  const cur = await getOne('work', key)
  if (cur) S.work.set(key, cur)
}

async function currentSha(path) {
  try {
    return (await gh(`${R()}/contents/${path}?ref=${enc(G.cfg.branch)}`, { where: 'file' })).sha || null
  } catch (e) {
    if (e.status === 404) return null
    throw e
  }
}

async function sendOne(l, w) {
  const hash = await workHash(w.ver)
  const bytes = new TextEncoder().encode(JSON.stringify(resultOf(l.course, [{ lesson: l, work: w, hash }], new Date(), G.phone)))
  const path = resultPath(l.lid, G.phone)
  const put = async () => {
    const sha = await currentSha(path)
    const body = { message: `tekshir: ${l.lid} с телефона`, content: encodeBase64(bytes), branch: G.cfg.branch, ...(sha ? { sha } : {}) }
    return gh(`${R()}/contents/${path}`, { method: 'PUT', body, where: 'put' })
  }
  let out
  try { out = await put() } catch (e) {
    if (e.code !== 'conflict') throw e
    out = await put()                          // the file changed meanwhile: its sha again, once
  }
  const want = await gitBlobSha(bytes)
  if (out?.content?.sha !== want) throw new GhError({ code: 'server', text: 'GitHub не подтвердил файл, повторю' })
  const t = Date.now()
  await setWork(l.key, (cur) => ({
    ...cur, ghSavedAt: Math.max(cur.ghSavedAt || 0, w.savedAt), ghSentAt: t, ghSha: out.content.sha, ghHash: hash, ghError: null,
    exportedAt: (cur.savedAt || 0) <= w.savedAt ? Math.max(cur.exportedAt || 0, t) : cur.exportedAt,
  }))
}

async function sendAll() {
  for (const l of S.lessons) {
    const w = S.work.get(l.key)
    if (!w || (w.savedAt || 0) <= (w.ghSavedAt || 0)) continue
    try {
      await sendOne(l, w)
    } catch (e) {
      if (!(e instanceof GhError) || ['key', 'net', 'slow', 'restart', 'auth', 'rate', 'nobranch', 'notfound'].includes(e.code)) throw e
      await setWork(l.key, (cur) => ({ ...cur, ghError: e.text }))       // this lesson only; the others go on
    }
  }
}

// ---------- receiving the lessons ----------

async function download(e) {
  const { parts, got } = await gh(`${R()}/git/blobs/${e.sha}`, { accept: 'application/vnd.github.raw', where: 'blob' }, async (res, poke) => {
    const total = e.size || Number(res.headers.get('content-length')) || 0
    const parts = []
    let got = 0
    poke()                                      // from here on: only a stall stops it
    const reader = res.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      poke()
      parts.push(value)
      got += value.length
      G.progress = `Скачиваю урок с Мака: ${mb(got)}${total ? ` из ${mb(total)}` : ''}…`
      renderProgress()
    }
    return { parts, got }
  })
  let bytes = new Uint8Array(got)
  let at = 0
  for (const p of parts) { bytes.set(p, at); at += p.length }
  let data
  try { data = JSON.parse(new TextDecoder().decode(bytes)) } catch { throw permanent('файл с GitHub не читается как JSON') }
  if (data && typeof data === 'object' && data.encoding === 'base64' && typeof data.content === 'string' && !data.format) {
    bytes = decodeBase64(data.content)           // the JSON form of the blob, if raw was not given
    try { data = JSON.parse(new TextDecoder().decode(bytes)) } catch { throw permanent('файл с GitHub не читается как JSON') }
  }
  if (await gitBlobSha(bytes) !== e.sha) throw new GhError({ code: 'server', text: 'урок скачался не целиком, повторю' })
  return data
}

/** A pack taken before is taken again only if a lesson of it is no longer on the phone (deleted here). */
const stillHere = (seen) => seen.outcome === 'bad' || seen.keys.every((k) => S.lessons.some((l) => l.key === k) || S.pending.has(k))

async function receive(br) {
  const tree = await gh(`${R()}/git/trees/${enc(br.commit.commit.tree.sha)}?recursive=1`)
  const packs = (tree.tree || []).filter((x) => x.type === 'blob' && isPackPath(x.path))
  const keys = new Set()
  const notes = []
  for (const e of packs) {
    let seen = G.seen[e.sha]
    if (seen && !stillHere(seen)) seen = null
    if (!seen) {
      // downloaded once: kept in memory while it cannot be imported yet (a lesson opened meanwhile)
      const pack = G.held?.sha === e.sha ? G.held.pack : await download(e)
      if (S.frame || S.busy) {                         // never import under an open lesson or another import
        G.held = { sha: e.sha, pack }
        note('С Мака: ' + [...notes, 'скачан новый файл урока — возьму его, когда вы закроете урок'].join('; ') + '.', 'ok')
        return                                         // taken after the lesson is closed (closeReview syncs)
      }
      G.held = null
      let outcome
      S.busy = true
      try {
        const r = await importPack(pack, { path: e.path, sha: e.sha }, (t) => { G.progress = t; renderProgress() })
        outcome = r.later.length ? 'later' : r.kept.length ? 'kept' : 'imported'
        notes.push(...r.done)
      } catch (err) {
        if (!err.permanent) throw err                 // storage: nothing kept, downloaded again next time
        outcome = 'bad'
        notes.push(`${e.path}: не импортирован — ${err.message}`)
      } finally {
        S.busy = false
      }
      if (outcome === 'later') {
        G.held = { sha: e.sha, pack }
        await load()
        renderList()
        note('С Мака: ' + notes.join('; ') + '.', 'ok')
        return
      }
      seen = { path: e.path, keys: (pack?.lessons || []).filter((l) => l && typeof l.id === 'string').map((l) => keyOf(pack.course, l.id)), at: Date.now(), outcome }
      G.seen[e.sha] = seen
      const all = Object.entries(G.seen).sort((a, b) => b[1].at - a[1].at).slice(0, SEEN_MAX)
      G.seen = Object.fromEntries(all)
      await syncPut('seen', G.seen)
      await load()
      renderList()
    }
    for (const k of seen.keys) keys.add(k)
  }
  G.branchKeys = [...keys]
  await syncPut('branchKeys', G.branchKeys)
  if (notes.length) note('С Мака: ' + notes.join('; ') + '.', notes.some((n) => n.includes('не импортирован')) ? 'bad' : 'ok')
}

// ---------- when ----------

/** One sync at a time; asked again while it runs, it runs once more after. why: auto (send, then receive unless a
 *  lesson is open), send (only the work), check (the settings: says so when all is well). */
async function sync(why = 'auto') {
  if (!G.cfg) return
  if (G.running) {
    G.again = G.again === 'auto' || G.again === 'check' ? G.again : why
    return
  }
  clearTimeout(G.timer)
  if (!configured()) return renderSync()
  if (!navigator.onLine) {
    G.error = { code: 'net', text: 'нет интернета' }
    renderSync()
    return renderList()
  }
  G.running = true
  G.error = null
  if (why === 'check') note('')
  renderSync()
  try {
    const br = await branchInfo()
    await sendAll()
    if (why !== 'send' && !S.frame) await receive(br)
    G.okAt = Date.now()
    await syncPut('last', G.okAt)
    if (unsentGh()) {                            // one lesson refused (GitHub 5xx…): again in a while
      clearTimeout(G.retry)
      G.retry = setTimeout(() => sync('send'), 120_000)
    }
    if (why === 'check') {
      note(`Ключ подходит: ${G.cfg.repo}, ветка ${G.cfg.branch}.` + (G.note && G.note.startsWith('С Мака') ? ' ' + G.note : ''), 'ok')
      $('#gh-setup').open = false
    }
  } catch (e) {
    G.error = e instanceof GhError ? { code: e.code, text: e.text, retryAt: e.retryAt } : { code: 'other', text: 'ошибка: ' + (e?.message || e) }
    if (e?.code === 'restart') G.error = null    // «Обновить» stopped it: it runs again right away
    if (e?.code === 'rate') {
      clearTimeout(G.retry)
      G.retry = setTimeout(() => sync('auto'), Math.min(Math.max(e.retryAt - Date.now(), 5000), 3600_000))
    } else if (e?.code === 'slow') {
      clearTimeout(G.retry)
      G.retry = setTimeout(() => sync('auto'), 60_000)
    }
  } finally {
    G.running = false
    G.progress = ''
    G.done++
    renderSync()
    renderList()
    if (G.again) {
      const next = G.again
      G.again = null
      sync(next)
    }
  }
}

/** After a save: the work goes a few seconds later (marks come in bursts). */
function sendSoon() {
  if (!configured()) return
  clearTimeout(G.timer)
  G.timer = setTimeout(() => sync('send'), 3000)
}

// ---------- its section ----------

function note(text, cls = '') {
  G.note = text
  G.noteCls = cls
  renderSync()
}

function renderProgress() {
  const el = $('#gh-progress')
  el.textContent = G.progress
  el.hidden = !G.progress
}

function renderSync() {
  if (!G.cfg) return
  const el = $('#gh-state')
  let text, cls
  if (!configured()) [text, cls] = ['Не настроено: впишите ключ ниже — тогда уроки с Мака приходят сами, а отметки уходят сами.', 'warn']
  else if (G.running) [text, cls] = ['Связываюсь с GitHub…', '']
  else if (G.error?.code === 'net' || !navigator.onLine) [text, cls] = ['Нет интернета: уроки и отметки — когда он появится. Проверять можно и так.', 'warn']
  else if (G.error) [text, cls] = [G.error.text[0].toUpperCase() + G.error.text.slice(1) + '.', 'bad']
  else if (G.okAt && unsentGh()) [text, cls] = [`GitHub: уроки получены (${hhmm(G.okAt)}), но отметки не отправлены (уроков: ${unsentGh()}) — повторю.`, 'warn']
  else if (G.okAt) [text, cls] = [`GitHub: всё получено и отправлено (${hhmm(G.okAt)}).`, 'ok']
  else [text, cls] = ['GitHub: ещё не связывались.', '']
  el.textContent = text
  el.className = 'state ' + cls
  renderProgress()
  const n = $('#gh-note')
  n.textContent = G.note
  n.className = 'msg ' + G.noteCls
  n.hidden = !G.note
  $('#gh-sync').disabled = !configured()          // also while it runs: a tap restarts a sync that hangs
  $('#gh-forget').disabled = !G.cfg.token
  $('#gh-token').placeholder = G.cfg.token ? 'ключ сохранён на телефоне' : 'github_pat_…'
  $('#gh-api').textContent = G.cfg.api === GH_API ? '' : `API: ${G.cfg.api} (проверка)`
  $('#gh-api').hidden = G.cfg.api === GH_API
  const box = $('#gh-pending')
  box.replaceChildren(...[...S.pending.values()].map((p) => h('button', {
    type: 'button', class: 'pending-take', onclick: () => takePending(p),
  }, `Взять новый файл урока ${p.n} с Мака`)))
  box.hidden = !S.pending.size
  document.body.dataset.sync = G.running ? 'running' : 'idle'
  document.body.dataset.syncs = String(G.done)          // syncs finished (for tests)
}

async function takePending(p) {
  if (S.busy || G.running) return
  S.busy = true
  try {
    const { done } = await importPack(p.pack, p.src)
    note('С Мака: ' + done.join('; ') + '.', 'ok')
  } catch (e) {
    note('Не импортировано: ' + e.message, 'bad')
  } finally {
    S.busy = false
    await load()
    renderList()
    renderSync()
  }
}

async function saveSettings() {
  const repo = $('#gh-repo').value.trim(), branch = $('#gh-branch').value.trim(), typed = $('#gh-token').value
  if (!repoOk(repo)) return note('Репозиторий пишется как владелец/имя, например doossee/obsidian.', 'bad')
  if (!branchOk(branch)) return note('Неверное имя ветки.', 'bad')
  const { token, problem } = tokenOf(typed.trim() ? typed : G.cfg.token)
  if (problem) return note(problem, 'bad')
  G.cfg = { ...G.cfg, repo, branch, token }
  await syncPut('config', G.cfg)
  $('#gh-token').value = ''
  await sync('check')
}

async function forgetToken() {
  G.cfg = { ...G.cfg, token: '' }
  await syncPut('config', G.cfg)
  G.error = null
  $('#gh-token').value = ''
  $('#gh-setup').open = true
  note('Ключ забыт на этом телефоне. Уроки и результаты — файлами, пока не впишете ключ снова (старый можно удалить на GitHub).')
  renderList()
}

function initSync() {
  $('#gh-repo').value = G.cfg.repo
  $('#gh-branch').value = G.cfg.branch
  $('#gh-setup').open = !configured()
  renderSync()
  renderList()
  sync('auto')                                  // on open
}

// ---------- start ----------

async function offlineState() {
  const el = $('#offline')
  if (!('serviceWorker' in navigator)) { el.textContent = 'Этот браузер не умеет работать без интернета.'; return }
  try {
    await navigator.serviceWorker.register('../sw.js', { scope: '../' })
    await navigator.serviceWorker.ready
    // the precache keeps its entries with a revision in the query
    const ok = !!(await caches.match(new URL('./index.html', location.href).href, { ignoreSearch: true }))
    el.textContent = ok ? 'Страница сохранена на телефоне: открывается без интернета.'
      : 'Сохраняю страницу для работы без интернета… Не закрывайте её и не выключайте интернет, пока здесь не появится «Страница сохранена на телефоне».'
    el.className = ok ? 'state ok' : 'state warn'
    if (!ok) setTimeout(offlineState, 2000)
  } catch {
    el.textContent = navigator.onLine ? 'Не удалось сохранить страницу для работы без интернета.' : 'Нет интернета: откройте страницу один раз с интернетом.'
    el.className = 'state warn'
  }
}

async function storageState() {
  const el = $('#storage')
  try {
    const persisted = (await navigator.storage?.persisted?.()) || (await navigator.storage?.persist?.())
    const est = await navigator.storage?.estimate?.()
    el.textContent = (persisted ? 'Хранилище закреплено (браузер не сотрёт его сам). ' : 'Браузер может очистить хранилище, если места мало: отправляйте результат. ')
      + (est?.usage != null ? `Занято ${mb(est.usage)}.` : '')
  } catch { el.textContent = '' }
}

function where() {
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches
  $('#where').textContent = standalone
    ? 'Открыто с экрана «Домой». Импортируйте и проверяйте здесь.'
    : 'Открыто в браузере. На iPhone страница с экрана «Домой» хранит всё отдельно от Safari: добавьте её («Поделиться» → «На экран Домой»), '
      + 'откройте значок один раз ПРИ ИНТЕРНЕТЕ и дождитесь строки «Страница сохранена на телефоне» — импорт и проверка тоже там.'
}

$('#file').addEventListener('change', (e) => { const f = e.target.files?.[0]; if (f) importFile(f) })
$('#export').addEventListener('click', exportResult)
$('#back').addEventListener('click', closeReview)
$('#bar-export').addEventListener('click', exportResult)
$('#gh-sync').addEventListener('click', () => {
  if (!G.running) return sync('auto')
  G.again = G.again === 'check' ? 'check' : 'auto'   // a sync that hangs: stopped, and started again
  abortAll('restart')
})
$('#gh-check').addEventListener('click', saveSettings)
$('#gh-forget').addEventListener('click', forgetToken)
document.addEventListener('visibilitychange', () => {
  if (document.hidden && S.frame) post({ type: 'flush', id: 0 })
  if (!document.hidden) sync(S.frame ? 'send' : 'auto')
})
addEventListener('online', () => sync(S.frame ? 'send' : 'auto'))
addEventListener('offline', () => { abortAll('offline'); renderSync(); renderList() })
where()
load().then(renderList).then(loadSync).then(initSync, (e) => say('Хранилище недоступно: ' + e.message, 'bad'))
offlineState()
storageState()
