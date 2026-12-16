import { useEffect, useMemo, useRef, useState } from 'react'
import type { Lesson } from '../content/types'
import { dayKey, finishStep, mmss, saveMoment, setPosition, type State } from '../lib/core'
import { download, isDownloaded, playable } from '../lib/offline'
import { go, href } from '../lib/router'
import { update } from '../lib/store'
import { haptic } from '../lib/telegram'
import { AyahCard } from '../components/AyahCard'
import { Icon } from '../components/Icon'

const SPEEDS = [1, 1.25, 1.5, 0.75]

export function Dars({ lesson, s, stepId, at }: { lesson: Lesson; s: State; stepId?: string; at?: number }) {
  const done = s.lessons[lesson.id]?.done ?? []
  const stepIndex = Math.max(0, stepId ? lesson.steps.findIndex((st) => st.id === stepId)
    : lesson.steps.findIndex((st) => !done.includes(st.id)))
  const step = lesson.steps[stepIndex] ?? lesson.steps[0]!
  const saved = s.lessons[lesson.id]?.pos
  const start = at ?? (saved !== undefined && saved >= step.start && saved < step.end ? saved : step.start)

  const audio = useRef<HTMLAudioElement>(null)
  const [t, setT] = useState(start)
  const [playing, setPlaying] = useState(false)
  const [src, setSrc] = useState<string>()
  const [offline, setOffline] = useState<'no' | 'yes' | number>('no')
  const [note, setNote] = useState('')

  useEffect(() => {
    setT(start)
  }, [lesson.id, step.id, start])
  useEffect(() => {
    if (!lesson.audio) return
    let url = ''
    playable(lesson.audio).then((u) => { url = u; setSrc(u) })
    isDownloaded(lesson.audio).then((d) => setOffline(d ? 'yes' : 'no'))
    return () => { if (url.startsWith('blob:')) URL.revokeObjectURL(url) }
  }, [lesson.audio])
  useEffect(() => {
    const a = audio.current
    if (a && src) { a.currentTime = start; a.playbackRate = s.speed }
  }, [src, start]) // eslint-disable-line react-hooks/exhaustive-deps

  // stop at the end of the step: the next one starts after the questions
  const onTime = () => {
    const a = audio.current
    if (!a) return
    setT(a.currentTime)
    if (a.currentTime >= step.end) { a.pause(); a.currentTime = step.end }
  }
  useEffect(() => () => {
    update((st) => setPosition(st, lesson.id, Math.round(audio.current?.currentTime ?? t)))
  }, [lesson.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const seek = (to: number) => {
    const v = Math.min(step.end, Math.max(step.start, to))
    setT(v)
    if (audio.current) audio.current.currentTime = v
  }
  const toggle = () => {
    const a = audio.current
    if (!a || !src) return
    haptic('tap')
    if (a.paused) { if (a.currentTime >= step.end) a.currentTime = step.start; void a.play() } else a.pause()
  }
  const cycleSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(s.speed) + 1) % SPEEDS.length]!
    update((st) => ({ ...st, speed: next, updated: Date.now() }))
    if (audio.current) audio.current.playbackRate = next
  }
  const save = () => {
    update((st) => saveMoment(st, lesson.id, t))
    haptic('good')
    setNote(`${mmss(t)} saqlandi`)
    setTimeout(() => setNote(''), 2000)
  }
  const getOffline = async () => {
    if (!lesson.audio) return
    try {
      setOffline(0)
      await download(lesson.audio, (p) => setOffline(p >= 1 ? 'yes' : p))
      setOffline('yes')
    } catch (e) {
      setOffline('no')
      setNote(e instanceof Error ? e.message : 'Yuklab bo‘lmadi')
    }
  }
  const finish = () => {
    audio.current?.pause()
    update((st) => setPosition(finishStep(st, lesson.id, step.id, dayKey()), lesson.id, step.end))
    haptic('good')
    if (step.questions.length) go({ name: 'savol', lessonId: lesson.id, step: step.id })
    else {
      const next = lesson.steps[stepIndex + 1]
      go(next ? { name: 'dars', lessonId: lesson.id, step: next.id } : { name: 'amal', lessonId: lesson.id })
    }
  }

  // transcript and quotes of this step, in time order; the current line is the last one already reached
  const items = useMemo(() => [
    ...lesson.transcript.filter((x) => x.t >= step.start && x.t < step.end).map((x) => ({ t: x.t, seg: x })),
    ...lesson.quotes.filter((q) => q.at >= step.start && q.at < step.end).map((q) => ({ t: q.at, quote: q })),
  ].sort((a, b) => a.t - b.t), [lesson, step])
  const nowIndex = items.reduce((k, x, i) => (x.t <= t ? i : k), -1)
  const nowRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    nowRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [nowIndex])

  const inStep = t - step.start
  const length = step.end - step.start

  return (
    <div className="screen">
      <main className="screen-body" style={{ paddingBottom: 8 }}>
        <div className="row between">
          <a className="icon-btn" href={href({ name: 'kurs' })} aria-label="Orqaga"><Icon name="back" /></a>
          <span className="meta grow">Saodatning sabablari</span>
          {lesson.audio && (offline === 'yes'
            ? <span className="pill teal"><Icon name="download" size={16} />Yuklab olingan</span>
            : <button type="button" className="pill teal" style={{ border: 0, minHeight: 44 }} onClick={getOffline} disabled={typeof offline === 'number'}>
                <Icon name="download" size={16} />{typeof offline === 'number' ? `${Math.round(offline * 100)}%` : 'Yuklab olish'}
              </button>)}
        </div>
        <h1 style={{ fontSize: 24 }}>{lesson.title}</h1>
        {lesson.draft && <span className="draft-badge">Namuna: dars matni hali tayyor emas</span>}

        <div className="row" role="tablist" aria-label="Qismlar">
          {lesson.steps.map((st, i) => (
            <a key={st.id} role="tab" aria-selected={st.id === step.id} className="chip grow" style={{ flexDirection: 'column', gap: 0, minHeight: 52, padding: '4px 6px' }}
               href={href({ name: 'dars', lessonId: lesson.id, step: st.id })} aria-pressed={st.id === step.id}>
              <span>{done.includes(st.id) ? '✓ ' : ''}{i + 1}-qism</span>
              <span style={{ fontSize: 12, fontWeight: 700 }}>{mmss(st.start)}–{mmss(st.end)}</span>
            </a>
          ))}
        </div>

        <section className="card transcript" aria-label="Dars matni" aria-live="off">
          <div className="row between"><span className="over" style={{ color: 'var(--ink-3)' }}>Dars matni</span><span className="small">{stepIndex + 1}-qism</span></div>
          {items.length === 0 && <p className="seg">Bu qism matni hali tayyorlanmoqda.</p>}
          {items.map((x, i) => (
            <div key={i} ref={i === nowIndex ? nowRef : undefined}>
              {'quote' in x && x.quote ? <AyahCard quote={x.quote} />
                : <p className={`seg ${i === nowIndex ? 'now' : i < nowIndex ? 'past' : ''}`}>
                    {i === nowIndex && <span className="small gold" style={{ display: 'block' }}>Hozir · {mmss(x.t)}</span>}
                    {'seg' in x ? x.seg.text : ''}
                  </p>}
            </div>
          ))}
        </section>

        <div className="stack" style={{ gap: 2 }}>
          <input className="range" type="range" min={0} max={length} step={1} value={Math.round(inStep)} aria-label="Qism ichida joy"
                 onChange={(e) => seek(step.start + Number(e.target.value))} disabled={!src} />
          <div className="row between small"><span style={{ color: 'var(--teal-dark)' }}>{mmss(inStep)}</span><span>Darsda {mmss(t)} / {mmss(lesson.duration)}</span><span>{mmss(length)}</span></div>
        </div>
        <div className="player">
          <button type="button" className="chip" onClick={cycleSpeed} aria-label={`Tezlik ${s.speed}x`}>{String(s.speed).replace('.', ',')}x</button>
          <button type="button" className="icon-btn skip" style={{ background: 'transparent' }} onClick={() => seek(t - 15)} aria-label="15 soniya orqaga" disabled={!src}><Icon name="rewind" size={32} /><b aria-hidden="true">15</b></button>
          <button type="button" className="round play big" onClick={toggle} aria-label={playing ? 'Pauza' : 'Tinglash'} disabled={!src}>
            <Icon name={playing ? 'pause' : 'play'} size={28} strokeWidth={3} filled={!playing} />
          </button>
          <button type="button" className="icon-btn skip" style={{ background: 'transparent' }} onClick={() => seek(t + 15)} aria-label="15 soniya oldinga" disabled={!src}><Icon name="forward" size={32} /><b aria-hidden="true">15</b></button>
          <button type="button" className="chip" onClick={save}><span className="gold"><Icon name="bookmark" size={18} /></span>Saqlash</button>
        </div>
        <p className="small" role="status" style={{ margin: 0, minHeight: 16, textAlign: 'center' }}>
          {note || (!lesson.audio ? 'Bu darsning ovozi hali qo‘shilmagan' : '')}
        </p>
        {src && <audio ref={audio} src={src} preload="metadata" onTimeUpdate={onTime} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />}
      </main>
      <div className="screen-foot">
        <button type="button" className="btn" onClick={finish}>Qadamni tugatish</button>
      </div>
    </div>
  )
}
