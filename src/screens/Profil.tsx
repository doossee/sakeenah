import type { Course } from '../content/types'
import { dayKey, isPaused, mmss, streak, togglePause, type State } from '../lib/core'
import { href } from '../lib/router'
import { resetAll, update } from '../lib/store'
import { Icon } from '../components/Icon'
import { TabBar } from '../components/TabBar'

export function Profil({ course, s }: { course: Course; s: State }) {
  const today = dayKey()
  const paused = isPaused(s, today)
  const title = (id: string) => course.lessons.find((l) => l.id === id)?.title ?? id
  return (
    <div className="screen">
      <main className="screen-body with-tabs">
        <span className="over">Profil</span>
        <section className="card stack" style={{ gap: 10 }}>
          <div className="row"><span className="pill accent"><Icon name="flame" size={18} />{streak(s, today)} kun ketma-ket</span></div>
          <p className="small" style={{ margin: 0 }}>Bir kunda bitta karta takrorlash ham yetarli. Kasallik, safar yoki boshqa sabab bilan pauza qilsangiz, ketma-ketlik buzilmaydi. Buni faqat siz ko‘rasiz.</p>
          <button type="button" className="btn light" onClick={() => update((st) => togglePause(st, today))}>{paused ? 'Pauzani tugatish' : 'Pauza qilish'}</button>
        </section>

        <section className="card stack" style={{ gap: 8 }}>
          <h2>Saqlangan joylar</h2>
          {s.saved.length === 0 && <p className="small" style={{ margin: 0 }}>Darsni tinglayotganda «Saqlash»ni bosing: o‘sha joy shu yerda turadi.</p>}
          {s.saved.slice().reverse().map((m) => (
            <a key={`${m.lessonId}-${m.t}`} className="row" style={{ minHeight: 44 }} href={href({ name: 'dars', lessonId: m.lessonId, t: m.t })}>
              <span className="icon-dot accent" style={{ width: 32, height: 32 }}><Icon name="bookmark" size={16} /></span>
              <span className="grow">{title(m.lessonId)}</span><b>{mmss(m.t)}</b>
            </a>
          ))}
        </section>

        <section className="card stack" style={{ gap: 6 }}>
          <h2>Ilova haqida</h2>
          <p className="small" style={{ margin: 0 }}>Darslar: {course.author}, {course.source}. Ma’ruzalar Ilmnuri ruxsati bilan olingan.</p>
          <p className="small" style={{ margin: 0 }}>Oyat ma’nolari: Muhammad Sodiq Muhammad Yusuf tarjimasi. Oyat va hadis matnlari tekshirilgan bazadan olinadi.</p>
        </section>
        <button type="button" className="link" style={{ color: 'var(--bad-dark)' }} onClick={() => { if (confirm('Barcha natijalar o‘chirilsinmi?')) resetAll() }}>Natijalarni o‘chirish</button>
      </main>
      <TabBar active="profil" />
    </div>
  )
}
