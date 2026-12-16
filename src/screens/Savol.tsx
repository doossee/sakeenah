import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChoiceQuestion, Lesson, OrderQuestion, Question } from '../content/types'
import { answer, dayKey } from '../lib/core'
import { go, href } from '../lib/router'
import { update } from '../lib/store'
import { haptic } from '../lib/telegram'
import { Icon } from '../components/Icon'

/** A stable shuffle (by question id) so the order does not jump on re-render. */
export function shuffled<T>(items: T[], seed: string): T[] {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    const j = Math.abs(h) % (i + 1)
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

function Choice({ q, onDone }: { q: ChoiceQuestion; onDone: (good: boolean) => void }) {
  const [picked, setPicked] = useState<number>()
  const answered = picked !== undefined
  return (
    <div className="stack" style={{ gap: 10 }}>
      {q.options.map((o, i) => {
        const cls = answered ? (i === q.answer ? 'right' : i === picked ? 'wrong' : '') : ''
        return (
          <button key={i} type="button" className={`option ${cls}`} disabled={answered}
                  onClick={() => { setPicked(i); haptic(i === q.answer ? 'good' : 'bad'); onDone(i === q.answer) }}>
            <span className="mark" aria-hidden="true">
              {cls === 'right' ? <Icon name="check" size={18} strokeWidth={3} /> : cls === 'wrong' ? <Icon name="x" size={16} strokeWidth={3} /> : String.fromCharCode(65 + i)}
            </span>
            <span className="stack" style={{ gap: 0 }}>
              {o}
              {cls === 'right' && <span className="small" style={{ color: 'var(--teal-dark)' }}>To‘g‘ri javob</span>}
              {cls === 'wrong' && <span className="small" style={{ color: 'var(--bad-dark)' }}>Siz tanladingiz · noto‘g‘ri</span>}
            </span>
          </button>
        )
      })}
    </div>
  )
}

function Order({ q, onDone }: { q: OrderQuestion; onDone: (good: boolean) => void }) {
  const pool = useMemo(() => shuffled(q.items, q.id), [q])
  const [chosen, setChosen] = useState<string[]>([])
  const full = chosen.length === q.items.length
  const good = full && chosen.every((x, i) => x === q.items[i])
  return (
    <div className="stack" style={{ gap: 10 }}>
      <ol className="stack" style={{ margin: 0, paddingLeft: 22, minHeight: 40 }}>
        {chosen.map((x) => <li key={x} style={{ fontWeight: 700 }}>{x}</li>)}
      </ol>
      <div className="chips">
        {pool.filter((x) => !chosen.includes(x)).map((x) => (
          <button key={x} type="button" className="chip" onClick={() => {
            const next = [...chosen, x]
            setChosen(next)
            if (next.length === q.items.length) {
              const ok = next.every((y, i) => y === q.items[i])
              haptic(ok ? 'good' : 'bad')
              onDone(ok)
            }
          }}>{x}</button>
        ))}
      </div>
      {full && <p className="small" style={{ color: good ? 'var(--teal-dark)' : 'var(--bad-dark)' }}>{good ? 'To‘g‘ri tartib' : `To‘g‘ri tartib: ${q.items.join(' → ')}`}</p>}
    </div>
  )
}

export function Savol({ lesson, stepId }: { lesson: Lesson; stepId: string }) {
  const stepIndex = lesson.steps.findIndex((s) => s.id === stepId)
  const step = lesson.steps[stepIndex]
  const qs: Question[] = step?.questions ?? []
  const [i, setI] = useState(0)
  const [answered, setAnswered] = useState(false)
  const [result, setResult] = useState('')
  const izoh = useRef<HTMLElement>(null)
  const nextBtn = useRef<HTMLButtonElement>(null)
  const q = qs[i]
  // after answering, take keyboard and screen-reader focus to the explanation (the options are disabled then)
  useEffect(() => {
    if (answered) (izoh.current ?? nextBtn.current)?.focus()
  }, [answered, i])
  const onDone = (good: boolean) => {
    if (!q) return
    setAnswered(true)
    setResult(good ? 'To‘g‘ri' : q.kind === 'choice' ? `Noto‘g‘ri. To‘g‘ri javob: ${q.options[q.answer]}` : 'Noto‘g‘ri tartib')
    update((s) => answer(s, q.id, good, dayKey()))
  }
  const total = qs.length
  const next = () => {
    if (i + 1 < total) { setI(i + 1); setAnswered(false); setResult(''); return }
    const nextStep = lesson.steps[stepIndex + 1]
    go(nextStep ? { name: 'dars', lessonId: lesson.id, step: nextStep.id } : { name: 'amal', lessonId: lesson.id })
  }
  if (!step || !q) {
    return <div className="screen"><main className="screen-body"><p>Bu qismda savol yo‘q.</p><a className="btn" href={href({ name: 'kurs' })}>Kursga qaytish</a></main></div>
  }
  return (
    <div className="screen">
      <main className="screen-body">
        <div className="row">
          <a className="icon-btn" href={href({ name: 'dars', lessonId: lesson.id, step: step.id })} aria-label="Yopish"><Icon name="close" /></a>
          <div className="segs grow" aria-hidden="true">{qs.map((x, k) => <span key={x.id} className={k < i || (k === i && answered) ? 'done' : ''} />)}</div>
          <span className="small" style={{ color: 'var(--teal-dark)' }}>{i + 1} / {total}</span>
        </div>
        <span className="small" style={{ color: 'var(--teal-dark)' }}>O‘zingizni tekshiring · {lesson.title.split(':')[0]}, {stepIndex + 1}-qism</span>
        {lesson.draft && <span className="draft-badge">Namuna: hali tekshirilmagan</span>}
        <h1 style={{ fontSize: 22 }}>{q.prompt}</h1>
        {q.kind === 'choice' ? <Choice key={q.id} q={q} onDone={onDone} /> : <Order key={q.id} q={q} onDone={onDone} />}
        <p className="sr-only" role="status">{result}</p>
        {answered && (q.explain || q.at !== undefined) && (
          <section className="card stack" style={{ gap: 10 }} ref={izoh} tabIndex={-1} aria-label="Izoh">
            <span className="row small" style={{ color: 'var(--teal-dark)' }}><Icon name="book" size={18} />Izoh</span>
            {q.explain && <p style={{ margin: 0, fontWeight: 600, lineHeight: '22px' }}>{q.explain}</p>}
            {q.explainSource && <p className="small" style={{ margin: 0 }}>{q.explainSource}</p>}
            {q.at !== undefined && (
              <a className="btn light" href={href({ name: 'dars', lessonId: lesson.id, step: step.id, t: q.at })}>
                <Icon name="play" size={18} filled />Darsdagi joyni tinglash
              </a>
            )}
          </section>
        )}
      </main>
      <div className="screen-foot">
        <button type="button" className="btn" ref={nextBtn} onClick={next} disabled={!answered}>Davom etish</button>
      </div>
    </div>
  )
}
