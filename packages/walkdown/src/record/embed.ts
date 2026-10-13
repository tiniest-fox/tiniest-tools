import type { FileFacts, Hunk } from '../git/resolve.ts'
import type { DataTable } from './csv.ts'
import type { Payload, Walkdown, WalkTable } from './schema.ts'
import { FORMAT_VERSION } from './vocabulary.ts'
import { isObject } from '@tiniestfox/kit/json'
import type { FenceRuns } from '@tiniestfox/kit/ui/syntax'

/*
 * What a built page embeds: the checked record, the hunks it names, the payload files its
 * flows name and the table files its walkthroughs name, in one JSON element. `build` writes it and the page reads it back, so
 * both take its shape from here. It is one element on purpose: sealing encrypts it and
 * nothing else, so a sealed page's script and stylesheet are the same as an open one's.
 *
 * A payload file stays beside the record, keyed by the path the flow names, rather than
 * being read into the flow as an image is read into its `src`: the record stays as the
 * schema types it.
 */

/**
 * The id of the JSON element, the attribute that carries the format version, and the one
 * that marks it sealed: its text is then the ciphertext of what it would otherwise hold.
 */
export const EMBED_ID = 'walkdown-record'
export const EMBED_FORMAT = 'data-walkdown-format'
export const EMBED_SEALED = 'data-walkdown-sealed'
/**
 * The attribute that marks a page `walkdown serve` is serving: its element holds the last
 * good record, or `null` when none has passed yet, and the page follows the server's events
 * from there. A built page never carries it, so it never runs the live mode it ships with.
 */
export const EMBED_LIVE = 'data-walkdown-live'
/**
 * The attribute that marks the index `walkdown serve` serves over a folder of records: its
 * element holds a listing (`listing.ts`), not a record, and the page draws the index from it.
 */
export const EMBED_INDEX = 'data-walkdown-index'

/**
 * Syntax colour for each hunk a built page embeds whose language is known, by hunk id: for
 * each of its lines, in order, `[length, hue, length, hue, …]`, a hue being its place in
 * the kit's `SYNTAX_HUES` from 1 and 0 plain. What a line's runs leave off its end is plain.
 */
export type Syntax = Readonly<Partial<Record<string, readonly (readonly number[])[]>>>

/** Each payload file a flow names, by its path relative to the record folder. */
export type Payloads = Readonly<Record<string, Payload>>

/** Each table file a walkthrough names, by its path relative to the record folder. */
export type Tables = Readonly<Record<string, WalkTable>>

/** Each data file a table names, parsed, by its path relative to the record folder. */
export type DataFiles = Readonly<Record<string, DataTable>>

export interface Embedded {
  readonly record: Walkdown
  readonly hunks: readonly Hunk[]
  readonly payloads: Payloads
  /** Empty in a page built before walkthroughs. */
  readonly tables: Tables
  /**
   * Every file the commit changed, for the files page: `hunks` holds only those the record
   * names. Undefined in a page built before the files page, which lists the named ones.
   */
  readonly files?: readonly string[]
  /** Undefined in a page built before syntax colour, whose code draws in ink. */
  readonly syntax?: Syntax
  /** Undefined in a page built before data tables, which has none. */
  readonly data?: DataFiles
  /**
   * Syntax colour for each quoted text with a `lang`, by its key (`textKey`), as `syntax`
   * colours a hunk. Undefined in a page built before it, whose texts draw in ink.
   */
  readonly texts?: Syntax
  /**
   * Syntax colour for each fence in the record's markdown, by the kit's `fenceKey`.
   * Undefined in a page built before it, whose fences draw in ink.
   */
  readonly fences?: FenceRuns
  /**
   * What the diff did to each file it changes, counted over the whole diff: a guide says how
   * many of a file's changed lines it shows, and `hunks` holds only those the record names.
   * Undefined in a page whose record has no guide, and for a snapshot.
   */
  readonly facts?: FileFacts
}

