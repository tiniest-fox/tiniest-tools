// # The archive, for the gallery
//
// What the library asks about archived studies: which there are, a design's stored picture,
// and putting one back. The listing is the one `atelier history` prints. Nothing is asked of
// the archive until a gallery is open in a browser, or ever where no archive is named.

import type { IncomingMessage, ServerResponse } from 'node:http'
import { fingerprintOf } from '@tiniestfox/kit/archive/contents'
import { author, MANIFEST } from '@tiniestfox/kit/archive/record'
import type { Listing, OpenStore, Shelf } from '@tiniestfox/kit/archive/shelf'
import type { RecordStore } from '@tiniestfox/kit/archive/store'
import type { Connect, ViteDevServer } from 'vite'
import { messageOf } from '@tiniestfox/kit/errors'
import { git } from '@tiniestfox/kit/git'
import { StoreError } from '@tiniestfox/kit/publish/private-store'
import { hashFiles } from '../archive/contents.ts'
import type { StudyRecord } from '../archive/record.ts'
import {
  listRecords,
  openShelf,
  readPart,
  recordRef,
  restoreRecord,
  studyRef,
} from '../archive/shelf.ts'
import { readUserConfig } from '../lib/hostConfig.ts'
import { discover, hostRoot } from '../lib/paths.ts'
import { readBody, refuseForeign, sendJson } from './http.ts'

// ## The archive, kept open

/** What the archive held when it was last asked, and the way back in. */
type Seen = { shelf: Shelf; listing: Listing<StudyRecord> }

/** One gallery's view of the archive. */
type Desk = {
  list: () => Promise<Seen>
  /** Works on the record a ref names exactly, from the last listing or a new one. */
  use: <T>(ref: string, work: (shelf: Shelf, record: StudyRecord) => Promise<T>) => Promise<T>
}

/** Whether logging in again could answer differently. */
const stale = (err: unknown): boolean => err instanceof StoreError && err.reason !== 'offline'

/**
 * The archive as this server holds it between requests.
 *
 * The page reloads whenever a design is added, and opening the archive afresh each time logs
 * in and downloads every manifest. So the login is held, in memory only, and so is each
 * manifest, which never changes once stored. A login that has stopped working is asked for
 * once more before its failure is believed.
 */
function openDesk(dir: string, open?: OpenStore): Desk {
  const manifests = new Map<string, Buffer>()
  let held: (Seen & { config: string }) | null = null
  let asking: Promise<Seen> | null = null
  /** The archive the manifests came from, since two places can use one address. */
  let from = ''

  const ask = async (): Promise<Seen> => {
    // `origin` is part of the answer: it says whose records these are, and may hold them.
    const origin = git(hostRoot(dir), ['remote', 'get-url', 'origin'])
    const config = JSON.stringify([readUserConfig(dir).archive, origin])
    if (held !== null && held.config === config) {
      try {
        held = { ...held, listing: await listRecords(held.shelf) }
        return held
      } catch (err) {
        if (!stale(err)) throw err
      }
    }
    held = null
    if (config !== from) manifests.clear()
    from = config
    const opened = openShelf(dir, open)
    const shelf = { ...opened, store: remembering(opened.store, manifests) }
    held = { config, shelf, listing: await listRecords(shelf) }
    return held
  }

  // Shared, so two windows opening together list the archive once.
  const list = (): Promise<Seen> =>
    (asking ??= ask().finally(() => {
      asking = null
    }))

  return {
    list,
    async use(ref, work) {
      const named = (seen: Seen): StudyRecord | undefined =>
        seen.listing.records.find((record) => recordRef(record) === ref)
      const last = held
      const known = last === null ? undefined : named(last)
      if (last !== null && known !== undefined) {
        try {
          return await work(last.shelf, known)
        } catch (err) {
          if (!stale(err)) throw err
          held = null
        }
      }
      const seen = await list()
      const record = named(seen)
      if (record === undefined) throw new Error(`${ref} is not in the archive`)
      return work(seen.shelf, record)
    },
  }
}

/** A store that downloads each manifest once. */
const remembering = (store: RecordStore, manifests: Map<string, Buffer>): RecordStore => ({
  ...store,
  async get(at, part) {
    if (part !== MANIFEST) return store.get(at, part)
    const known = manifests.get(at)
    if (known !== undefined) return known
    const body = await store.get(at, part)
    if (body !== null) manifests.set(at, body)
    return body
  },
})

// ## What the library is told

/**
 * The archive as the chrome reads it, in `app/lib/archive.ts`.
 *
 * Being unable to read it is an answer rather than a failed request, since the library has a
 * line for each reason.
 */
