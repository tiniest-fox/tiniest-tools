import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { messageOf } from '@tiniestfox/kit/errors'
import { exhibitPath } from '../exhibit/files.ts'
import { rowsOf } from '../exhibit/lens.ts'
import { tableOf } from '../exhibit/table.ts'
import { FILES, NAME } from '../experiment/format.ts'
import { loadExperiment } from '../experiment/load.ts'
import type { TakeView } from '../experiment/model.ts'

/*
 * What `open` serves: the page, and the experiment it draws, read from the folder on every
 * request, so reloading shows the latest run. **Every route only reads.** The page is
 * read-only for the person, and every change goes through the agent; a server that took a
 * write would be a second way in. Anything but GET and HEAD is refused.
 *
 * Rows go out in batches through a lens applied here, over the whole file, so a lens counts
 * every row and the page never holds a 42 MB file.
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

function takeOf(options: ServeOptions, address: string | null): TakeView {
  const [phase = '', take = '', ...rest] = (address ?? '').split('/')
  if (rest.length > 0 || !NAME.test(phase) || !NAME.test(take))
    throw new Refused(400, 'take is <phase>/<take>')
  const found = loadExperiment(options.dir, options.name)
    .view.phases.find((p) => p.id === phase)
    ?.takes.find((t) => t.id === take)
  if (found === undefined) throw new Refused(404, `no take ${address ?? ''}`)
  return found
}

function count(value: string | null, fallback: number, max: number): number {
  if (value === null) return fallback
  const n = Number(value)
  if (!Number.isInteger(n) || n < 0) throw new Refused(400, `not a count: ${value}`)
  return Math.min(n, max)
}

function rows(options: ServeOptions, q: URLSearchParams): unknown {
  const take = takeOf(options, q.get('take'))
  const name = q.get('exhibit') ?? ''
  const file = take.exhibits.find((e) => e.name === name)
  const full = exhibitPath(path.join(options.dir, take.phase, take.id, FILES.exhibits), name)
  if (file === undefined || full === null) throw new Refused(404, `no exhibit ${name}`)
  if (file.format === null) throw new Refused(400, `${name} is not CSV or JSONL`)
  const lensId = q.get('lens')
  const lens =
    lensId === null || lensId === ''
      ? null
      : (take.lenses[name]?.find((l) => l.id === lensId) ?? null)
  if (lensId !== null && lensId !== '' && lens === null) throw new Refused(404, `no lens ${lensId}`)
  const offset = count(q.get('offset'), 0, Number.MAX_SAFE_INTEGER)
  return rowsOf(tableOf(full, file.format), lens, offset, count(q.get('limit'), BATCH, MAX_BATCH))
}

function output(options: ServeOptions, q: URLSearchParams): string {
  const take = takeOf(options, q.get('take'))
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