/**
 * Where a quoted text sits, as its colour is keyed: the claim, the body block, and the text
 * within the figure, `text`, `before`, `after`, or a case block's `cases.1.0`.
 */
export const textKey = (claim: string, block: number, part: string): string =>
  `${claim}\n${block}\n${part}`

const isRecord = (v: unknown): v is Walkdown =>
  isObject(v) &&
  v['walkdown'] === FORMAT_VERSION &&
  typeof v['title'] === 'string' &&
  Array.isArray(v['claims'])

const isHunk = (v: unknown): v is Hunk =>
  isObject(v) &&
  typeof v['id'] === 'string' &&
  typeof v['header'] === 'string' &&
  Array.isArray(v['lines']) &&
  v['lines'].every((l) => typeof l === 'string')

const isPayload = (v: unknown): v is Payload => isObject(v) && Array.isArray(v['stages'])

const isTable = (v: unknown): v is WalkTable =>
  isObject(v) && Array.isArray(v['columns']) && Array.isArray(v['rows'])

const isSyntax = (v: unknown): v is Syntax =>
  isObject(v) &&
  Object.values(v).every(
    (lines) =>
      Array.isArray(lines) &&
      lines.every((l) => Array.isArray(l) && l.every((n) => typeof n === 'number')),
  )

// The same shape as a hunk's runs, every key holding lines.
const isFenceRuns = (v: unknown): v is FenceRuns => isSyntax(v)

const STATUSES: ReadonlySet<unknown> = new Set(['added', 'modified', 'deleted'])

const isFacts = (v: unknown): v is FileFacts =>
  isObject(v) &&
  Object.values(v).every(
    (f) =>
      isObject(f) &&
      STATUSES.has(f['status']) &&
      typeof f['added'] === 'number' &&
      typeof f['removed'] === 'number',
  )

const isPayloads = (v: unknown): v is Payloads => isObject(v) && Object.values(v).every(isPayload)
const isData = (v: unknown): v is DataFiles =>
  isObject(v) &&
  Object.values(v).every(
    (t) =>
      isObject(t) &&
      Array.isArray(t['columns']) &&
      Array.isArray(t['rows']) &&
      t['rows'].every((r) => Array.isArray(r) && r.every((c) => typeof c === 'string')),
  )
const isTables = (v: unknown): v is Tables => isObject(v) && Object.values(v).every(isTable)

/**
 * What the page embeds, or null when it is not one. This checks the envelope and the
 * format version, not the record field by field: `build` ran the schema over the record
 * before it embedded it, and the schema is zod, which would more than double every page
 * to be run a second time here. A page built before payloads has none, and still opens.
 */
export function readEmbedded(raw: unknown): Embedded | null {
  if (!isObject(raw)) return null
  const { record, hunks, payloads = {}, tables = {}, files, syntax, data, texts, fences } = raw
  const facts = raw['facts']
  if (!isRecord(record) || !Array.isArray(hunks) || !hunks.every(isHunk)) return null
  if (!isPayloads(payloads) || !isTables(tables)) return null
  if (files !== undefined && !(Array.isArray(files) && files.every((f) => typeof f === 'string')))
    return null
  if (syntax !== undefined && !isSyntax(syntax)) return null
  if (data !== undefined && !isData(data)) return null
  if (texts !== undefined && !isSyntax(texts)) return null
  if (fences !== undefined && !isFenceRuns(fences)) return null
  if (facts !== undefined && !isFacts(facts)) return null
  return {
    record,
    hunks,
    payloads,
    tables,
    ...(files === undefined ? {} : { files }),
    ...(syntax === undefined ? {} : { syntax }),
    ...(data === undefined ? {} : { data }),
    ...(texts === undefined ? {} : { texts }),
    ...(fences === undefined ? {} : { fences }),
    ...(facts === undefined ? {} : { facts }),
  }
}
