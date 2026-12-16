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

/** A lesson listed in the course but not prepared yet: a calm note instead of an empty player. */
export function Soon({ lesson }: { lesson: Lesson }) {
  return (
    <div className="screen">
      <main className="screen-body">
        <div className="row between">
          <a className="icon-btn" href={href({ name: 'kurs' })} aria-label="Orqaga"><Icon name="back" /></a>
          <span className="meta grow">Saodatning sabablari</span>
        </div>
        <h1 style={{ fontSize: 24 }}>{lesson.title}</h1>
        <section className="card stack" style={{ gap: 10 }} aria-label="Tez orada">
          <span className="icon-dot accent" aria-hidden="true"><Icon name="sprout" size={22} strokeWidth={1.9} /></span>
          <h2>Tez orada</h2>
          <p className="meta" style={{ margin: 0 }}>
            Bu dars hali tayyorlanmoqda: ovozi va matni tekshirilmoqda. Tayyor bo‘lgach, shu yerda ochiladi.
          </p>
          <span className="small">Dars · {mmss(lesson.duration)}</span>
        </section>
      </main>
      <div className="screen-foot">
        <a className="btn" href={href({ name: 'kurs' })}>Darslar yo‘liga qaytish</a>
      </div>
    </div>
  )
}

export function Dars({ lesson, s, stepId, at }: { lesson: Lesson; s: State; stepId?: string; at?: number }) {
  const done = s.lessons[lesson.id]?.done ?? []
  // which part: the one asked for; else the one holding the asked time (a saved moment); else the first unfinished
  const byId = stepId ? lesson.steps.findIndex((st) => st.id === stepId) : -1
  const byAt = at !== undefined ? lesson.steps.findIndex((st) => at >= st.start && at < st.end) : -1
  const stepIndex = Math.max(0, byId >= 0 ? byId : byAt >= 0 ? byAt : lesson.steps.findIndex((st) => !done.includes(st.id)))
  const step = lesson.steps[stepIndex] ?? lesson.steps[0]!
  const saved = s.lessons[lesson.id]?.pos
  const inside = (x: number | undefined) => x !== undefined && x >= step.start && x < step.end
  const start = inside(at) ? at! : inside(saved) ? saved! : step.start

  const audio = useRef<HTMLAudioElement>(null)
  const [t, setT] = useState(start)
  const [playing, setPlaying] = useState(false)
  const [src, setSrc] = useState<string>()
  const [offline, setOffline] = useState<'no' | 'yes' | number>('no')
  const [note, setNote] = useState('')
  // the listening position, kept outside React state so the save on leaving sees the real value
  const pos = useRef(start)
  const savePos = () => update((st) => setPosition(st, lesson.id, Math.round(pos.current)))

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

  // stay inside the step: stop at its end (the next one starts after the questions), never play before its start
  const onTime = () => {
    const a = audio.current
    if (!a) return
    if (a.currentTime < step.start - 1) a.currentTime = step.start
    if (a.currentTime >= step.end) { a.pause(); a.currentTime = step.end }
    pos.current = a.currentTime
    setT(a.currentTime)
  }
  // keep the place on leaving the lesson, and on closing the Mini App or the app (which never unmounts React)
  useEffect(() => {
    const away = () => { if (document.visibilityState === 'hidden') savePos() }
    document.addEventListener('visibilitychange', away)
    window.addEventListener('pagehide', savePos)
    return () => {
      document.removeEventListener('visibilitychange', away)
      window.removeEventListener('pagehide', savePos)
      savePos()
    }
  }, [lesson.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const seek = (to: number) => {
    const v = Math.min(step.end, Math.max(step.start, to))
    pos.current = v
    setT(v)
    if (audio.current) audio.current.currentTime = v
  }
  const toggle = () => {
    const a = audio.current
    if (!a || !src) return
    haptic('tap')
    if (!a.paused) return a.pause()
    const end = Math.min(step.end, a.duration || Infinity) - 0.25
    if (a.ended || a.currentTime >= end || a.currentTime < step.start) a.currentTime = step.start
    a.play().catch(() => setNote(navigator.onLine ? 'Ovozni ochib bo‘lmadi' : 'Internet yo‘q. Darsni oldindan yuklab oling.'))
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
      void navigator.storage?.persist?.() // ask the browser not to clear downloaded lessons
    } catch (e) {
      setOffline('no')
      setNote(!navigator.onLine || e instanceof TypeError ? 'Internet yo‘q'
        : e instanceof DOMException && e.name === 'QuotaExceededError' ? 'Telefonda joy yetmadi' : 'Yuklab bo‘lmadi')
    }
  }
  const finish = () => {
    audio.current?.pause()
    pos.current = step.end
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
    <div className="screen fit">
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
        {lesson.sample
          ? <span className="draft-badge">Namuna: dars matni hali tayyor emas</span>
          : lesson.draft && (lesson.practices.length > 0 || lesson.steps.some((st) => st.questions.length > 0))
            && <span className="draft-badge">Namuna: savollar va amallar hali tekshirilmagan</span>}

        <div className={`row parts${lesson.steps.length > 4 ? ' many' : ''}`} aria-label="Qismlar">
          {lesson.steps.map((st, i) => (
            <a key={st.id} className="chip" style={{ flexDirection: 'column', gap: 0, minHeight: 52, padding: '4px 6px' }}
               href={href({ name: 'dars', lessonId: lesson.id, step: st.id })} aria-pressed={st.id === step.id} aria-current={st.id === step.id ? 'step' : undefined}>
              <span className="row" style={{ gap: 4 }}>{done.includes(st.id) && <Icon name="check" size={14} strokeWidth={3} label="tugatilgan" />}{i + 1}-qism</span>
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
          <input className="range" type="range" aria-valuetext={`${mmss(inStep)} / ${mmss(length)}`} min={0} max={length} step={1} value={Math.round(inStep)} aria-label="Qism ichida joy"
                 onChange={(e) => seek(step.start + Number(e.target.value))} disabled={!src} />
          <div className="row between small"><span style={{ color: 'var(--teal-dark)' }}>{mmss(inStep)}</span><span>Darsda {mmss(t)} / {mmss(lesson.duration)}</span><span>{mmss(length)}</span></div>
        </div>
        <div className="player">
          <button type="button" className="chip speed" onClick={cycleSpeed} aria-label={`Tezlik ${s.speed}x`}>{String(s.speed).replace('.', ',')}x</button>
          <button type="button" className="icon-btn skip" style={{ background: 'transparent' }} onClick={() => seek(t - 15)} aria-label="15 soniya orqaga" disabled={!src}><Icon name="rewind" size={32} /><b aria-hidden="true">15</b></button>
          <button type="button" className="round play big" onClick={toggle} aria-label={playing ? 'Pauza' : 'Tinglash'} disabled={!src}>
            <Icon name={playing ? 'pause' : 'play'} size={28} strokeWidth={3} filled={!playing} />
          </button>
          <button type="button" className="icon-btn skip" style={{ background: 'transparent' }} onClick={() => seek(t + 15)} aria-label="15 soniya oldinga" disabled={!src}><Icon name="forward" size={32} /><b aria-hidden="true">15</b></button>
          <button type="button" className="chip save" onClick={save} aria-label="Shu joyni saqlash"><span className="gold"><Icon name="bookmark" size={18} /></span><span className="save-text">Saqlash</span></button>
        </div>
        <p className="small" role="status" style={{ margin: 0, minHeight: 16, textAlign: 'center' }}>
          {note || (!lesson.audio ? 'Bu darsning ovozi hali qo‘shilmagan' : '')}
        </p>
        {src && <audio ref={audio} src={src} preload="metadata" onTimeUpdate={onTime} onPlay={() => setPlaying(true)}
                       onPause={() => { setPlaying(false); savePos() }} onEnded={() => { setPlaying(false); setT(step.end) }}
                       onError={() => setNote(navigator.onLine ? 'Ovozni ochib bo‘lmadi' : 'Internet yo‘q. Darsni oldindan yuklab oling.')} />}
      </main>
      <div className="screen-foot">
        <button type="button" className="btn" onClick={finish}>Qadamni tugatish</button>
      </div>
    </div>
  )
}