async function listRoute(dir: string, desk: Desk, res: ServerResponse): Promise<void> {
  // Which kind of place it is, since what to do about a failure differs. A config that cannot
  // be read leaves it unknown.
  let place: string | null = null
  try {
    place = readUserConfig(dir).archive?.in ?? null
    if (place === null) {
      sendJson(res, 200, { state: 'not-set-up' })
      return
    }
    const { records, unreadable } = (await desk.list()).listing
    const you = author(hostRoot(dir))
    sendJson(res, 200, {
      state: 'ready',
      place,
      records: records.map((record) => told(record, you)),
      unreadable: unreadable.length,
      kept: keptHere(dir, records),
    })
  } catch (err) {
    const state = err instanceof StoreError ? err.reason : 'refused'
    sendJson(res, 200, { state, place, why: messageOf(err) })
  }
}

/** One record, without the file list and saved values the library has no use for. */
function told(record: StudyRecord, you: string): Record<string, unknown> {
  const { study, archived, by, settled, chosen, rounds, inspiration } = record
  return {
    ref: recordRef(record),
    study: studyRef(record),
    title: study.title,
    archived,
    by: by === you ? null : by,
    settled,
    chosen,
    rounds: rounds.map(({ name, day, designs }) => ({
      name,
      day,
      designs: designs.map((design) => ({
        name: design.name,
        title: design.title,
        claim: design.claim,
        why: design.why,
        drawn: design.picture !== null,
      })),
    })),
    // In words alone: the pictures are inside the record's source, which only restoring opens.
    references: (inspiration?.references ?? []).map((one) => ({
      n: one.n,
      name: one.name,
      url: one.url,
      line: one.line,
      addedBy: one.addedBy,
      day: one.day,
      approved: one.approval?.approved === true ? { by: one.approval.by } : null,
      notes: one.notes,
    })),
  }
}

/**
 * The studies here that have records, and whether one of those holds the study as it is now.
 *
 * Any record counts, not only the newest: an older one put back is still kept.
 */
function keptHere(dir: string, records: StudyRecord[]): Record<string, boolean> {
  const kept: Record<string, boolean> = {}
  for (const study of discover(dir)) {
    const stored = records.filter((record) => studyRef(record) === study.id)
    if (stored.length === 0) continue
    const now = contentsOf(study.dir)
    kept[study.id] = stored.some(({ files }) => fingerprintOf(files) === now)
  }
  return kept
}

/** A study's fingerprint, or null for one that cannot be read, which no record matches. */
function contentsOf(studyDir: string): string | null {
  try {
    return fingerprintOf(hashFiles(studyDir))
  } catch {
    return null
  }
}

// ## A picture

/**
 * One design's stored picture: `?r=` the record's ref, `?d=` the design as `v2/ledger`.
 *
 * Found through the manifest, so a request can name a design and never an object. A record
 * never changes, so the browser may keep it for good.
 */
async function pictureRoute(desk: Desk, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const asked = new URL(req.url ?? '', 'http://localhost').searchParams
  const [name, design] = (asked.get('d') ?? '').split('/')
  try {
    const body = await desk.use(asked.get('r') ?? '', async (shelf, record) => {
      const round = record.rounds.find((one) => one.name === name)
      const at = round?.designs.find((one) => one.name === design)?.picture ?? null
      if (at === null) throw new Error('that design has no picture')
      return readPart(shelf, record, at)
    })
    res.statusCode = 200
    res.setHeader('content-type', 'image/png')
    res.setHeader('x-content-type-options', 'nosniff')
    res.setHeader('cache-control', 'private, max-age=31536000, immutable')
    res.end(body)
  } catch (err) {
    sendJson(res, 404, { ok: false, error: messageOf(err) })
  }
}

// ## Putting one back

/** Restores the record named, as `atelier restore` does. */
async function restoreRoute(
  dir: string,
  desk: Desk,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    const { ref } = await readBody(req, 'restore')
    if (typeof ref !== 'string') throw new Error('restore body needs a ref')
    await desk.use(ref, (shelf, record) => restoreRecord(dir, shelf, record))
    sendJson(res, 200, { ok: true })
  } catch (err) {
    sendJson(res, 500, { ok: false, error: messageOf(err) })
  }
}

// ## The routes

/** A route for one method, closed to every page but the gallery. */
const on =
  (
    method: string,
    answer: (req: IncomingMessage, res: ServerResponse) => Promise<void>,
  ): Connect.NextHandleFunction =>
  (req, res, next) => {
    if (req.method !== method) next()
    else if (!refuseForeign(req, res)) void answer(req, res)
  }

/**
 * Mounts the three. Each refuses another origin, the reads included: what they answer with
 * is private to whoever is logged in.
 */
export function mountArchiveRoutes(server: ViteDevServer, dir: string, open?: OpenStore): void {
  const desk = openDesk(dir, open)
  // The longer paths first: a mount answers for everything under it.
  server.middlewares.use(
    '/__atelier/archive/picture',
    on('GET', (req, res) => pictureRoute(desk, req, res)),
  )
  server.middlewares.use(
    '/__atelier/archive/restore',
    on('POST', (req, res) => restoreRoute(dir, desk, req, res)),
  )
  server.middlewares.use(
    '/__atelier/archive',
    on('GET', (_req, res) => listRoute(dir, desk, res)),
  )
}
