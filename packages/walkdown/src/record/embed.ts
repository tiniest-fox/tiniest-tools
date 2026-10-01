import type { Hunk } from '../git/resolve.ts'
import type { Payload, Walkdown, WalkTable } from './schema.ts'
import { FORMAT_VERSION } from './vocabulary.ts'
import { isObject } from '@tiniestfox/kit/json'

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
 * Syntax colour for each hunk a built page embeds whose language is known, by hunk id: for
 * each of its lines, in order, `[length, hue, length, hue, …]`, a hue being its place in
 * `SYNTAX_HUES` from 1 and 0 plain. What a line's runs leave off its end is plain.
 */
export type Syntax = Readonly<Partial<Record<string, readonly (readonly number[])[]>>>

/** Each payload file a flow names, by its path relative to the record folder. */
export type Payloads = Readonly<Record<string, Payload>>

/** Each table file a walkthrough names, by its path relative to the record folder. */
export type Tables = Readonly<Record<string, WalkTable>>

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
}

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

const isPayloads = (v: unknown): v is Payloads => isObject(v) && Object.values(v).every(isPayload)
const isTables = (v: unknown): v is Tables => isObject(v) && Object.values(v).every(isTable)

/**
 * What the page embeds, or null when it is not one. This checks the envelope and the
 * format version, not the record field by field: `build` ran the schema over the record
 * before it embedded it, and the schema is zod, which would more than double every page
 * to be run a second time here. A page built before payloads has none, and still opens.
 */
export function readEmbedded(raw: unknown): Embedded | null {
  if (!isObject(raw)) return null
  const { record, hunks, payloads = {}, tables = {}, files, syntax } = raw
  if (!isRecord(record) || !Array.isArray(hunks) || !hunks.every(isHunk)) return null
  if (!isPayloads(payloads) || !isTables(tables)) return null
  if (files !== undefined && !(Array.isArray(files) && files.every((f) => typeof f === 'string')))
    return null
  if (syntax !== undefined && !isSyntax(syntax)) return null
  return {
    record,
    hunks,
    payloads,
    tables,
    ...(files === undefined ? {} : { files }),
    ...(syntax === undefined ? {} : { syntax }),
  }
}
