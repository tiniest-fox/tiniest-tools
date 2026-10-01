import { isObject } from '@tiniestfox/kit/json'
import type { ExperimentView, Rows } from '../experiment/model.ts'

/*
 * The page's three reads, from the server `open` runs. What arrives is the server's own
 * JSON, drawn from the types in `model.ts`; the guards check its shape at the door rather
 * than trusting a cast, so a stale bundle against a newer server fails here, by name.
 */

async function get(url: string): Promise<unknown> {
  const res = await fetch(url, { cache: 'no-store' })
  const body: unknown = await res.json()
  if (!res.ok) {
    const error =
      isObject(body) && typeof body['error'] === 'string' ? body['error'] : res.statusText
    throw new Error(error)
  }
  return body
}

function isExperiment(v: unknown): v is ExperimentView {
  return (
    isObject(v) &&
    typeof v['name'] === 'string' &&
    Array.isArray(v['phases']) &&
    Array.isArray(v['glossary'])
  )
}

function isRows(v: unknown): v is Rows {
  return (
    isObject(v) &&
    Array.isArray(v['columns']) &&
    Array.isArray(v['rows']) &&
    typeof v['matched'] === 'number'
  )
}

export async function getExperiment(): Promise<ExperimentView> {
  const body = await get('/api/experiment')
  if (!isExperiment(body)) throw new Error('the server sent something that is not an experiment')
  return body
}

export async function getRows(
  take: string,
  exhibit: string,
  lens: string,
  offset: number,
): Promise<Rows> {
  const q = new URLSearchParams({ take, exhibit, lens, offset: String(offset) })
  const body = await get(`/api/rows?${q.toString()}`)
  if (!isRows(body)) throw new Error('the server sent something that is not rows')
  return body
}

export async function getOutput(take: string, run: number): Promise<string> {
  const q = new URLSearchParams({ take, run: String(run), stream: 'stdout' })
  const res = await fetch(`/api/output?${q.toString()}`, { cache: 'no-store' })
  if (!res.ok) throw new Error(res.statusText)
  return res.text()
}
