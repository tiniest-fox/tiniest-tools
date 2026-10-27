import fs from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import { SETTLE, watchSettled } from '@tiniestfox/kit/live'
import { type PageAssets, renderIndexPage } from '../html/page.ts'
import type { Listed, Listing } from '../record/listing.ts'
import type { Rebuilt } from '../record/live.ts'
import { loadRecord } from '../record/load.ts'
import { type LiveRecord, type LiveServer, liveRecord, served, watchFailed } from './live.ts'

/*
 * What `walkdown serve` runs over a folder of records: an index at `/`, and every record
 * beneath it served live under its path, `/<path>/`, as `live.ts` serves one at `/`. A
 * record is a folder holding `index.md`, and nothing inside one is looked at for another,
 * since a claim with supporting claims is a folder holding `index.md` too.
 *
 * The folder is read again on every request for the index, so a record added while the
 * server runs is listed on the next reload, and served from then on. One watcher covers
 * the whole folder, and a save rebuilds only the record whose folder held the file: a
 * rebuild reads git and runs the highlighter, and a folder of records rebuilt on every
 * save would be felt.
 *
 * The server listens before any record is built, then builds them one at a time, so it
 * answers at once however many records it holds. The index never lists a record it has
 * not built: a request for it first builds those still waiting, so a record is listed as
 * failing or not by what `check` says, never by not having been asked yet.
 */

export interface IndexOptions {
  /** The folder of records, watched with everything under it. */
  readonly folder: string
  /** The folder as the person named it, for the masthead. */
  readonly label: string
  readonly assets: PageAssets
  /** One rebuild of the record in that folder. What it throws is drawn as one error. */
  readonly rebuildOf: (record: string) => () => Rebuilt
  readonly port: number
  readonly tries: number
  readonly settle?: number
}

const RECORD = 'index.md'
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** Every record under `dir`, by its `/`-separated path there; nothing hidden is looked in. */
export function recordsIn(dir: string): string[] {
  const out: string[] = []
  const walk = (rel: string): void => {
    const here = path.join(dir, rel)
    if (rel !== '' && fs.existsSync(path.join(here, RECORD))) {
      out.push(rel.split(path.sep).join('/'))
      return
    }
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(here, { withFileTypes: true })
    } catch {
      // Removed between the listing and the read: there is nothing under it to serve.
      return
    }
    for (const e of entries) {
      if (e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules')
        walk(path.join(rel, e.name))
    }
  }
  walk('')
  return out.toSorted()
}

/** The date folder a record sits in: its parent's name, or the served folder's when that is its parent. */
export function groupOf(folder: string, record: string): string | null {
  const parents = record.split('/').slice(0, -1)
  const parent = parents.at(-1) ?? path.basename(folder)
  return DATE.test(parent) ? parent : null
}

/** Newest date first, then the undated; within a group, path order. */
const byGroup = (a: Listed, b: Listed): number =>
  a.group === b.group
    ? a.path.localeCompare(b.path)
    : a.group === null
      ? 1
      : b.group === null
        ? -1
        : b.group.localeCompare(a.group)

/** A live record, built first if it never has been. */
function built(live: LiveRecord): LiveRecord {
  if (live.state() === null) live.update()
  return live
}

/** The records under the folder as last read, each served live once it is first read. */
interface Registry {
  /** The records on disk now; one gone since the last read stops being served. */
  readonly read: () => string[]
  readonly live: (rel: string) => LiveRecord | undefined
  readonly all: () => Iterable<LiveRecord>
  readonly listing: () => Listing
  /** The record a path is under, and the path within it. */
  readonly mounted: (pathname: string) => { live: LiveRecord; rest: string } | null
}

