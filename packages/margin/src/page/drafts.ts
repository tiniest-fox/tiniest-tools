import { isObject } from '@tiniestfox/kit/json'
import type { Draft, Review, Verdict } from '../record/model.ts'

/*
 * The reviewer's drafts, kept in the browser until a review posts. They are keyed by the
 * repository, the pull request and the head the record was written at: a draft's line
 * belongs to one head, so a regenerated record must not pick up drafts whose lines may have
 * moved. The summary and the verdict are kept beside them, so a reload or a refused submit
 * loses nothing.
 */

/** A draft as the page holds it: whether its line is outside the diff, so the tally can say. */
export interface PageDraft extends Draft {
  readonly outside: boolean
}

export interface Kept {
  readonly drafts: readonly PageDraft[]
  readonly summary: string
  readonly verdict: Verdict
}

export const EMPTY: Kept = { drafts: [], summary: '', verdict: 'comment' }

/** One line's draft, `RIGHT:path:12`; a line holds at most one. */
export const draftKey = (d: Pick<Draft, 'side' | 'path' | 'line'>): string =>
  `${d.side}:${d.path}:${d.line}`

/** `owner/repo`, from the pull request's address. */
export const repoOf = (review: Review): string =>
  review.pr.url.replace(/^https?:\/\/[^/]+\//, '').replace(/\/pull\/\d+\/?$/, '')

export const storeKey = (review: Review): string =>
  `margin:${repoOf(review)}#${review.pr.number}@${review.record.head}`

const VERDICTS: ReadonlySet<string> = new Set(['comment', 'approve', 'request_changes'])

function isDraft(v: unknown): v is PageDraft {
  return (
    isObject(v) &&
    typeof v['path'] === 'string' &&
    typeof v['line'] === 'number' &&
    (v['side'] === 'RIGHT' || v['side'] === 'LEFT') &&
    typeof v['body'] === 'string' &&
    typeof v['outside'] === 'boolean'
  )
}

const isVerdict = (v: unknown): v is Verdict => typeof v === 'string' && VERDICTS.has(v)

/**
 * What storage held, read back. Storage is the person's and may hold anything, so every
 * field is checked and anything unreadable is taken as nothing kept.
 */
export function parseKept(stored: string | null): Kept {
  let raw: unknown
  try {
    raw = JSON.parse(stored ?? 'null')
  } catch {
    return EMPTY
  }
  if (!isObject(raw)) return EMPTY
  const drafts = Array.isArray(raw['drafts']) ? raw['drafts'].filter(isDraft) : []
  return {
    drafts,
    summary: typeof raw['summary'] === 'string' ? raw['summary'] : '',
    verdict: isVerdict(raw['verdict']) ? raw['verdict'] : 'comment',
  }
}

/** What storage keeps for `kept`; null when there is nothing worth keeping. */
export const keptJson = (kept: Kept): string | null =>
  kept.drafts.length === 0 && kept.summary === '' && kept.verdict === 'comment'
    ? null
    : JSON.stringify(kept)

/** Drafts as markdown, each under its file and line, for a reviewer to carry elsewhere. */
export function asMarkdown(drafts: readonly PageDraft[]): string {
  return drafts
    .map((d) => {
      const where = `${d.path}:${d.line}${d.side === 'LEFT' ? ' (removed)' : ''}`
      return `**\`${where}\`**\n\n${d.body.trim()}`
    })
    .join('\n\n')
}
