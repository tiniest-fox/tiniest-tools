import { isObject } from '@tiniestfox/kit/json'
import { EVENTS, type Model, type Saved, type Tree } from '../serve/wire.ts'

/*
 * The page's reads from the server `serve` runs. The guards check a body's shape at the door
 * rather than trusting a cast, so a stale bundle against a newer server fails here, by name.
 */

async function get(url: string): Promise<unknown> {
  const res = await fetch(url, { cache: 'no-store' })
  const body: unknown = await res.json()
  if (!res.ok)
    throw new Error(
      isObject(body) && typeof body['error'] === 'string' ? body['error'] : res.statusText,
    )
  return body
}

const isTree = (v: unknown): v is Tree =>
  isObject(v) &&
  typeof v['name'] === 'string' &&
  Array.isArray(v['files']) &&
  Array.isArray(v['changed'])

const isModel = (v: unknown): v is Model =>
  isObject(v) &&
  ((v['mode'] === 'working' && isObject(v['doc'])) ||
    (v['mode'] === 'diff' && isObject(v['diff']) && typeof v['against'] === 'string'))

const isSaved = (v: unknown): v is Saved =>
  isObject(v) && Array.isArray(v['paths']) && typeof v['at'] === 'number'

export async function getTree(): Promise<Tree> {
  const body = await get('/api/tree')
  if (!isTree(body)) throw new Error('the server sent something that is not a file list')
  return body
}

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
