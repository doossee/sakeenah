import { useLayoutEffect } from 'react'
import { useCourse } from './lib/content'
import { go, useRoute } from './lib/router'
import { useStore } from './lib/store'
import { setBack } from './lib/telegram'
import { Amal } from './screens/Amal'
import { Dars, Soon } from './screens/Dars'
import { Kurs } from './screens/Kurs'
import { Profil } from './screens/Profil'
import { Savol } from './screens/Savol'
import { Takrorlash } from './screens/Takrorlash'

export function App() {
  const route = useRoute()
  const s = useStore()
  const { course, waiting } = useCourse()
  const tab = ['kurs', 'takrorlash', 'amal', 'profil'].includes(route.name)
  useLayoutEffect(() => {
    setBack(tab ? undefined : () => go({ name: 'kurs' }))
    window.scrollTo(0, 0)
  }, [route.name, tab])

  // a moment's wait for the published content (lib/content.ts): an empty screen of the app's colour, not a flash
  if (waiting) return <div className="screen" aria-busy="true" />

  switch (route.name) {
    case 'dars': {
      const lesson = course.lessons.find((l) => l.id === route.lessonId)
      if (lesson?.soon) return <Soon lesson={lesson} />
      return lesson ? <Dars key={`${lesson.id}-${route.step}-${route.t}`} lesson={lesson} s={s} stepId={route.step} at={route.t} /> : <Kurs course={course} s={s} />
    }
    case 'savol': {
      const lesson = course.lessons.find((l) => l.id === route.lessonId)
      if (lesson?.soon) return <Soon lesson={lesson} />
      return lesson ? <Savol key={route.step} lesson={lesson} stepId={route.step} /> : <Kurs course={course} s={s} />
    }
    case 'amal':
      return <Amal course={course} s={s} lessonId={route.lessonId} />
    case 'takrorlash':
      return <Takrorlash course={course} s={s} />
    case 'profil':
      return <Profil course={course} s={s} />
    default:
      return <Kurs course={course} s={s} />
  }
}
