import type { Hunk } from '../git/resolve.ts'
import type { Walkdown } from './schema.ts'
import { FORMAT_VERSION } from './vocabulary.ts'

/*
 * What a built page embeds: the checked record and the hunks it names, in one JSON
 * element. `build` writes it and the page reads it back, so both take its shape from
 * here. It is one element on purpose: a later `republish` swaps everything around it,
 * and sealing encrypts it, without either reading the record.
 */

/** The id of the JSON element, and the attribute that carries the format version. */
export const PAYLOAD_ID = 'walkdown-record'
export const PAYLOAD_FORMAT = 'data-walkdown-format'

export interface Payload {
  readonly record: Walkdown
  readonly hunks: readonly Hunk[]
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

/**
 * The payload out of the page, or null when it is not one. This checks the envelope
 * and the format version, not the record field by field: `build` ran the schema over
 * the record before it embedded it, and the schema is zod, which would more than double
 * every page to be run a second time here.
 */
export function readPayload(raw: unknown): Payload | null {
  if (!isObject(raw)) return null
  const { record, hunks } = raw
  if (!isRecord(record) || !Array.isArray(hunks) || !hunks.every(isHunk)) return null
  return { record, hunks }
}
