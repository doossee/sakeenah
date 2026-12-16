// Lesson audio for the metro: downloaded once into the Cache API, then played from there without a network.
const CACHE = 'sakeenah-audio-v1'

const supported = () => typeof caches !== 'undefined'

export async function isDownloaded(url: string): Promise<boolean> {
  if (!supported()) return false
  return !!(await (await caches.open(CACHE)).match(url))
}

export async function download(url: string, onProgress?: (share: number) => void): Promise<void> {
  if (!supported()) throw new Error('Bu qurilmada saqlab bo‘lmaydi')
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(`Yuklab bo‘lmadi (${res.status})`)
  const total = Number(res.headers.get('content-length')) || 0
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let got = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    got += value.length
    if (total) onProgress?.(got / total)
  }
  const blob = new Blob(chunks as BlobPart[], { type: res.headers.get('content-type') || 'audio/mpeg' })
  await (await caches.open(CACHE)).put(url, new Response(blob, { headers: { 'content-type': blob.type } }))
  onProgress?.(1)
}

export async function remove(url: string): Promise<void> {
  if (supported()) await (await caches.open(CACHE)).delete(url)
}

/** A URL the <audio> element can play: the downloaded copy if there is one, else the network address. */
export async function playable(url: string): Promise<string> {
  if (!supported()) return url
  const hit = await (await caches.open(CACHE)).match(url)
  return hit ? URL.createObjectURL(await hit.blob()) : url
}
