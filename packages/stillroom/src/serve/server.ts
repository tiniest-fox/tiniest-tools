import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { messageOf } from '@tiniestfox/kit/errors'
import { pathIn } from '../exhibit/files.ts'
import { goldSetOf } from '../exhibit/gold.ts'
import { rowsOf, type Join } from '../exhibit/lens.ts'
import { tableOf } from '../exhibit/table.ts'
import { FILES, NAME } from '../experiment/format.ts'
import { loadExperiment } from '../experiment/load.ts'
import {
  GOLD_FILTERS,
  type ExperimentView,
  type GoldFilter,
  type TakeView,
} from '../experiment/model.ts'

/*
 * What `open` serves: the page, and the experiment it draws, read from the folder on every
 * request, so reloading shows the latest run. **Every route only reads.** The page is
 * read-only for the person, and every change goes through the agent; a server that took a
 * write would be a second way in. Anything but GET and HEAD is refused.
 *
 * Rows go out in batches through a lens applied here, over the whole file, so a lens counts
 * every row and the page never holds a 42 MB file. A table joined to a gold set is filtered
 * by it here too, and each row sent carries its label. An input is a table by the same route
 * when it is CSV or JSONL, and otherwise text, its start only when it is large.
 */

export interface ServeOptions {
  /** The experiment's folder. */
  readonly dir: string
  readonly name: string
  /** Where the bundled `page.js` and `page.css` are. */
  readonly pageDir: string
}

const BATCH = 200
const MAX_BATCH = 2000
/** The most of a run's output the page is sent: its end, which is where a failure is. */
const OUTPUT_TAIL = 1 << 20
/** The most of an input the page is sent as text: its start, which is where its shape is. */
const INPUT_HEAD = 1 << 20

