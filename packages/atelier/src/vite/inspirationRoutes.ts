// # Inspiration, for the gallery
//
// What the inspiration screen asks for: a study's references and their pictures, whether one
// is approved, and a picture the person adds. Everything is read from and written to the files
// `atelier inspiration` uses, so an approval here is what the agent's next command prints.
// Notes go through the gallery's own note routes, which ask `noteHome` where they belong.

import fs from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import type { Connect, ViteDevServer } from 'vite'
import { messageOf } from '@tiniestfox/kit/errors'
import { type Channel, channel, SETTLE } from '@tiniestfox/kit/live'
import {
  addReference,
  isApproved,
  type Reference,
  referencesOf,
  setApproval,
} from '../lib/inspiration.ts'
import { type NotesHome, toldNotes } from '../lib/notes.ts'
import { discover, findDesign, INSPIRATION, type Study } from '../lib/paths.ts'
import { readBody, refuseForeign, sendJson } from './http.ts'

// ## Naming one

/** The study with exactly this id, or a sentence saying there is none. */
function studyAt(dir: string, id: string): Study {
  const study = discover(dir).find((one) => one.id === id)
  if (study === undefined) throw new Error(`no such study: ${id}`)
  return study
}

/** One reference as it stands now, or a sentence saying it has gone. */
function referenceAt(study: Study, n: number): Reference {
  const found = referencesOf(study).find((one) => one.n === n)
  if (found === undefined) throw new Error(`reference ${n} is no longer in the set`)
  return found
}

/**
 * Where notes on `id` are kept: a design's round, or a reference's own folder.
 *
 * A reference is named `2026-12/checkout/inspiration/3`, as `atelier note` names it. A design's
 * id has the same four parts, so a round that could be called `inspiration` would clash; rounds
 * are only ever `v1`, `v2` or `final`.
 */
export function noteHome(studies: Study[], id: string): NotesHome {
  const named = referenceNamed(studies, id)
  if (named !== null) return named.reference
  const found = findDesign(studies, id)
  if (found === null) throw new Error(`unknown design: ${id}`)
  return found.round
}

/** The reference `id` names and its study, or null when it names a design. */
function referenceNamed(
  studies: Study[],
  id: string,
): { study: Study; reference: Reference } | null {
  const [, at, n] = new RegExp(`^(.+)/${INSPIRATION}/(\\d+)$`).exec(id) ?? []
  if (at === undefined) return null
  const study = studies.find((one) => one.id === at)
  if (study === undefined) throw new Error(`no such study: ${at}`)
  return { study, reference: referenceAt(study, Number(n)) }
}

/**
 * Refuses a pin made on a picture that has been replaced since, by the address it was shown at.
 *
 * The page hears of a new picture a moment after it lands, and a pin sent in that moment would
 * point at some other part of some other picture.
 */
export function refuseMoved(studies: Study[], id: string, src: string): void {
  const named = referenceNamed(studies, id)
  if (named === null || pictureOn(named.study, named.reference)?.src === src) return
  throw new Error(
    `The picture of ${named.reference.name} was replaced after you pinned it. Nothing was written`,
  )
}

// ## What the page is told

/**
 * A study's set, as `app/lib/inspiration.ts` declares it again.
 *
 * Paths stay here. A picture's address changes with its file, so the browser may keep one for
 * good and still see the picture `atelier inspiration picture` put in its place.
 */
function told(study: Study): Record<string, unknown>[] {
  return referencesOf(study).map((reference) => ({
    n: reference.n,
    name: reference.name,
    url: reference.url,
    line: reference.line,
    addedBy: reference.addedBy,
    at: reference.at,
    picture: pictureOn(study, reference),
    problem: reference.problem,
    approved: isApproved(reference) ? reference.approval : null,
    notes: toldNotes(reference),
  }))
}

/** A reference's picture as the page asks for it, or null with none there now. */
function pictureOn(
  study: Study,
  { n, picture }: Reference,
): { src: string; width: number; height: number } | null {
  if (picture === null) return null
  const stat = fs.statSync(picture.file, { throwIfNoEntry: false })
  if (stat === undefined) return null
  const query = new URLSearchParams({
    study: study.id,
    n: String(n),
    v: `${Math.round(stat.mtimeMs)}-${stat.size}`,
  })
  return {
    src: `/__atelier/inspiration/picture?${query.toString()}`,
    width: picture.width,
    height: picture.height,
  }
}

/** What a request's address asks for. */
const queryOf = (req: IncomingMessage): URLSearchParams =>
  new URL(req.url ?? '', 'http://localhost').searchParams

/** The kinds a reference keeps, by the extension its file is written with. */
const TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
}

/** Sends one reference's picture, found by its number, so a request never names a file. */
function sendPicture(dir: string, req: IncomingMessage, res: ServerResponse): void {
  const asked = queryOf(req)
  const { picture } = referenceAt(studyAt(dir, asked.get('study') ?? ''), Number(asked.get('n')))
  if (picture === null) throw new Error('that reference has no picture')
  const body = fs.readFileSync(picture.file)
  res.statusCode = 200
  res.setHeader('content-type', TYPES[path.extname(picture.file)] ?? 'application/octet-stream')
  // Somebody else's bytes, served from the gallery's own origin.
  res.setHeader('x-content-type-options', 'nosniff')
  res.setHeader('cache-control', 'private, max-age=31536000, immutable')
  res.end(body)
}

