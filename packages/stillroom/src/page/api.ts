import { isObject } from '@tiniestfox/kit/json'
import type {
  ArchiveView,
  CardView,
  Changes,
  Counts,
  ExperimentPage,
  ExperimentView,
  FileDiff,
  GoldFilter,
  HighlightedFile,
  Profiles,
  Rows,
  RunLog,
  Snippet,
} from '../experiment/model.ts'

/*
 * The page's reads, from the server `open` runs. What arrives is the server's own
 * JSON, drawn from the types in `model.ts`; the guards check its shape at the door rather
 * than trusting a cast, so a stale bundle against a newer server fails here, by name.
 *
 * Every address is relative: the same page is served at `/` for one experiment and at
 * `/<name>/` under the index of all of them, and reads the routes beside wherever it is.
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

function isExperiment(v: unknown): v is ExperimentPage {
  return (
    isObject(v) &&
    typeof v['name'] === 'string' &&
    Array.isArray(v['stages']) &&
    Array.isArray(v['glossary']) &&
    isObject(v['fences'])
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

export async function getExperiment(): Promise<ExperimentPage> {
  const body = await get('api/experiment')
  if (!isExperiment(body)) throw new Error('the server sent something that is not an experiment')
  return body
}

/** Which table of a take: one of its exhibits, or one of its inputs. */
export type Source = { readonly exhibit: string } | { readonly input: string }

export async function getRows(
  take: string,
  source: Source,
  lens: string,
  offset: number,
  shown: {
    readonly gold?: GoldFilter | null
    /** A table card's columns, shown in place of the lens's. */
    readonly columns?: readonly string[] | null
  } = {},
): Promise<Rows> {
  const q = new URLSearchParams({ take, ...source, lens, offset: String(offset) })
  const gold = shown.gold ?? null
  if (gold !== null) q.set('gold', gold)
  for (const c of shown.columns ?? []) q.append('column', c)
  const body = await get(`api/rows?${q.toString()}`)
  if (!isRows(body)) throw new Error('the server sent something that is not rows')
  return body
}

const query = (params: Record<string, string>): string => new URLSearchParams(params).toString()

/** Fetches a route's JSON and checks, by the fields that name its type, that it is one. */
async function getShaped<T>(url: string, what: string, is: (v: unknown) => v is T): Promise<T> {
  const body = await get(url)
  if (!is(body)) throw new Error(`the server sent something that is not ${what}`)
  return body
}

const isProfiles = (v: unknown): v is Profiles =>
  isObject(v) && typeof v['total'] === 'number' && Array.isArray(v['columns'])
const isCounts = (v: unknown): v is Counts =>
  isObject(v) && Object.values(v).every((c) => isObject(c) && typeof c['rows'] === 'number')
const isFile = (v: unknown): v is HighlightedFile =>
  isObject(v) && typeof v['path'] === 'string' && Array.isArray(v['lines']) && isObject(v['fences'])
const isSnippet = (v: unknown): v is Snippet => isObject(v) && Array.isArray(v['lines'])
const isChanges = (v: unknown): v is Changes => isObject(v) && Array.isArray(v['since'])
const isDiff = (v: unknown): v is FileDiff =>
  isObject(v) && typeof v['status'] === 'string' && Array.isArray(v['hunks'])
const isCards = (v: unknown): v is CardView[] =>
  Array.isArray(v) && v.every((c) => isObject(c) && typeof c['kind'] === 'string')
const isLog = (v: unknown): v is RunLog =>
  isObject(v) && typeof v['run'] === 'number' && Array.isArray(v['segments'])

const isExperiments = (v: unknown): v is ExperimentView[] =>
  Array.isArray(v) &&
  v.every((x) => isObject(x) && typeof x['name'] === 'string' && Array.isArray(x['stages']))

/** Every experiment, for the index; served only when `open` was given no name. */
export const getExperiments = (): Promise<ExperimentView[]> =>
  getShaped('api/experiments', 'a list of experiments', isExperiments)

const isArchive = (v: unknown): v is ArchiveView =>
  isObject(v) &&
  typeof v['state'] === 'string' &&
  Array.isArray(v['records']) &&
  isObject(v['kept'])

/** What the archive holds, asked apart from the experiments here, which never wait on it. */
export const getArchive = (): Promise<ArchiveView> =>
  getShaped('api/archive', 'an archive', isArchive)

export const getProfiles = (take: string, source: Source): Promise<Profiles> =>
  getShaped(`api/profile?${query({ take, ...source })}`, 'profiles', isProfiles)

export const getCounts = (take: string): Promise<Counts> =>
  getShaped(`api/counts?${query({ take })}`, 'counts', isCounts)

export const getFile = (take: string, file: string): Promise<HighlightedFile> =>
  getShaped(`api/file?${query({ take, file })}`, 'a file', isFile)

export const getSnippet = (text: string): Promise<Snippet> =>
  getShaped(`api/snippet?${query({ text })}`, 'a snippet', isSnippet)

export const getChanges = (take: string): Promise<Changes> =>
  getShaped(`api/changes?${query({ take })}`, 'changes', isChanges)

export const getDiff = (take: string, since: string, file: string): Promise<FileDiff> =>
  getShaped(`api/diff?${query({ take, since, file })}`, 'a diff', isDiff)

export const getLog = (take: string, run: number): Promise<RunLog> =>
  getShaped(`api/log?${query({ take, run: String(run) })}`, 'a run log', isLog)

/** A take's Overview, every number on its cards worked out on the server. */
export const getOverview = (take: string): Promise<CardView[]> =>
  getShaped(`api/overview?${query({ take })}`, 'an overview', isCards)

/** The experiment's Results cards; each stage's findings are the experiment's own. */
export const getResults = (): Promise<CardView[]> => getShaped('api/results', 'results', isCards)
