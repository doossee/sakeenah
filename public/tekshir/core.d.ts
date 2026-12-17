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
export function importDecision(existing: any, work: any, pack: { id: string; made: number }, lessonOfPack?: { verified: unknown; applied?: string[] } | null, workHash?: string | null): 'new' | 'same' | 'replace' | 'ask'
export function workHash(ver: unknown): Promise<string>
export function resultOf(course: string, items: { lesson: any; work: any; hash?: string }[], now?: Date, phone?: string | null): any
export function resultName(course: string, lessons: { n: number }[], now?: Date): string
export function verShape(ver: unknown, lesson: any): boolean
export function shim(open: string | null, prefs: Record<string, string>): void
export function buildSrcdoc(page: Record<string, string>, open: string | null, prefs: Record<string, string>, parser?: DOMParser): string
export const GH_API: string
export const GH_DEFAULT: { repo: string; branch: string }
export function apiBase(param: string | null | undefined): string
export function repoOk(r: unknown): boolean
export function branchOk(b: unknown): boolean
export function isPackPath(p: unknown): boolean
export function resultPath(lid: string, phone: string): string
export function tokenOf(typed: unknown): { token: string; problem?: undefined } | { problem: string; token?: undefined }
export function hhmm(t: number, now?: number): string
export function ghProblem(status: number, headers: any, message?: string, where?: string, ctx?: { repo?: string; branch?: string }, now?: number): { code: string; text: string; retryAt?: number }
export function sendLabel(w: any, g: { configured: boolean; online: boolean; error: { code: string; text: string } | null }, now?: number): { text: string; cls: string } | null
export function encodeBase64(bytes: Uint8Array): string
export function gitBlobSha(bytes: Uint8Array): Promise<string>
