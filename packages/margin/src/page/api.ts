import { isObject } from '@tiniestfox/kit/json'
import type { Progress, Published, Review, Submission } from '../record/model.ts'

/*
 * The page's reads and its one write, to the server `review` runs. What arrives is the
 * server's own JSON, drawn from the types in `model.ts`; the guards check its shape at the
 * door rather than trusting a cast, so a stale bundle against a newer server fails here, by
 * name. A submit carries the token the server embedded in the page, which no other page can
 * read (`serve/server.ts`).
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

function isProgress(v: unknown): v is Progress {
  return isObject(v) && typeof v['pr'] === 'number' && Array.isArray(v['steps'])
}

export function isReview(v: unknown): v is Review {
  return (
    isObject(v) &&
    isObject(v['pr']) &&
    isObject(v['record']) &&
    isObject(v['freshness']) &&
    Array.isArray(v['groups'])
  )
}

/** Whether `v` is what `publish` embeds, checked as a review from the server is. */
export function isPublished(v: unknown): v is Published {
  return isObject(v) && typeof v['at'] === 'string' && isReview(v['review'])
}

export async function getProgress(): Promise<Progress> {
  const body = await get('/progress.json')
  if (!isProgress(body)) throw new Error('the server sent something that is not progress')
  return body
}

export async function getReview(): Promise<Review> {
  const body = await get('/review.json')
  if (!isReview(body)) throw new Error('the server sent something that is not a review')
  return body
}

/** What a submit came to: the review's address on GitHub, or why it was refused. */
export type Posted =
  | { readonly ok: true; readonly url: string }
  /** `status` 0 when the server could not be reached at all. */
  | { readonly ok: false; readonly status: number; readonly error: string }

/** Posts `s` with `token`, the one the server embedded in the page. */
export async function postSubmit(s: Submission, token: string): Promise<Posted> {
  let res: Response
  try {
    res = await fetch('/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-margin-token': token },
      body: JSON.stringify(s),
    })
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err) }
  }
  const body: unknown = await res.json().catch(() => null)
  if (res.ok && isObject(body) && typeof body['url'] === 'string')
    return { ok: true, url: body['url'] }
  const error = isObject(body) && typeof body['error'] === 'string' ? body['error'] : res.statusText
  return { ok: false, status: res.status, error }
}
