// The shape of a course. Course files are produced by the lecture pipeline (transcript → checked text → lessons)
// and reviewed by the author before release: the app only displays them.

/** One line of the lesson's transcript, `t` seconds from the start of the lecture. */
export interface Segment {
  t: number
  text: string
}

/** A Quran or hadith quotation as the lecturer cites it. The text comes from the verified corpus, never from AI. */
export interface Quote {
  kind: 'ayah' | 'hadith'
  /** where in the lecture it is quoted, seconds */
  at: number
  arabic: string
  meaning: string
  /** e.g. "Ibrohim surasi, 7-oyat" */
  source: string
  translator?: string
}

export interface ChoiceQuestion {
  kind: 'choice'
  id: string
  prompt: string
  options: string[]
  /** index into options */
  answer: number
  /** shown after answering; for a quote, its verified meaning */
  explain: string
  /** where the explanation is quoted from, with the translator: shown under it */
  explainSource?: string
  /** the moment in the lecture that answers it, seconds */
  at?: number
}

export interface OrderQuestion {
  kind: 'order'
  id: string
  prompt: string
  /** in the correct order; the app shuffles them */
  items: string[]
  explain?: string
  explainSource?: string
  at?: number
}

export type Question = ChoiceQuestion | OrderQuestion

/** A part of a lesson short enough for one metro ride (about 5-10 minutes). */
export interface Step {
  id: string
  start: number
  end: number
  title?: string
  questions: Question[]
}

/** A practice the lesson suggests, phrased as what the user will do ("Men: …"). */
export interface Practice {
  id: string
  text: string
}

export interface Lesson {
  id: string
  /** position in the playlist, from 1 */
  n: number
  title: string
  /** seconds */
  duration: number
  /** URL of the cleaned audio; absent until the lesson is processed */
  audio?: string
  youtube?: string
  steps: Step[]
  transcript: Segment[]
  quotes: Quote[]
  practices: Practice[]
  /** sample content for design and testing, not yet reviewed: the app marks it */
  draft?: boolean
  /** the bundled sample (saodat.ts): placeholder text and times for design and testing; the pipeline never writes it.
   *  A published lesson's text is always the author's reviewed transcript; its `draft` is about questions and practices */
  sample?: boolean
  /** set by the app (content/load.ts), never in a content file: listed in the course but not ready yet ("Tez orada") */
  soon?: boolean
}

export interface Course {
  id: string
  title: string
  author: string
  source: string
  lessons: Lesson[]
}

export type Prayer = 'bomdod' | 'peshin' | 'asr' | 'shom' | 'xufton'

export const PRAYERS: { id: Prayer; name: string }[] = [
  { id: 'bomdod', name: 'Bomdod' },
  { id: 'peshin', name: 'Peshin' },
  { id: 'asr', name: 'Asr' },
  { id: 'shom', name: 'Shom' },
  { id: 'xufton', name: 'Xufton' },
]
