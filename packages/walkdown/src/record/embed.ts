import type { Hunk } from '../git/resolve.ts'
import type { Payload, Walkdown } from './schema.ts'
import { FORMAT_VERSION } from './vocabulary.ts'

/*
 * What a built page embeds: the checked record, the hunks it names and the payload files
 * its flows name, in one JSON element. `build` writes it and the page reads it back, so
 * both take its shape from here. It is one element on purpose: a later `republish` swaps
 * everything around it, and sealing encrypts it, without either reading the record.
 *
 * A payload file stays beside the record, keyed by the path the flow names, rather than
 * being read into the flow as an image is read into its `src`: the record stays as the
 * schema types it.
 */

/** The id of the JSON element, and the attribute that carries the format version. */
export const EMBED_ID = 'walkdown-record'
export const EMBED_FORMAT = 'data-walkdown-format'

/** Each payload file a flow names, by its path relative to the record folder. */
export type Payloads = Readonly<Record<string, Payload>>

export interface Embedded {
  readonly record: Walkdown
  readonly hunks: readonly Hunk[]
  readonly payloads: Payloads
  /**
   * Every file the commit changed, for the files page: `hunks` holds only those the record
   * names. Undefined in a page built before the files page, which lists the named ones.
   */
  readonly files?: readonly string[]
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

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

const isPayloads = (v: unknown): v is Payloads => isObject(v) && Object.values(v).every(isPayload)

/**
 * What the page embeds, or null when it is not one. This checks the envelope and the
 * format version, not the record field by field: `build` ran the schema over the record
 * before it embedded it, and the schema is zod, which would more than double every page
 * to be run a second time here. A page built before payloads has none, and still opens.
 */
export function readEmbedded(raw: unknown): Embedded | null {
  if (!isObject(raw)) return null
  const { record, hunks, payloads = {}, files } = raw
  if (!isRecord(record) || !Array.isArray(hunks) || !hunks.every(isHunk)) return null
  if (!isPayloads(payloads)) return null
  if (files === undefined) return { record, hunks, payloads }
  if (!Array.isArray(files) || !files.every((f) => typeof f === 'string')) return null
  return { record, hunks, payloads, files }
}
