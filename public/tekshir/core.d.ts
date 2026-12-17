// Types of core.js for the tests (tests/tekshir.test.ts); the page itself is plain JS.
export const PACK: string
export const RESULT: string
export const VERSION: number
export const PAGE_FILES: string[]
export const FRAME_CSP: string
export function packProblem(p: unknown): string | null
export function decodeBase64(text: string): Uint8Array
export function progress(raw: any, suggest: any, verified: any): {
  segments: number; done: number; suggest: boolean; check_left: number; quotes: number
  approved: { text: boolean; content: boolean }
}
export function sameWork(a: unknown, b: unknown): boolean
export function importDecision(existing: any, work: any, pack: { id: string; made: number }, lessonOfPack?: { verified: unknown } | null): 'new' | 'same' | 'replace' | 'ask'
export function resultOf(course: string, items: { lesson: any; work: any }[], now?: Date): any
export function resultName(course: string, lessons: { n: number }[], now?: Date): string
export function verShape(ver: unknown, lesson: any): boolean
export function shim(open: string | null, prefs: Record<string, string>): void
export function buildSrcdoc(page: Record<string, string>, open: string | null, prefs: Record<string, string>, parser?: DOMParser): string
