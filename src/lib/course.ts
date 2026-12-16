// Questions of a course, looked up by id: review cards point at them.
import type { Course, Lesson, Question } from '../content/types'
import { dueCards, type State } from './core'

export interface Found { q: Question; lesson: Lesson; stepId: string }

export function findQuestion(course: Course, id: string): Found | undefined {
  for (const lesson of course.lessons)
    for (const st of lesson.steps)
      for (const q of st.questions) if (q.id === id) return { q, lesson, stepId: st.id }
  return undefined
}

/** Due review cards whose question still exists in the course (a removed question is skipped, not counted). */
export function dueQuestions(course: Course, s: State, today: string): Found[] {
  return dueCards(s, today).map((id) => findQuestion(course, id)).filter((x): x is Found => !!x)
}