function registryOf({
  folder,
  label,
  assets,
  rebuildOf,
}: Omit<IndexOptions, 'port' | 'tries' | 'settle'>): Registry {
  const records = new Map<string, LiveRecord>()
  const read = (): string[] => {
    const now = recordsIn(folder)
    for (const [rel, live] of records) {
      if (!now.includes(rel)) {
        live.close()
        records.delete(rel)
      }
    }
    for (const rel of now) {
      if (!records.has(rel))
        records.set(rel, liveRecord({ assets, rebuild: rebuildOf(path.join(folder, rel)) }))
    }
    return now
  }
  const listed = (rel: string, live: LiveRecord): Listed => {
    const state = built(live).state()
    const errors = state?.diagnostics.filter((d) => d.level === 'error').length ?? 0
    return {
      path: rel,
      group: groupOf(folder, rel),
      title: live.good()?.record.title ?? titleOf(path.join(folder, rel)) ?? rel,
      failing: state?.ok === false,
      errors,
    }
  }
  return {
    read,
    live: (rel) => records.get(rel),
    all: () => records.values(),
    listing: () => ({
      folder: label,
      records: read()
        .flatMap((rel) => {
          const live = records.get(rel)
          return live === undefined ? [] : [listed(rel, live)]
        })
        .toSorted(byGroup),
    }),
    mounted: (pathname) => {
      for (const rel of read()) {
        const at = `/${rel}`
        const live = records.get(rel)
        if (live === undefined) continue
        if (pathname === at) return { live, rest: '' }
        if (pathname.startsWith(`${at}/`)) return { live, rest: pathname.slice(at.length) }
      }
      return null
    },
  }
}

export async function serveIndex(options: IndexOptions): Promise<LiveServer> {
  const { folder, assets, port, tries } = options
  const records = registryOf(options)

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (req.method !== 'GET') {
      res.writeHead(405, { allow: 'GET' }).end()
      return
    }
    if (url.pathname === '/') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
      })
      res.end(renderIndexPage(records.listing(), assets))
      return
    }
    const found = records.mounted(decoded(url.pathname))
    if (found !== null) {
      // Without the slash the page's events, read beside it, would resolve at `/`.
      if (found.rest === '') {
        res.writeHead(308, { location: `${url.pathname}/${url.search}` }).end()
        return
      }
      if (built(found.live).answer(found.rest, req, res)) return
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found')
  })

  const watcher = watchSettled({
    folder,
    settle: options.settle ?? SETTLE,
    onBurst: (changed) => {
      const rels = records.read()
      const touched = new Set<LiveRecord>()
      for (const file of changed) {
        const rel = rels.find((r) => file === r || file.startsWith(`${r}/`))
        // Only a record already built is rebuilt; one never built is built when it is asked for.
        const live = rel === undefined ? undefined : records.live(rel)
        if (live !== undefined && live.state() !== null) touched.add(live)
      }
      for (const live of touched) live.update()
    },
    onError: (err) => {
      for (const live of records.all()) live.publish(watchFailed(folder, err))
    },
  })

  // Built one at a time after the server is listening, each in its own turn, so a request
  // that arrives while they build is answered between two of them.
  let warming: NodeJS.Immediate | undefined
  const warm = (waiting: string[]): void => {
    const [rel, ...rest] = waiting
    if (rel === undefined) return
    const live = records.live(rel)
    if (live !== undefined) built(live)
    warming = setImmediate(() => warm(rest))
  }

  const running = await served(server, port, tries, () => {
    clearImmediate(warming)
    watcher.close()
    for (const live of records.all()) live.close()
  })
  warming = setImmediate(() => warm(records.read()))
  return running
}

/** Decoded, so a record whose folder name a browser escapes is still found; as sent when it is not escaped right. */
function decoded(pathname: string): string {
  try {
    return decodeURIComponent(pathname)
  } catch {
    return pathname
  }
}

/** A record's title while it has never passed `check`, if its folder loads at all. */
function titleOf(record: string): string | null {
  const loaded = loadRecord(record)
  return loaded.ok ? loaded.record.title : null
}
