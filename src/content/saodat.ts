import type { Course, Lesson, Step } from './types'

// "Saodatning sabablari" (Ilmnuri, 2022): titles and lengths of the YouTube playlist
// PLbZ1YvWCIiUQX5OhOCs7AZxfl1P3I0YF0, in its order. Lesson content (transcripts, questions, practices) comes later
// from the pipeline; until then only lesson 2 carries sample content, marked draft.
const PLAYLIST: [string, number][] = [
  ['Muqaddima: Saodatning sabablari', 637],
  ['1-sabab: Fikr qil, shukr qil', 948],
  ["2-sabab: O'tkan kun o'tdi ketdi", 662],
  ['3-sabab: Sening kuning bugundir', 719],
  ["4-sabab: Kelajakni qo'yib tur", 1107],
  ['5-sabab: Noxaq tanqidga munosabat', 1278],
  ['6-sabab: Birovdan shukrni kutma', 983],
  ['7-sabab: Boshqalarga yaxshilik qilish', 1372],
  ['8-sabab: Bekorchilikdan qutulgin', 1215],
  ["9-sabab: Immo' taqlidchi bo'lma", 1306],
  ['10-sabab: Qazoi qadarga iymon', 1688],
  ['11-sabab: Albatta har bir mashaqqatdan keyin yengillik ham bor', 1054],
  ['12-sabab: Taxir limondan shirin ichimlik tayyorlab ol', 884],
  ['13-sabab: Muztorning duosini kim qabul qiladi?', 1074],
  ["14-sabab: Seni uying sig'dirsin!", 995],
  ['15-sabab: Evaz Allohdan', 833],
  ['16-sabab: Iymon hayot demakdir', 1355],
  ['17-sabab: Asalni ol, idishini sindirma', 1073],
  ["18-sabab: Ogoh bo'ling, qalblar Allohning zikri bilan orom olur", 1796],
  ['19-sabab: Hasad qilma', 1141],
  ['20-sabab: Hayotni boricha qabul qil', 1274],
  ['21-sabab: Namozga shoshil', 1042],
  ['22-sabab: Balolangan kishilar xolidan xabar ol', 990],
  ['23-sabab: Yerda sayru sayohat qiling', 987],
  ['24-sabab: Chiroyli sabr', 1059],
  ["25-sabab: Yer kurrasini ko'tarib olma", 1182],
  ['26-sabab: Arzimagan narsalar sizni sindirmasin', 1535],
  ["27-sabab: O'zingga jannatni eslat", 1218],
  ["28-sabab: Hasbunallohu va ne'mal vakil", 1908],
  ['29-sabab: Sizlarni vasatiy millat qildik', 1069],
  ["30-sabab: Uni o'zi o'ylamagan joydan rizqlantirur", 2002],
  ['Xulosa: Rozilik saodatdir', 2297],
]

/** Equal parts of about 5 minutes, at least 2, until the author sets real ones. */
export function splitSteps(id: string, duration: number): Step[] {
  const parts = Math.max(2, Math.round(duration / 320))
  return Array.from({ length: parts }, (_, i) => ({
    id: `${id}-q${i + 1}`,
    start: Math.round((duration * i) / parts),
    end: Math.round((duration * (i + 1)) / parts),
    questions: [],
  }))
}

// Ibrohim 14:7, Arabic from the verified corpus (fawazahmed0/quran-api, ara-quransimple), meaning by
// Muhammad Sodiq Muhammad Yusuf (uzb-muhammadsodikmu), transliterated to Latin script.
const IBROHIM_7 = {
  arabic: 'لَئِنْ شَكَرْتُمْ لَأَزِيدَنَّكُمْ',
  meaningShort: '«Qasamki, agar shukr qilsangiz, albatta, sizga ziyoda qilurman…»',
  meaning:
    '«Qasamki, agar shukr qilsangiz, albatta, sizga ziyoda qilurman. Agar kufr keltirsangiz, albatta, azobim shiddatlidir»',
  source: 'Ibrohim surasi, 7-oyat',
  translator: 'Muhammad Sodiq Muhammad Yusuf tarjimasi',
}

function lesson(n: number, title: string, duration: number): Lesson {
  const id = `saodat-${String(n).padStart(2, '0')}`
  return { id, n, title, duration, steps: splitSteps(id, duration), transcript: [], quotes: [], practices: [] }
}

const lessons = PLAYLIST.map(([title, duration], i) => lesson(i + 1, title, duration))

// Sample content for lesson 2 so every screen can be seen and tested. Times and the transcript are placeholders.
const sample = lessons[1]!
sample.draft = true
sample.sample = true
sample.steps = [
  { id: 'saodat-02-q1', start: 0, end: 316, questions: [] },
  {
    id: 'saodat-02-q2',
    start: 316,
    end: 632,
    questions: [
      {
        kind: 'choice',
        id: 'saodat-02-q2-1',
        prompt: "Ibrohim surasining 7-oyatida shukr qilganlarga nima va'da qilingan?",
        options: ["Ne'mat ziyoda qilinadi", 'Gunohlari kechiriladi', "Jannat va'da qilinadi"],
        answer: 0,
        explain: IBROHIM_7.meaning,
        explainSource: `${IBROHIM_7.source} · ${IBROHIM_7.translator}`,
        at: 460,
      },
    ],
  },
  { id: 'saodat-02-q3', start: 632, end: 948, questions: [] },
]
sample.transcript = [316, 352, 398, 430, 460, 505, 548, 590].map((t) => ({
  t,
  text: "[Dars matni — domlaning so'zlari shu yerda, hozirgi ibora ajratib ko'rsatiladi]",
}))
sample.quotes = [{ kind: 'ayah', at: 460, ...IBROHIM_7, meaning: IBROHIM_7.meaningShort }]
sample.practices = [
  { id: 'saodat-02-a1', text: "Har kuni 3 ta ne'mat uchun shukr qilaman" },
  { id: 'saodat-02-a2', text: 'Ovqatdan keyin «Alhamdulillah» deyman' },
  { id: 'saodat-02-a3', text: 'Bir kishiga yaxshiligi uchun rahmat aytaman' },
]

export const SAODAT: Course = {
  id: 'saodat',
  title: 'Saodatning sabablari',
  author: 'Abdulloh domla',
  source: 'Ilmnuri',
  lessons,
}