// ## What the page changes

/** The largest picture the gallery takes: past any screenshot, short of filling the disk. */
const LARGEST = 40 * 1024 * 1024

/** A request's body as it was sent, refused once it is larger than any picture. */
async function readBytes(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    if (!Buffer.isBuffer(chunk)) continue
    size += chunk.length
    // Read to the end all the same: hanging up part way loses the answer that says why.
    if (size <= LARGEST) chunks.push(chunk)
  }
  if (size > LARGEST) throw new Error('that picture is over 40 MB')
  return Buffer.concat(chunks)
}

/** Approves a reference as the person, or takes it back. */
async function approve(dir: string, req: IncomingMessage): Promise<Study> {
  const { study: id, n, approved } = await readBody(req, 'approve')
  if (typeof id !== 'string' || typeof n !== 'number' || typeof approved !== 'boolean') {
    throw new Error('approve body needs a study, a number and approved')
  }
  const study = studyAt(dir, id)
  setApproval(referenceAt(study, n), approved, 'you')
  return study
}

/** Adds the picture in the body as the person's own, which arrives approved. */
async function add(dir: string, req: IncomingMessage): Promise<Study> {
  const asked = queryOf(req)
  const study = studyAt(dir, asked.get('study') ?? '')
  const picture = await readBytes(req)
  const name = (asked.get('name') ?? '').trim().slice(0, 120)
  addReference(study, {
    name: name === '' ? 'A picture' : name,
    url: null,
    line: null,
    addedBy: 'you',
    at: null,
    words: null,
    problem: null,
    covered: null,
    picture,
  })
  // Read again: the study was listed before this one was in it.
  return studyAt(dir, study.id)
}

// ## Keeping open pages current

/** How many times each study's set has changed, so a page knows when to ask for its own again. */
type Versions = Record<string, number>

/** The study whose set a changed path belongs to, or null for a path in no set. */
export function setChanged(dir: string, file: string): string | null {
  const [month, slug, folder] = path.relative(dir, file).split(path.sep)
  return folder === INSPIRATION && month !== undefined && slug !== undefined
    ? `${month}/${slug}`
    : null
}

/**
 * Says which sets have changed, once the writes behind one change have settled.
 *
 * Nothing here reloads a page: a reference arriving while the person reads another must not
 * lose their place, or a note they are half way through.
 */
function watchSets(server: ViteDevServer, dir: string): Channel<Versions> {
  const events = channel<Versions>()
  const touched = new Set<string>()
  let versions: Versions = {}
  let timer: NodeJS.Timeout | undefined
  const settle = (): void => {
    versions = { ...versions }
    for (const study of touched) versions[study] = (versions[study] ?? 0) + 1
    touched.clear()
    events.publish(versions)
  }
  server.watcher.on('all', (_event, file) => {
    const study = setChanged(dir, file)
    if (study === null) return
    touched.add(study)
    clearTimeout(timer)
    timer = setTimeout(settle, SETTLE)
  })
  // Ended before the server is asked to close, or an open page's stream holds that up for as
  // long as the page stays open.
  const close = server.close.bind(server)
  server.close = async () => {
    clearTimeout(timer)
    events.close()
    await close()
  }
  return events
}

// ## The routes

/** A route for one method, closed to every page but the gallery, that says why it failed. */
const on =
  (
    method: string,
    answer: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>,
  ): Connect.NextHandleFunction =>
  (req, res, next) => {
    if (req.method !== method) {
      next()
      return
    }
    if (refuseForeign(req, res)) return
    const run = async (): Promise<void> => {
      try {
        await answer(req, res)
      } catch (err) {
        sendJson(res, 400, { ok: false, error: messageOf(err) })
      }
    }
    void run()
  }

/** Mounts the set, its pictures, the two things a person changes, and the stream of changes. */
export function mountInspirationRoutes(server: ViteDevServer, dir: string): void {
  const events = watchSets(server, dir)
  const answer = (res: ServerResponse, study: Study): void =>
    sendJson(res, 200, { ok: true, references: told(study) })

  // The longer paths first: a mount answers for everything under it.
  const at = '/__atelier/inspiration'
  server.middlewares.use(
    `${at}/picture`,
    on('GET', (req, res) => sendPicture(dir, req, res)),
  )
  server.middlewares.use(`${at}/events`, on('GET', events.add))
  server.middlewares.use(
    `${at}/approve`,
    on('POST', async (req, res) => answer(res, await approve(dir, req))),
  )
  server.middlewares.use(
    `${at}/add`,
    on('POST', async (req, res) => answer(res, await add(dir, req))),
  )
  server.middlewares.use(
    at,
    on('GET', (req, res) => answer(res, studyAt(dir, queryOf(req).get('study') ?? ''))),
  )
}
