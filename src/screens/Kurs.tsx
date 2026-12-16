import { useEffect, useRef } from 'react'
import type { Course, Lesson } from '../content/types'
import { dayKey, isPaused, mmss, pendingCheckin, streak, type State } from '../lib/core'
import { dueQuestions } from '../lib/course'
import { href } from '../lib/router'
import { Icon } from '../components/Icon'
import { TabBar } from '../components/TabBar'

/** The lesson to continue: the first one with an unfinished step, among those ready to listen to when there are such. */
export function current(course: Course, s: State): { lesson: Lesson; stepIndex: number } {
  const open = course.lessons.filter((l) => !l.soon)
  for (const lesson of [...open, ...course.lessons]) {
    const done = s.lessons[lesson.id]?.done ?? []
    const i = lesson.steps.findIndex((st) => !done.includes(st.id))
    if (i >= 0) return { lesson, stepIndex: i }
  }
  return { lesson: course.lessons[course.lessons.length - 1]!, stepIndex: 0 }
}

export function lessonDone(lesson: Lesson, s: State): boolean {
  const done = s.lessons[lesson.id]?.done ?? []
  return lesson.steps.every((st) => done.includes(st.id))
}

/** What the path node says: the cause's number, or M (muqaddima) / X (xulosa). */
export const nodeLabel = (title: string) => /^(\d+)-/.exec(title)?.[1] ?? title.charAt(0).toUpperCase()

const OFFSETS = [0, 48, 96, 48] // the zigzag of the path, px from the left

export function Kurs({ course, s }: { course: Course; s: State }) {
  const today = dayKey()
  const { lesson, stepIndex } = current(course, s)
  const finished = course.lessons.filter((l) => lessonDone(l, s)).length
  const step = lesson.steps[stepIndex]!
  const pos = s.lessons[lesson.id]?.pos
  const resumeAt = pos !== undefined && pos >= step.start && pos < step.end ? pos : step.start
  const due = dueQuestions(course, s, today).length
  const ask = pendingCheckin(s, today)
  const days = streak(s, today)
  const nowRef = useRef<HTMLLIElement>(null)
  useEffect(() => {
    nowRef.current?.scrollIntoView({ block: 'center' })
  }, [])

  return (
    <div className="screen">
      <main className="screen-body with-tabs">
        <div className="row between">
          <span className="over" style={{ color: 'var(--ink-3)' }}>{course.source}</span>
          <a className="pill accent" href={href({ name: 'profil' })} aria-label={`${days} kun ketma-ket${isPaused(s, today) ? ', pauzada' : ''}`}>
            <Icon name="flame" size={18} />
            {isPaused(s, today) ? 'Pauza' : `${days} kun ketma-ket`}
          </a>
        </div>

        <div className="stack" style={{ gap: 4 }}>
          <h1>{course.title}</h1>
          <span className="meta">{course.author} · {course.lessons.length} dars · ~{(course.lessons.reduce((a, l) => a + l.duration, 0) / 3600).toFixed(1).replace('.', ',')} soat</span>
        </div>
        <div className="row">
          <div className="bar grow" role="progressbar" aria-label="Kurs bo‘yicha" aria-valuemin={0} aria-valuemax={course.lessons.length} aria-valuenow={finished}>
            <span style={{ width: `${Math.max(3, (finished / course.lessons.length) * 100)}%` }} />
          </div>
          <span className="small" style={{ color: 'var(--teal-dark)' }}>{finished} / {course.lessons.length} dars</span>
        </div>

        <section className="card stack" style={{ gap: 10 }} aria-label="Davom etish">
          <span className="over">Davom etish</span>
          <div className="row">
            <div className="grow stack" style={{ gap: 8 }}>
              <h2>{lesson.title}</h2>
              <span className="meta">{stepIndex + 1}-qism, {mmss(resumeAt)} dan · {stepIndex + 1} / {lesson.steps.length} qadam</span>
              <div className="segs" aria-hidden="true">
                {lesson.steps.map((st, i) => <span key={st.id} className={i < stepIndex ? 'done' : i === stepIndex ? 'now' : ''} />)}
              </div>
            </div>
            <a className="round play" href={href({ name: 'dars', lessonId: lesson.id, step: step.id })} aria-label={`${lesson.title}: davom etish`}>
              <Icon name="play" size={24} filled />
            </a>
          </div>
        </section>

        {ask && s.plan && (
          <a className="note" href={href({ name: 'amal' })}>
            <Icon name="bell" size={20} />
            <span><b>Kecha: {s.plan.text}.</b> Qila oldingizmi? Javob bering</span>
          </a>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <a className="tile" href={href({ name: 'takrorlash' })}>
            <span className="icon-dot"><Icon name="cards" size={22} strokeWidth={1.9} /></span>
            <span className="stack" style={{ gap: 0 }}><span className="small">Takrorlash</span><b>{due ? `${due} ta karta` : 'Bugun yo‘q'}</b></span>
          </a>
          <a className="tile" href={href({ name: 'amal' })}>
            <span className="icon-dot accent"><Icon name="sprout" size={22} strokeWidth={1.9} /></span>
            <span className="stack" style={{ gap: 0 }}><span className="small">Bugungi amal</span><b>{s.plan ? (ask ? 'tekshirish' : 'rejada') : 'tanlang'}</b></span>
          </a>
        </div>

        <div className="row between">
          <h2>Darslar yo‘li</h2>
          <span className="small" style={{ color: 'var(--teal-dark)' }}>Hammasi · {course.lessons.length}</span>
        </div>
        <ol className="path">
          {course.lessons.map((l, i) => {
            const done = lessonDone(l, s)
            const now = l.id === lesson.id && !done
            const label = l.title.split(': ')
            return (
              <li key={l.id} ref={now ? nowRef : undefined} style={{ paddingLeft: OFFSETS[i % OFFSETS.length] }}>
                <a href={href({ name: 'dars', lessonId: l.id })} aria-current={now ? 'step' : undefined}>
                  <span className={`node ${done ? 'done' : now ? 'now' : ''}`} aria-hidden="true">
                    {done ? <Icon name="check" size={22} strokeWidth={3} /> : now ? <Icon name="play" size={20} filled /> : nodeLabel(l.title)}
                  </span>
                  <span className="stack grow" style={{ gap: 0 }}>
                    <span className={`small ${now ? 'gold' : ''}`} style={done ? { color: 'var(--teal-dark)' } : undefined}>
                      {label.length > 1 ? label[0] : 'Dars'} · {done ? 'tugatildi' : now ? `hozir · ${stepIndex + 1} / ${l.steps.length} qadam` : l.soon ? 'tez orada' : mmss(l.duration)}
                    </span>
                    <span style={{ fontWeight: 800 }}>{label.length > 1 ? label.slice(1).join(': ') : l.title}</span>
                  </span>
                </a>
              </li>
            )
          })}
        </ol>
      </main>
      <TabBar active="kurs" />
    </div>
  )
}
