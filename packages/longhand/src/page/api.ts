// # The page's reads from the server
//
// What the page asks of the server `serve` runs. The guards check a body's shape at the door
// rather than trusting a cast, so a stale bundle against a newer server fails here, by name.

import { isObject } from '@tiniestfox/kit/json'
import { EVENTS, type Model, type Saved, type Tree } from '../serve/wire.ts'

/** Fetches a URL's JSON, never from the cache. A failed request throws the server's own error. */
async function get(url: string): Promise<unknown> {
  const res = await fetch(url, { cache: 'no-store' })
  const body: unknown = await res.json()
  if (!res.ok)
    throw new Error(
      isObject(body) && typeof body['error'] === 'string' ? body['error'] : res.statusText,
    )
  return body
}

/** Whether a body is the checkout's file list. */
const isTree = (v: unknown): v is Tree =>
  isObject(v) &&
  typeof v['name'] === 'string' &&
  Array.isArray(v['files']) &&
  Array.isArray(v['changed'])

/** Whether a body is one file, read in either mode. */
const isModel = (v: unknown): v is Model =>
  isObject(v) &&
  ((v['mode'] === 'working' && isObject(v['doc'])) ||
    (v['mode'] === 'diff' && isObject(v['diff']) && typeof v['against'] === 'string'))

/** Whether an event is a burst of saves. */
const isSaved = (v: unknown): v is Saved =>
  isObject(v) && Array.isArray(v['paths']) && typeof v['at'] === 'number'

/** The checkout's files and what changed in them. */
export async function getTree(): Promise<Tree> {
  const body = await get('/api/tree')
  if (!isTree(body)) throw new Error('the server sent something that is not a file list')
  return body
}

/** One file, read in the working tree or as its change against the base. */
export async function getModel(path: string, mode: Model['mode']): Promise<Model> {
  const q = new URLSearchParams({ path, mode })
  const body = await get(`/api/file?${q.toString()}`)
  if (!isModel(body)) throw new Error('the server sent something that is not a file')
  return body
}

/** Calls `on` for each burst of saves; the returned function stops listening. */
export function onSaved(on: (saved: Saved) => void): () => void {
  const source = new EventSource(EVENTS)
  source.addEventListener('message', (e) => {
    const value: unknown = JSON.parse(String(e.data))
    if (isSaved(value)) on(value)
  })
  return () => source.close()
}
