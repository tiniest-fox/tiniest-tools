import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { messageOf } from '@tiniestfox/kit/errors'
import { StoreError } from '@tiniestfox/kit/publish/private-store'
import { faviconLink } from '@tiniestfox/kit/ui/favicon'
import { pathIn } from '../exhibit/files.ts'
import { countsOf } from '../exhibit/counts.ts'
import { goldSetOf } from '../exhibit/gold.ts'
import { rowsOf, type Join } from '../exhibit/lens.ts'
import { profilesOf } from '../exhibit/profile.ts'
import { tableOf } from '../exhibit/table.ts'
import { FILES, NAME } from '../experiment/format.ts'
import { leftOutSays } from '../experiment/leftout.ts'
import { loadExperiment } from '../experiment/load.ts'
import { foldersIn } from '../experiment/place.ts'
import {
  GOLD_FILTERS,
  SNIPPET_MAX,
  type Counts,
  type ExperimentPage,
  type ExperimentView,
  type GoldFilter,
  type PastCopy,
  type TakeFile,
  type TakeView,
} from '../experiment/model.ts'
import { FAVICON } from '../page/config.ts'
import { isStamp, NO_ARCHIVE, PAST, type ArchiveDesk } from './archive.ts'
import { resolveCards } from './cards.ts'
import { changesOf, fileDiffOf } from './changes.ts'
import { fencesOf } from './fences.ts'
import { snippetOf } from './snippet.ts'
import { highlightedOf } from './file.ts'
import { runLogOf, tailOf } from './log.ts'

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
 *
 * What the page would otherwise work out from rows it does not hold is worked out here too:
 * each column's profile over every row, how many rows each exhibit and lens holds, a file of
 * the take as runs of syntax, what changed in the take's files since another take, and a
 * run's output cut into its steps; and an Overview's or Results' cards, each number on them
 * worked out over every row.
 *
 * `createIndexServer` serves every experiment under `.experiments/` from one port: an index
 * at `/`, and each experiment's page and routes under `/<name>/`, answered exactly as a
 * server of that experiment alone answers them. The page reads its routes by relative
 * address, so one bundle works at either depth.
 *
 * Under the index, `/api/archive` says what the archive holds, apart from the experiments here
 * so that listing them never waits on a network, and `/~archive/<name>/<time>/` is one record's page:
 * the same routes over a copy fetched into a hidden cache. No experiment's name starts with `~`.
 */

export interface ServeOptions {
  /** The experiment's folder. */
  readonly dir: string
  readonly name: string
  /** Where the bundled `page.js` and `page.css` are. */
  readonly pageDir: string
  /** Set when the folder is a record's copy; not given for an experiment here. */
  readonly past?: PastCopy
}

/** What the index server serves: every experiment in one folder. */
export interface IndexOptions {
  /** The folder holding the experiments, `.experiments/`. */
  readonly dir: string
  readonly pageDir: string
  /** The repository's archive; not given, the index says there is none. */
  readonly archive?: ArchiveDesk
}

/** Which screen the shell boots, and whether an index stands above it to go back to. */
type Shell = { readonly view: 'experiment'; readonly indexed: boolean } | { readonly view: 'index' }

const BATCH = 200
const MAX_BATCH = 2000
/** The most of an input the page is sent as text: its start, which is where its shape is. */
const INPUT_HEAD = 1 << 20

