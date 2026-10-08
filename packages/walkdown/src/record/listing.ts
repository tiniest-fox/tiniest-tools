import { isObject } from '@tiniestfox/kit/json'

/*
 * What `walkdown serve` hands the index page of a folder of records: one entry per record
 * beneath it, as `check` last found it. The server reads the folder on every request for
 * the index, so the page is drawn once from this and never follows events: a reload shows
 * a record added since, and a record's own page is where it redraws on a save.
 */

export interface Listed {
  /** The record folder under the served folder, `/`-separated: its address there, and its link. */
  readonly path: string
  /** The date folder it sits in, `YYYY-MM-DD`, or null for a record under no date folder. */
  readonly group: string | null
  /** The record's title, or its path while no version of it has loaded. */
  readonly title: string
  /** Whether its last rebuild failed `check`. */
  readonly failing: boolean
  /** The errors that rebuild reported. */
  readonly errors: number
}

export interface Listing {
  /** The served folder as the person named it, for the masthead. */
  readonly folder: string
  /** Newest date first, then the undated, each group in path order. */
  readonly records: readonly Listed[]
}

const isListed = (v: unknown): v is Listed =>
  isObject(v) &&
  typeof v['path'] === 'string' &&
  (v['group'] === null || typeof v['group'] === 'string') &&
  typeof v['title'] === 'string' &&
  typeof v['failing'] === 'boolean' &&
  typeof v['errors'] === 'number'

/** The listing an index page embeds, or null when it is not one this page reads. */
export function readListing(raw: unknown): Listing | null {
  if (!isObject(raw)) return null
  const { folder, records } = raw
  if (typeof folder !== 'string' || !Array.isArray(records) || !records.every(isListed)) return null
  return { folder, records }
}
