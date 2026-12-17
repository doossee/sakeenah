// The author's offline review on the phone (/tekshir/): import a pack (course.sh pack) from the Files app, keep it
// and the work in IndexedDB, run the pack's own review page in a sandboxed iframe, send the result back to the Mac
// (course.sh unpack). Plain JS, no framework; precached by the app's service worker. Russian copy: the author's
// private tool, not part of the app, which never links here.
import { buildSrcdoc, decodeBase64, importDecision, packProblem, progress, resultName, resultOf, verShape } from './core.js'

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
    const req = indexedDB.open('tekshir', 1)
    req.onupgradeneeded = () => {
      const db = req.result
      db.createObjectStore('lessons', { keyPath: 'key' })      // a pack's lesson: what the page loads, its page code
      db.createObjectStore('audio')                            // key → Blob (the lesson's mp3)
      db.createObjectStore('work', { keyPath: 'key' })         // key → the verified file as the page saved it
      db.createObjectStore('prefs')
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

const S = { lessons: [], work: new Map(), frame: null, group: null, busy: false }

async function load() {
  S.lessons = (await getAll('lessons')).sort((a, b) => a.course.localeCompare(b.course) || a.n - b.n)
  S.work = new Map((await getAll('work')).map((w) => [w.key, w]))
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
      return h('li', { class: 'lesson' },
        h('button', { type: 'button', class: 'open', onclick: () => openReview(l), 'aria-label': `Открыть урок ${l.n}: ${l.name}` },
          h('span', { class: 'n' }, l.n),
          h('span', { class: 'body' },
            h('span', { class: 't' }, l.name),
            h('span', { class: 'sub' }, `проверено ${st.done} из ${st.segments}`,
              st.approved.text && h('span', { class: 'chip ok' }, 'текст проверен'),
              unsent(w) ? h('span', { class: 'chip warn' }, 'не отправлено') : w?.exportedAt ? h('span', { class: 'chip' }, `отправлено ${when(w.exportedAt)}`) : null),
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
  await tx(['lessons', 'audio', 'work'], 'readwrite', (a, b, c) => { a.delete(l.key); b.delete(l.key); c.delete(l.key) })
  await load()
  renderList()
  say(`Урок ${l.n} удалён.`)
}

// ---------- import ----------

async function importFile(file) {
  if (S.busy) return
  S.busy = true
  clearDownloads()
  say(`Читаю ${file.name} (${mb(file.size)})…`)
  try {
    let pack
    try { pack = JSON.parse(await file.text()) } catch { throw new Error('файл не читается как JSON: нужен файл из course.sh pack') }
    const problem = packProblem(pack)
    if (problem) throw new Error(problem)
    const done = []
    for (const l of pack.lessons) {
      const key = keyOf(pack.course, l.id)
      const existing = await getOne('lessons', key), work = await getOne('work', key)
      const what = importDecision(existing, work, pack, l)
      if (what === 'same') {
        done.push(`урок ${l.lesson.n}: этот файл уже импортирован, работа на месте`)
        continue
      }
      if (what === 'ask') {
        const why = (existing.packMade || 0) > pack.made ? 'этот файл старее уже импортированного'
          : unsent(work) ? 'на телефоне есть НЕ отправленная работа по нему'
            : `работа по нему отправлена ${when(work.exportedAt)}, но в новом файле её нет (на Маке ещё не сделан course.sh unpack?)`
        if (!confirm(`Урок ${l.lesson.n} уже есть, и ${why}.\n\nЗаменить урок новым файлом? Работа по нему на телефоне будет потеряна.\n\n«Отмена» — оставить как есть (сначала «Отправить результат» и course.sh unpack).`)) {
          done.push(`урок ${l.lesson.n}: оставлен как был`)
          continue
        }
      }
      say(`Урок ${l.lesson.n}: звук…`)
      const bytes = decodeBase64(l.audio.base64)
      if (bytes.length !== l.audio.bytes) throw new Error(`урок ${l.lesson.n}: звук повреждён (размер)`)
      if (crypto.subtle && l.audio.sha256) {
        const hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('')
        if (hex !== l.audio.sha256) throw new Error(`урок ${l.lesson.n}: звук повреждён (контрольная сумма)`)
      }
      const blob = new Blob([bytes], { type: 'audio/mpeg' })
      const { audio, ...entry } = l
      const rec = {
        key, course: pack.course, title: pack.title, lid: l.id, n: l.lesson.n, name: l.lesson.title, pack: pack.id,
        packMade: pack.made, entry, page: pack.page, audioBytes: audio.bytes, importedAt: Date.now(),
      }
      await tx(['lessons', 'audio', 'work'], 'readwrite', (a, b, c) => { a.put(rec); b.put(blob, key); if (what !== 'new') c.delete(key) })
      done.push(`урок ${l.lesson.n} «${l.lesson.title}»: импортирован (${mb(audio.bytes)})`)
    }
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
      const old = S.work.get(lesson.key)
      const rec = { key: lesson.key, course: lesson.course, lid: lesson.lid, pack: lesson.pack, ver: m.ver, savedAt: Date.now(), exportedAt: old?.exportedAt || 0 }
      await tx('work', 'readwrite', (s) => s.put(rec))
      S.work.set(lesson.key, rec)
      reply(m.id, true)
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
    byCourse.get(l.course).push({ lesson: l, work: w })
  }
  if (!byCourse.size) return say('Пока нечего отправлять.')
  const now = new Date()
  const files = [...byCourse].map(([course, items]) => new File(
    [JSON.stringify(resultOf(course, items, now))], resultName(course, items.map((x) => x.lesson), now), { type: 'application/json' }))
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
document.addEventListener('visibilitychange', () => { if (document.hidden && S.frame) post({ type: 'flush', id: 0 }) })
where()
load().then(renderList, (e) => say('Хранилище недоступно: ' + e.message, 'bad'))
offlineState()
storageState()