class Refused extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function shell(name: string): string {
  const title = name.replaceAll(/[<>&"]/g, '')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · stillroom</title>
<link rel="stylesheet" href="/page.css">
</head>
<body class="tf-root">
<div id="root"></div>
<script src="/page.js"></script>
</body>
</html>
`
}

function takeOf(
  options: ServeOptions,
  address: string | null,
): { x: ExperimentView; take: TakeView } {
  const [phase = '', take = '', ...rest] = (address ?? '').split('/')
  if (rest.length > 0 || !NAME.test(phase) || !NAME.test(take))
    throw new Refused(400, 'take is <phase>/<take>')
  const x = loadExperiment(options.dir, options.name).view
  const found = x.phases.find((p) => p.id === phase)?.takes.find((t) => t.id === take)
  if (found === undefined) throw new Refused(404, `no take ${address ?? ''}`)
  return { x, take: found }
}

const takeDir = (options: ServeOptions, take: TakeView): string =>
  path.join(options.dir, take.phase, take.id)

/** The gold set a take's exhibit joins to: its own, when it files one, or the take it names. */
function joinOf(
  options: ServeOptions,
  x: ExperimentView,
  take: TakeView,
  exhibit: string,
): Join | null {
  const declared = take.joins[exhibit]
  const own = take.gold?.files === exhibit
  const gold = own
    ? take
    : declared === undefined
      ? undefined
      : x.phases.flatMap((p) => p.takes).find((t) => t.path === declared.gold)
  if (gold?.gold === null || gold === undefined) return null
  const file = gold.exhibits.find((e) => e.name === gold.gold?.files)
  const full = pathIn(path.join(takeDir(options, gold), FILES.exhibits), gold.gold.files)
  if (file === undefined || file.format === null || full === null) return null
  const set = goldSetOf(full, file.format, gold.gold.key)
  return { labels: set.labels, key: gold.gold.key, answer: own ? null : (declared?.answer ?? null) }
}

function goldFilterOf(value: string | null): GoldFilter | null {
  if (value === null || value === '') return null
  const found = GOLD_FILTERS.find((f) => f === value)
  if (found === undefined) throw new Refused(400, `gold is one of ${GOLD_FILTERS.join(', ')}`)
  return found
}

function count(value: string | null, fallback: number, max: number): number {
  if (value === null) return fallback
  const n = Number(value)
  if (!Number.isInteger(n) || n < 0) throw new Refused(400, `not a count: ${value}`)
  return Math.min(n, max)
}

function rows(options: ServeOptions, q: URLSearchParams): unknown {
  const { x, take } = takeOf(options, q.get('take'))
  const offset = count(q.get('offset'), 0, Number.MAX_SAFE_INTEGER)
  const limit = count(q.get('limit'), BATCH, MAX_BATCH)
  const input = q.get('input')
  if (input !== null) {
    const file = take.inputs.find((e) => e.name === input)
    const full = pathIn(path.join(takeDir(options, take), FILES.inputs), input)
    if (file === undefined || full === null) throw new Refused(404, `no input ${input}`)
    if (file.format === null) throw new Refused(400, `${input} is not CSV or JSONL`)
    return rowsOf(tableOf(full, file.format), null, offset, limit)
  }
  const name = q.get('exhibit') ?? ''
  const file = take.exhibits.find((e) => e.name === name)
  const full = pathIn(path.join(takeDir(options, take), FILES.exhibits), name)
  if (file === undefined || full === null) throw new Refused(404, `no exhibit ${name}`)
  if (file.format === null) throw new Refused(400, `${name} is not CSV or JSONL`)
  const lensId = q.get('lens')
  const lens =
    lensId === null || lensId === ''
      ? null
      : (take.lenses[name]?.find((l) => l.id === lensId) ?? null)
  if (lensId !== null && lensId !== '' && lens === null) throw new Refused(404, `no lens ${lensId}`)
  const filter = goldFilterOf(q.get('gold'))
  const join = joinOf(options, x, take, name)
  if (filter !== null && join === null) throw new Refused(400, `${name} joins to no gold set`)
  return rowsOf(
    tableOf(full, file.format),
    lens,
    offset,
    limit,
    join === null ? null : { join, filter },
  )
}

/** The start of a file, and a line saying how much of it is left out. */
function head(file: string, bytes: number): string {
  const size = fs.statSync(file).size
  if (size <= bytes) return fs.readFileSync(file, 'utf8')
  const fd = fs.openSync(file, 'r')
  try {
    const buf = Buffer.alloc(bytes)
    fs.readSync(fd, buf, 0, bytes, 0)
    return `${buf.toString('utf8')}\n… the last ${(size - bytes).toLocaleString('en-US')} bytes are not shown\n`
  } finally {
    fs.closeSync(fd)
  }
}

function inputText(options: ServeOptions, q: URLSearchParams): string {
  const { take } = takeOf(options, q.get('take'))
  const name = q.get('input') ?? ''
  const file = take.inputs.find((e) => e.name === name)
  const full = pathIn(path.join(takeDir(options, take), FILES.inputs), name)
  if (file === undefined || full === null) throw new Refused(404, `no input ${name}`)
  if (!file.text) throw new Refused(400, `${name} is not text`)
  return head(full, INPUT_HEAD)
}

function output(options: ServeOptions, q: URLSearchParams): string {
  const { take } = takeOf(options, q.get('take'))
  const run = q.get('run') ?? ''
  const stream = q.get('stream') === 'stderr' ? FILES.stderr : FILES.stdout
  if (!take.runs.some((r) => String(r.n) === run)) throw new Refused(404, `no run ${run}`)
  const file = path.join(options.dir, take.phase, take.id, FILES.runs, run, stream)
  if (!fs.existsSync(file)) return ''
  const size = fs.statSync(file).size
  if (size <= OUTPUT_TAIL) return fs.readFileSync(file, 'utf8')
  const fd = fs.openSync(file, 'r')
  try {
    const buf = Buffer.alloc(OUTPUT_TAIL)
    fs.readSync(fd, buf, 0, OUTPUT_TAIL, size - OUTPUT_TAIL)
    return `… the first ${(size - OUTPUT_TAIL).toLocaleString('en-US')} bytes are not shown\n${buf.toString('utf8')}`
  } finally {
    fs.closeSync(fd)
  }
}

function asset(options: ServeOptions, file: string): string {
  const full = path.join(options.pageDir, file)
  if (!fs.existsSync(full))
    throw new Refused(500, `${full} is missing: run \`pnpm bundle\` in packages/stillroom`)
  return fs.readFileSync(full, 'utf8')
}

type Answer = { readonly type: string; readonly body: string }

const JSON_TYPE = 'application/json; charset=utf-8'

function answer(options: ServeOptions, url: URL): Answer {
  switch (url.pathname) {
    case '/':
      return { type: 'text/html; charset=utf-8', body: shell(options.name) }
    case '/page.js':
      return { type: 'text/javascript; charset=utf-8', body: asset(options, 'page.js') }
    case '/page.css':
      return { type: 'text/css; charset=utf-8', body: asset(options, 'page.css') }
    case '/api/experiment':
      if (!fs.existsSync(options.dir)) throw new Refused(404, `no experiment ${options.name}`)
      return {
        type: JSON_TYPE,
        body: JSON.stringify(loadExperiment(options.dir, options.name).view),
      }
    case '/api/rows':
      return { type: JSON_TYPE, body: JSON.stringify(rows(options, url.searchParams)) }
    case '/api/output':
      return { type: 'text/plain; charset=utf-8', body: output(options, url.searchParams) }
    case '/api/input':
      return { type: 'text/plain; charset=utf-8', body: inputText(options, url.searchParams) }
    default:
      throw new Refused(404, `nothing at ${url.pathname}`)
  }
}

export function createServer(options: ServeOptions): http.Server {
  return http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { allow: 'GET, HEAD', 'content-type': JSON_TYPE })
      res.end(
        JSON.stringify({ error: 'stillroom only reads: every change goes through the agent' }),
      )
      return
    }
    try {
      const { type, body } = answer(options, new URL(req.url ?? '/', 'http://localhost'))
      // Read fresh on every request, so nothing may be kept between them.
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' })
      res.end(req.method === 'HEAD' ? undefined : body)
    } catch (err) {
      const status = err instanceof Refused ? err.status : 500
      res.writeHead(status, { 'content-type': JSON_TYPE })
      res.end(JSON.stringify({ error: messageOf(err) }))
    }
  })
}