class Refused extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function shell(name: string, boot: Shell): string {
  const title = name.replaceAll(/[<>&"]/g, '')
  const data =
    boot.view === 'index' ? ' data-view="index"' : boot.indexed ? ' data-indexed="true"' : ''
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · stillroom</title>
${faviconLink(FAVICON)}
<link rel="stylesheet" href="/page.css">
</head>
<body class="tf-root">
<div id="root"${data}></div>
<script src="/page.js"></script>
</body>
</html>
`
}

function takeOf(
  options: ServeOptions,
  address: string | null,
): { x: ExperimentView; take: TakeView } {
  const [stage = '', take = '', ...rest] = (address ?? '').split('/')
  if (rest.length > 0 || !NAME.test(stage) || !NAME.test(take))
    throw new Refused(400, 'take is <stage>/<take>')
  const x = loadExperiment(options.dir, options.name).view
  const found = x.stages.find((p) => p.id === stage)?.takes.find((t) => t.id === take)
  if (found === undefined) throw new Refused(404, `no take ${address ?? ''}`)
  return { x, take: found }
}

const takeDir = (options: ServeOptions, take: TakeView): string =>
  path.join(options.dir, take.stage, take.id)

/** A file of the take's own, by its path in the take. */
function ownFile(
  options: ServeOptions,
  take: TakeView,
  rel: string,
): { file: TakeFile; full: string } {
  const file = take.files.find((f) => f.path === rel)
  const full = pathIn(takeDir(options, take), rel)
  if (file === undefined || full === null) throw new Refused(404, `no file ${rel} in the take`)
  if (file.leftOut) throw new Refused(410, leftOutSays(rel))
  return { file, full }
}

/** An input, by its path under `inputs/`. */
const inputOf = (options: ServeOptions, take: TakeView, name: string) =>
  ownFile(options, take, `${FILES.inputs}/${name}`)

/** A table of the take, an exhibit or an input, as `exhibit` or `input` names it. */
function tableFile(
  options: ServeOptions,
  take: TakeView,
  q: URLSearchParams,
): { name: string; full: string; format: NonNullable<TakeFile['format']> } {
  const input = q.get('input')
  if (input !== null) {
    const { file, full } = inputOf(options, take, input)
    if (file.format === null) throw new Refused(400, `${input} is not CSV or JSONL`)
    return { name: input, full, format: file.format }
  }
  const name = q.get('exhibit') ?? ''
  const file = take.exhibits.find((e) => e.name === name)
  const full = pathIn(path.join(takeDir(options, take), FILES.exhibits), name)
  if (file === undefined || full === null) throw new Refused(404, `no exhibit ${name}`)
  if (file.leftOut) throw new Refused(410, leftOutSays(name))
  if (file.format === null) throw new Refused(400, `${name} is not CSV or JSONL`)
  return { name, full, format: file.format }
}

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
      : x.stages.flatMap((p) => p.takes).find((t) => t.path === declared.gold)
  if (gold?.gold === null || gold === undefined) return null
  const file = gold.exhibits.find((e) => e.name === gold.gold?.files)
  const full = pathIn(path.join(takeDir(options, gold), FILES.exhibits), gold.gold.files)
  if (file === undefined || file.leftOut || file.format === null || full === null) return null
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
  const { name, full, format } = tableFile(options, take, q)
  if (q.get('input') !== null) return rowsOf(tableOf(full, format), null, offset, limit)
  const lensId = q.get('lens')
  const lens =
    lensId === null || lensId === ''
      ? null
      : (take.lenses[name]?.find((l) => l.id === lensId) ?? null)
  if (lensId !== null && lensId !== '' && lens === null) throw new Refused(404, `no lens ${lensId}`)
  const filter = goldFilterOf(q.get('gold'))
  const join = joinOf(options, x, take, name)
  if (filter !== null && join === null) throw new Refused(400, `${name} joins to no gold set`)
  const table = tableOf(full, format)
  // A table card's own columns, in place of the lens's: the rows it lets through are the same.
  const columns = q.getAll('column')
  const missing = columns.find((c) => !table.columns.includes(c))
  if (missing !== undefined) throw new Refused(404, `${name} has no column ${missing}`)
  const shown =
    columns.length === 0
      ? lens
      : {
          ...(lens ?? {
            id: '',
            name: '',
            description: null,
            question: null,
            where: [],
            sort: null,
          }),
          columns,
        }
  return rowsOf(table, shown, offset, limit, join === null ? null : { join, filter })
}

/** Each column of a table, over every row. */
function profile(options: ServeOptions, q: URLSearchParams): unknown {
  const { take } = takeOf(options, q.get('take'))
  const { full, format } = tableFile(options, take, q)
  return profilesOf(full, format)
}

/** Each table exhibit's rows, and each of its lenses' rows, over every row. */
function counts(options: ServeOptions, q: URLSearchParams): Counts {
  const { take } = takeOf(options, q.get('take'))
  const dir = path.join(takeDir(options, take), FILES.exhibits)
  return Object.fromEntries(
    take.exhibits.flatMap((e) => {
      const full = pathIn(dir, e.name)
      if (e.leftOut || e.format === null || full === null) return []
      return [[e.name, countsOf(full, e.format, take.lenses[e.name] ?? [])]]
    }),
  )
}

/** A text file of the take's own, as lines of syntax. */
function fileOf(options: ServeOptions, q: URLSearchParams): unknown {
  const { take } = takeOf(options, q.get('take'))
  const rel = q.get('file') ?? ''
  const { file, full } = ownFile(options, take, rel)
  if (!file.text) throw new Refused(400, `${rel} is not text`)
  return highlightedOf(full, rel)
}

/** Another take, by `<stage>/<take>`. */
function otherOf(x: ExperimentView, address: string | null): TakeView {
  const found = x.stages.flatMap((p) => p.takes).find((t) => t.path === address)
  if (found === undefined) throw new Refused(404, `no take ${address ?? ''}`)
  return found
}

function changes(options: ServeOptions, q: URLSearchParams): unknown {
  const { x, take } = takeOf(options, q.get('take'))
  return changesOf(options.dir, x, take)
}

function diff(options: ServeOptions, q: URLSearchParams): unknown {
  const { x, take } = takeOf(options, q.get('take'))
  const other = otherOf(x, q.get('since'))
  const file = q.get('file') ?? ''
  const known = [...take.files, ...other.files].some((f) => f.path === file)
  if (!known) throw new Refused(404, `neither take has a file ${file}`)
  return fileDiffOf(options.dir, take, other, file)
}

function runOf(take: TakeView, q: URLSearchParams): number {
  const run = q.get('run') ?? ''
  const found = take.runs.find((r) => String(r.n) === run)
  if (found === undefined) throw new Refused(404, `no run ${run}`)
  return found.n
}

function log(options: ServeOptions, q: URLSearchParams): unknown {
  const { take } = takeOf(options, q.get('take'))
  return runLogOf(takeDir(options, take), runOf(take, q), take.leftOut)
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
  const { file, full } = inputOf(options, take, name)
  if (!file.text) throw new Refused(400, `${name} is not text`)
  return head(full, INPUT_HEAD)
}

function output(options: ServeOptions, q: URLSearchParams): string {
  const { take } = takeOf(options, q.get('take'))
  const n = runOf(take, q)
  const stream = q.get('stream') === 'stderr' ? FILES.stderr : FILES.stdout
  if (take.leftOut.includes(`${FILES.runs}/${n}/${stream}`))
    throw new Refused(410, leftOutSays(stream))
  const { text, cut } = tailOf(path.join(takeDir(options, take), FILES.runs, String(n), stream))
  return cut === null
    ? text
    : `… the first ${cut.toLocaleString('en-US')} bytes are not shown\n${text}`
}

/** A take's Overview: its `overview.yaml`'s cards, every number worked out now. */
function overview(options: ServeOptions, q: URLSearchParams): unknown {
  const { take } = takeOf(options, q.get('take'))
  if (!take.overview) throw new Refused(404, `${take.path} has no ${FILES.overview}`)
  // Read again for the cards, which the page is not sent: only what they come to.
  const loaded = loadExperiment(options.dir, options.name)
  const cards = loaded.cards.overviews.get(take.path)
  if (cards === undefined)
    throw new Refused(422, `${take.path}/${FILES.overview} does not read; stillroom check says why`)
  return resolveCards(options.dir, loaded.view, cards, take.path).cards
}

/** The experiment's Results: `results.yaml`'s cards, `<stage>/kept` worked out now. */
function results(options: ServeOptions): unknown {
  const loaded = loadExperiment(options.dir, options.name)
  if (!loaded.view.results) return []
  const cards = loaded.cards.results
  if (cards === null)
    throw new Refused(422, `${FILES.results} does not read; stillroom check says why`)
  return resolveCards(options.dir, loaded.view, cards, null).cards
}

/**
 * The experiment, and the colour of every fence in its prose. The cards' texts are not part
 * of the view, but the page draws them in prose, so their fences are coloured here with the
 * rest rather than by each route that sends cards.
 */
function experiment(options: ServeOptions): ExperimentPage {
  if (!fs.existsSync(options.dir)) throw new Refused(404, `no experiment ${options.name}`)
  const { view, cards } = loadExperiment(options.dir, options.name)
  return {
    ...view,
    fences: fencesOf(view, [...cards.overviews.values()], cards.results),
    past: options.past ?? null,
  }
}

function asset(options: { readonly pageDir: string }, file: string): string {
  const full = path.join(options.pageDir, file)
  if (!fs.existsSync(full))
    throw new Refused(500, `${full} is missing: run \`pnpm bundle\` in packages/stillroom`)
  return fs.readFileSync(full, 'utf8')
}

type Answer = {
  readonly type: string
  readonly body: string
  /** Where to send the browser instead; the body is then only for a client that stays. */
  readonly location?: string
}

const JSON_TYPE = 'application/json; charset=utf-8'

function answer(options: ServeOptions, url: URL, indexed = false): Answer {
  switch (url.pathname) {
    case '/':
      return {
        type: 'text/html; charset=utf-8',
        body: shell(options.name, { view: 'experiment', indexed }),
      }
    case '/page.js':
      return { type: 'text/javascript; charset=utf-8', body: asset(options, 'page.js') }
    case '/page.css':
      return { type: 'text/css; charset=utf-8', body: asset(options, 'page.css') }
    case '/api/experiment':
      return { type: JSON_TYPE, body: JSON.stringify(experiment(options)) }
    case '/api/rows':
      return { type: JSON_TYPE, body: JSON.stringify(rows(options, url.searchParams)) }
    case '/api/output':
      return { type: 'text/plain; charset=utf-8', body: output(options, url.searchParams) }
    case '/api/input':
      return { type: 'text/plain; charset=utf-8', body: inputText(options, url.searchParams) }
    case '/api/profile':
      return { type: JSON_TYPE, body: JSON.stringify(profile(options, url.searchParams)) }
    case '/api/counts':
      return { type: JSON_TYPE, body: JSON.stringify(counts(options, url.searchParams)) }
    case '/api/file':
      return { type: JSON_TYPE, body: JSON.stringify(fileOf(options, url.searchParams)) }
    case '/api/changes':
      return { type: JSON_TYPE, body: JSON.stringify(changes(options, url.searchParams)) }
    case '/api/diff':
      return { type: JSON_TYPE, body: JSON.stringify(diff(options, url.searchParams)) }
    case '/api/snippet': {
      const text = url.searchParams.get('text') ?? ''
      if (text.length > SNIPPET_MAX)
        throw new Refused(413, `a snippet is ${SNIPPET_MAX} characters at most`)
      return { type: JSON_TYPE, body: JSON.stringify(snippetOf(text)) }
    }
    case '/api/overview':
      return { type: JSON_TYPE, body: JSON.stringify(overview(options, url.searchParams)) }
    case '/api/results':
      return { type: JSON_TYPE, body: JSON.stringify(results(options)) }
    case '/api/log':
      return { type: JSON_TYPE, body: JSON.stringify(log(options, url.searchParams)) }
    default:
      throw new Refused(404, `nothing at ${url.pathname}`)
  }
}

/** Every experiment in the folder, as the index lists them. */
const experimentsIn = (dir: string): ExperimentView[] =>
  foldersIn(dir).map((n) => loadExperiment(path.join(dir, n), n).view)

async function answerIndex(options: IndexOptions, url: URL): Promise<Answer> {
  switch (url.pathname) {
    case '/':
      return { type: 'text/html; charset=utf-8', body: shell('experiments', { view: 'index' }) }
    case '/page.js':
      return { type: 'text/javascript; charset=utf-8', body: asset(options, 'page.js') }
    case '/page.css':
      return { type: 'text/css; charset=utf-8', body: asset(options, 'page.css') }
    case '/api/experiments':
      return { type: JSON_TYPE, body: JSON.stringify(experimentsIn(options.dir)) }
    case '/api/archive':
      return {
        type: JSON_TYPE,
        body: JSON.stringify((await options.archive?.view()) ?? NO_ARCHIVE),
      }
  }
  const [, name = '', ...rest] = url.pathname.split('/')
  if (name === PAST) return answerPast(options, rest, url)
  if (!foldersIn(options.dir).includes(name)) throw new Refused(404, `no experiment ${name}`)
  // Without the slash the page's relative reads would resolve beside the experiment, at `/`.
  if (rest.length === 0) return { type: JSON_TYPE, body: '{}', location: `/${name}/${url.search}` }
  const inner = new URL(`/${rest.join('/')}${url.search}`, url)
  return answer({ dir: path.join(options.dir, name), name, pageDir: options.pageDir }, inner, true)
}

/** One record's page and routes. The page itself is sent before anything is fetched for it. */
async function answerPast(options: IndexOptions, at: string[], url: URL): Promise<Answer> {
  const [name = '', stamp = '', ...rest] = at
  if (options.archive === undefined || !NAME.test(name) || !isStamp(stamp))
    throw new Refused(404, `nothing at ${url.pathname}`)
  if (rest.length === 0)
    return { type: JSON_TYPE, body: '{}', location: `/${PAST}/${name}/${stamp}/${url.search}` }
  const { pageDir } = options
  const inner = new URL(`/${rest.join('/')}${url.search}`, url)
  if (inner.pathname === '/') return answer({ dir: '', name, pageDir }, inner, true)
  const found = await options.archive.past(name, stamp)
  if (found === null) throw new Refused(404, `${name}@${stamp} is not in this repository’s archive`)
  return answer({ dir: found.dir, name, pageDir, past: found.past }, inner, true)
}

/** Serves one experiment: its page at `/` and its routes under `/api/`. */
export const createServer = (options: ServeOptions): http.Server =>
  serving((url) => answer(options, url))

/** Serves every experiment in `.experiments/`, each under `/<name>/`, with an index at `/`. */
export const createIndexServer = (options: IndexOptions): http.Server =>
  serving((url) => answerIndex(options, url))

function serving(answering: (url: URL) => Answer | Promise<Answer>): http.Server {
  const respond = async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { allow: 'GET, HEAD', 'content-type': JSON_TYPE })
      res.end(
        JSON.stringify({ error: 'stillroom only reads: every change goes through the agent' }),
      )
      return
    }
    try {
      const { type, body, location } = await answering(new URL(req.url ?? '/', 'http://localhost'))
      // Read fresh on every request, so nothing may be kept between them.
      const headers = { 'content-type': type, 'cache-control': 'no-store' }
      res.writeHead(
        location === undefined ? 200 : 308,
        location === undefined ? headers : { ...headers, location },
      )
      res.end(req.method === 'HEAD' ? undefined : body)
    } catch (err) {
      const status = err instanceof Refused ? err.status : err instanceof StoreError ? 502 : 500
      res.writeHead(status, { 'content-type': JSON_TYPE })
      res.end(JSON.stringify({ error: messageOf(err) }))
    }
  }
  return http.createServer((req, res) => void respond(req, res))
}
