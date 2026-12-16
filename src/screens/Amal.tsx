import { useEffect, useRef, useState } from 'react'
import { PRAYERS, type Course, type Prayer } from '../content/types'
import { addDays, checkin, dayKey, makePlan, pendingCheckin, writeNote, type State } from '../lib/core'
import { go } from '../lib/router'
import { update } from '../lib/store'
import { haptic } from '../lib/telegram'
import { Icon } from '../components/Icon'
import { TabBar } from '../components/TabBar'
import { current } from './Kurs'

/** The lesson whose practices to offer: the one asked for, else the latest with practices up to the current one. */
function lessonFor(course: Course, s: State, lessonId?: string) {
  const asked = course.lessons.find((l) => l.id === lessonId)
  if (asked?.practices.length) return asked
  const upTo = current(course, s).lesson.n
  return [...course.lessons].reverse().find((l) => l.n <= upTo && l.practices.length) ?? course.lessons.find((l) => l.practices.length)
}

export function Amal({ course, s, lessonId }: { course: Course; s: State; lessonId?: string }) {
  const today = dayKey()
  const lesson = lessonFor(course, s, lessonId)
  const ask = pendingCheckin(s, today)
  const plan = s.plan
  const [pick, setPick] = useState(plan?.practiceId ?? lesson?.practices[0]?.id)
  const [prayer, setPrayer] = useState<Prayer>(plan?.prayer ?? 'bomdod')
  const [editing, setEditing] = useState(!plan || (!!lessonId && plan.lessonId !== lessonId))
  const [note, setNote] = useState(s.notes[today] ?? '')
  // the reflection is saved while typing (and on leaving), so closing the app loses nothing
  const pending = useRef<{ text: string; timer?: ReturnType<typeof setTimeout> }>({ text: note })
  const flush = () => {
    clearTimeout(pending.current.timer)
    const text = pending.current.text
    update((st) => ((st.notes[today] ?? '') === text ? st : writeNote(st, today, text)))
  }
  const onNote = (text: string) => {
    setNote(text)
    pending.current.text = text
    clearTimeout(pending.current.timer)
    pending.current.timer = setTimeout(flush, 400)
  }
  useEffect(() => {
    const away = () => { if (document.visibilityState === 'hidden') flush() }
    document.addEventListener('visibilitychange', away)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', away)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const prayerName = (p: Prayer) => PRAYERS.find((x) => x.id === p)!.name
  const chosen = lesson?.practices.find((p) => p.id === pick)

  const start = () => {
    if (!lesson || !chosen) return
    update((st) => makePlan(st, { lessonId: lesson.id, practiceId: chosen.id, text: chosen.text, prayer }, today))
    haptic('good')
    setEditing(false)
  }
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6))

  return (
    <div className="screen">
      <main className="screen-body with-tabs">
        {ask && plan && (
          <section className="card stack" style={{ gap: 10, background: 'var(--accent-tint)', boxShadow: 'none' }} aria-label="Kechagi amal">
            <span className="row small" style={{ color: 'var(--on-accent)' }}><Icon name="bell" size={18} />Kecha, {prayerName(plan.prayer)}dan keyin</span>
            <h2>{plan.text}: qila oldingizmi?</h2>
            <div className="row">
              <button type="button" className="btn" style={{ minHeight: 48 }} onClick={() => { update((st) => checkin(st, ask, true, today)); haptic('good') }}>Ha, qildim</button>
              <button type="button" className="btn light" onClick={() => update((st) => checkin(st, ask, false, today))}>Bo‘lmadi</button>
            </div>
          </section>
        )}

        {!editing && plan ? (
          <>
            <span className="over">Sizning amalingiz</span>
            <h1>{plan.text}</h1>
            <p className="meta" style={{ margin: 0 }}>Qachon: har kuni {prayerName(plan.prayer)} namozidan keyin</p>
            <ol className="week" aria-label="Oxirgi 7 kun">
              {week.map((d) => {
                const v = s.checkins[d]
                return (
                  <li key={d} className={v === true ? 'yes' : v === false ? 'no' : ''} title={d}>
                    {v === true ? <Icon name="check" size={18} strokeWidth={3} /> : v === false ? <Icon name="x" size={16} strokeWidth={3} /> : <span aria-hidden="true">{Number(d.slice(8))}</span>}
                    <span className="sr-only">{d}: {v === true ? 'qilindi' : v === false ? 'bo‘lmadi' : 'javob yo‘q'}</span>
                  </li>
                )
              })}
            </ol>
            <section className="card stack" style={{ gap: 8 }}>
              <h2>Bugungi muhosaba</h2>
              <p className="small" style={{ margin: 0 }}>Bugun nima bo‘ldi, nima bo‘lmadi? Buni faqat siz ko‘rasiz.</p>
              <label className="sr-only" htmlFor="note">Muhosaba</label>
              <textarea id="note" value={note} onChange={(e) => onNote(e.target.value)} onBlur={flush} />
            </section>
            <button type="button" className="btn light" onClick={() => setEditing(true)}>Boshqa amal tanlash</button>
          </>
        ) : lesson ? (
          <>
            <span className="small" style={{ color: 'var(--teal-dark)' }}>{lesson.title}</span>
            {lesson.draft && <span className="draft-badge">Namuna: amallar hali tekshirilmagan</span>}
            <h1>Darsni hayotga tatbiq qiling</h1>
            <p className="meta" style={{ margin: 0 }}>Bitta kichik amal tanlang va vaqtini belgilang.</p>
            <span className="over" style={{ color: 'var(--ink-3)' }}>Tavsiya etilgan amallar</span>
            <div className="stack" role="radiogroup" aria-label="Amallar" style={{ gap: 10 }}>
              {lesson.practices.map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={p.id === pick} className="radio" onClick={() => setPick(p.id)}>
                  <span className="dot" aria-hidden="true">{p.id === pick && <Icon name="check" size={16} strokeWidth={3} />}</span>{p.text}
                </button>
              ))}
            </div>
            <section className="card stack" style={{ gap: 10 }}>
              <span><b>Qachon:</b> <span className="meta">namozdan keyin</span></span>
              <div className="chips prayers" role="radiogroup" aria-label="Namoz vaqti">
                {PRAYERS.map((p) => (
                  <button key={p.id} type="button" role="radio" aria-checked={p.id === prayer} aria-pressed={p.id === prayer} className="chip" onClick={() => setPrayer(p.id)}>{p.name}</button>
                ))}
              </div>
              <b>Men:</b>
              <span className="pill teal" style={{ fontSize: 15, padding: '10px 14px', borderRadius: 14 }}>{chosen?.text ?? '—'}</span>
            </section>
            <div className="note"><Icon name="bell" size={20} /><span>Ertaga ilovani ochganingizda so‘raymiz: {prayerName(prayer)}dan keyin qila oldingizmi?</span></div>
            <button type="button" className="btn" onClick={start} disabled={!chosen}>Amalni boshlash</button>
          </>
        ) : (
          <>
            <h1>Amal</h1>
            <p className="meta">Darsni tinglang: undan keyin bu yerda amal tanlaysiz.</p>
            <button type="button" className="btn" onClick={() => go({ name: 'kurs' })}>Kursga</button>
          </>
        )}
      </main>
      <TabBar active="amal" />
    </div>
  )
}
