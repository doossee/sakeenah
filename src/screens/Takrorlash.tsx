import { useMemo, useState } from 'react'
import type { ChoiceQuestion, Course, Lesson, Question } from '../content/types'
import { answer, dayKey, dueCards, type State } from '../lib/core'
import { href } from '../lib/router'
import { update } from '../lib/store'
import { haptic } from '../lib/telegram'
import { Icon } from '../components/Icon'
import { TabBar } from '../components/TabBar'

function find(course: Course, id: string): { q: Question; lesson: Lesson; stepId: string } | undefined {
  for (const lesson of course.lessons)
    for (const st of lesson.steps)
      for (const q of st.questions) if (q.id === id) return { q, lesson, stepId: st.id }
  return undefined
}

/** Today's queue: questions met before, due now. Shown as recall cards: think first, then check yourself. */
export function Takrorlash({ course, s }: { course: Course; s: State }) {
  const today = dayKey()
  const queue = useMemo(() => dueCards(s, today).map((id) => find(course, id)).filter((x) => !!x), [course]) // eslint-disable-line react-hooks/exhaustive-deps
  const [i, setI] = useState(0)
  const [open, setOpen] = useState(false)
  const item = queue[i]
  const grade = (good: boolean) => {
    if (!item) return
    update((st) => answer(st, item.q.id, good, today))
    haptic(good ? 'good' : 'tap')
    setOpen(false)
    setI(i + 1)
  }
  const right = item && (item.q.kind === 'choice' ? (item.q as ChoiceQuestion).options[(item.q as ChoiceQuestion).answer] : item.q.items.join(' → '))

  return (
    <div className="screen">
      <main className="screen-body with-tabs">
        <span className="over">Takrorlash</span>
        {!item ? (
          <>
            <h1>{queue.length ? 'Bugungi takrorlash tugadi' : 'Bugun takrorlash yo‘q'}</h1>
            <p className="meta" style={{ margin: 0 }}>Javob bergan savollaringiz 1, 3, 7 va 21 kundan keyin qaytadi: shunda yodda qoladi.</p>
            <a className="btn" href={href({ name: 'kurs' })}>Darsga qaytish</a>
          </>
        ) : (
          <>
            <div className="row between"><span className="small">{item.lesson.title}</span><span className="small" style={{ color: 'var(--teal-dark)' }}>{i + 1} / {queue.length}</span></div>
            <section className="card stack" style={{ gap: 14, minHeight: 220 }}>
              <h2 style={{ fontSize: 20 }}>{item.q.prompt}</h2>
              {open ? (
                <>
                  <p style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--teal-dark)' }}>{right}</p>
                  {item.q.explain && <p style={{ margin: 0, lineHeight: '22px', fontWeight: 600 }}>{item.q.explain}</p>}
                  {item.q.at !== undefined && <a className="link row" href={href({ name: 'dars', lessonId: item.lesson.id, step: item.stepId, t: item.q.at })}><Icon name="play" size={16} filled />Darsdagi joyni tinglash</a>}
                </>
              ) : <p className="meta" style={{ margin: 0 }}>Avval o‘zingiz eslang, keyin javobni oching.</p>}
            </section>
            {open ? (
              <div className="row">
                <button type="button" className="btn light" onClick={() => grade(false)}>Eslay olmadim</button>
                <button type="button" className="btn" style={{ minHeight: 48 }} onClick={() => grade(true)}>Esladim</button>
              </div>
            ) : <button type="button" className="btn" onClick={() => setOpen(true)}>Javobni ko‘rish</button>}
          </>
        )}
      </main>
      <TabBar active="takrorlash" />
    </div>
  )
}
