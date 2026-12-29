import fs from 'node:fs'
import path from 'node:path'
import { formatOf, isText, pathIn, type Listed } from '../exhibit/files.ts'
import { FILES, TAKE_OWN, type FilesEntry, type RangeEntry } from './format.ts'
import { rangeHash } from './hash.ts'
import type { Range, TakeFile } from './model.ts'
import { CALL_LOG_COLUMNS, exhibitOf, type Pipeline } from './pipeline.ts'

/*
 * A take's own files, as Method reads them, and what `files.yaml` says about each.
 *
 * The take's own files are what it is made of: `pipeline.yaml`, its scripts and request
 * files, any other code, and every file in `inputs/`. They are ordered for reading:
 * `pipeline.yaml`, then each file of code in the order its steps run, an input placed just
 * before the first file that reads it, and inputs nothing reads last. Which file reads an
 * input is declared rather than found by searching the code's text: the page draws only what
 * was filed, and `check` can hold a declared reader to a file that is there.
 *
 * A range's lines are read from the file here, every time the take is read, and never stored:
 * a note that pasted its code would go on quoting code the take no longer has. A range carries
 * a hash of the lines it was written against, because a line range keeps pointing at lines
 * 13-14 whatever moves into them. The hash is the agent's to write, from what `check` prints:
 * nothing here writes to a file the agent owns.
 */

/** What a take holds that is not its code or inputs: stillroom's, or about the take. */
const NOT_OWN: ReadonlySet<string> = new Set([
  ...TAKE_OWN,
  FILES.lenses,
  FILES.gold,
  FILES.overview,
  FILES.files,
  FILES.retiredHow,
  FILES.retiredInputNotes,
])

/** Left out at every depth, as the code hash leaves them out: hidden files and Python's cache. */
const SKIPPED = (name: string): boolean => name.startsWith('.') || name === '__pycache__'

export interface MethodProblem {
  readonly level: 'error' | 'warning'
  /** The key in `files.yaml` it is about. */
  readonly key: string
  readonly message: string
}

/** A note and column sentences on an exhibit, by its name under `exhibits/`. */
export interface ExhibitWords {
  readonly note: string | null
  readonly columns: Readonly<Record<string, string>>
}

export interface Method {
  readonly files: readonly TakeFile[]
  readonly exhibits: Readonly<Record<string, ExhibitWords>>
  readonly problems: readonly MethodProblem[]
}

type Own = Omit<TakeFile, 'note' | 'readBy' | 'ranges'>

/** Every file of the take's own, by its path in the take. */
function ownFiles(takeDir: string): Own[] {
  const out: Own[] = []
  const walk = (rel: string): void => {
    const entries = fs
      .readdirSync(path.join(takeDir, rel), { withFileTypes: true })
      .filter((e) => !SKIPPED(e.name) && !(rel === '' && NOT_OWN.has(e.name)))
      .toSorted((a, b) => a.name.localeCompare(b.name))
    for (const e of entries) {
      const name = rel === '' ? e.name : `${rel}/${e.name}`
      const full = path.join(takeDir, name)
      if (e.isDirectory()) walk(name)
      else if (e.isFile()) {
        out.push({
          path: name,
          kind: name.startsWith(`${FILES.inputs}/`) ? 'input' : 'code',
          size: fs.statSync(full).size,
          format: formatOf(name),
          text: isText(full),
          leftOut: false,
        })
      }
    }
  }
  if (fs.existsSync(takeDir)) walk('')
  return out
}

/** A file of the take's own that is not here to read, as Method lists it. */
function absentFile({ name, size, format }: Listed): Own[] {
  if (NOT_OWN.has(name.split('/')[0] ?? '')) return []
  const kind = name.startsWith(`${FILES.inputs}/`) ? 'input' : 'code'
  return [{ path: name, kind, size, format, text: false, leftOut: true }]
}

/**
 * The files of the take a step runs: a call step's request file, and every path a script or
 * map command names under `$STILLROOM_TAKE`, in the order it names them.
 */
export function stepFiles(pipeline: Pipeline): string[][] {
  return pipeline.steps.map((step) => {
    if (step.kind === 'call') return [path.posix.normalize(step.file)]
    return [...step.command.matchAll(/\$\{?STILLROOM_TAKE\}?\/([^\s'"`;|&)]+)/g)].map((m) =>
      path.posix.normalize(m[1] ?? ''),
    )
  })
}

/** A range's `lines`: one line, or `<from>-<to>`. */
function spanOf(lines: number | string): { from: number; to: number } {
  if (typeof lines === 'number') return { from: lines, to: lines }
  const [from = 0, to = from] = lines.split('-').map(Number)
  return { from, to }
}

/** A file's lines as an editor numbers them: a final newline ends the last line, not a new one. */
export function linesOf(text: string): string[] {
  const lines = text.split('\n')
  if (lines.at(-1) === '') lines.pop()
  return lines
}

type Say = (level: MethodProblem['level'], message: string) => void

/** A file's ranges with their lines now, every problem with them said. */
function rangesOf(takeDir: string, file: Own, ranges: readonly RangeEntry[], say: Say): Range[] {
  const full = pathIn(takeDir, file.path)
  const lines = full === null ? [] : linesOf(fs.readFileSync(full, 'utf8'))
  let last = 0
  return ranges.map((r, i) => {
    const at = `ranges.${i}`
    const { from, to } = spanOf(r.lines)
    if (from < 1 || to < from) say('error', `${at}: lines ${r.lines} run backwards or from 0`)
    else if (to > lines.length)
      say('error', `${at}: lines ${r.lines}, but ${file.path} has ${lines.length}`)
    else if (from <= last)
      say('error', `${at}: lines ${r.lines} overlap or come before the range above`)
    else hashed(at, r, rangeHash(lines.slice(from - 1, to)), file.path, say)
    if (r.pseudo !== undefined) pseudoOf(at, r.pseudo, file, say)
    last = Math.max(last, to)
    return {
      from,
      to,
      says: r.says ?? null,
      pseudo: r.pseudo ?? null,
      lines: lines.slice(from - 1, to),
    }
  })
}

/**
 * What would make a range's pseudo draw as something other than what was meant. The page
 * colours it by indentation alone (the kit's `pseudo.ts`), so a tab or a fence inside it
 * changes which lines read as rules; and it stands for code, which an input is not.
 */
function pseudoOf(at: string, pseudo: string, file: Own, say: Say): void {
  if (file.kind === 'input') {
    say(
      'warning',
      `${at}: pseudo stands for code, and ${file.path} is an input; say what its lines hold in says`,
    )
  }
  if (/^\s*(?:```|~~~)/m.test(pseudo)) {
    say('error', `${at}: pseudo is the notation alone; drop the fence around it`)
  }
  if (/^ *\t/m.test(pseudo)) {
    say(
      'warning',
      `${at}: pseudo is indented with tabs; indent two spaces a level, or its rules lines read wrong`,
    )
  }
}

/** A range's hash against its lines now: missing, or no longer what they hash to. */
function hashed(
  at: string,
  r: {
    readonly lines: number | string
    readonly hash?: string | undefined
    readonly pseudo?: string | undefined
  },
  now: string,
  file: string,
  say: Say,
): void {
  const span = typeof r.lines === 'number' ? `line ${r.lines}` : `lines ${r.lines}`
  if (r.hash === undefined) {
    say(
      'warning',
      `${at}: no hash on ${span}, so nothing notices when ${file} changes there; add hash: "${now}"`,
    )
  } else if (r.hash !== now) {
    // Its pseudo was written against the old lines too, and is as stale as they are.
    const words = r.pseudo === undefined ? '' : ', make its pseudo say what they do now'
    say(
      'warning',
      `${at}: ${span} of ${file} changed after the range was written: point it at the lines it means${words}, then write hash: "${now}"`,
    )
  }
}

/**
 * Files in reading order: `pipeline.yaml`, then code in pipeline order with each input before
 * the first file that reads it, then the inputs nothing reads.
 */
function ordered(
  own: readonly Own[],
  steps: readonly string[],
  readers: ReadonlyMap<string, readonly string[]>,
): Own[] {
  const code = own.filter((f) => f.kind === 'code')
  const rank = (p: string): number => {
    if (p === FILES.pipeline) return -1
    const i = steps.indexOf(p)
    return i === -1 ? steps.length : i
  }
  const codeOrder = code.toSorted((a, b) => rank(a.path) - rank(b.path))
  const at = (p: string): number => codeOrder.findIndex((c) => c.path === p)
  const firstReader = (input: string): number => {
    const places = (readers.get(input) ?? []).map(at).filter((i) => i !== -1)
    return places.length === 0 ? -1 : Math.min(...places)
  }
  const inputs = own.filter((f) => f.kind === 'input')
  const out: Own[] = []
  for (const [i, c] of codeOrder.entries()) {
    out.push(...inputs.filter((f) => firstReader(f.path) === i), c)
  }
  out.push(...inputs.filter((f) => firstReader(f.path) === -1))
  return out
}

/** What `files.yaml` says about the take, read entry by entry against what the take holds. */
class Describer {
  readonly problems: MethodProblem[] = []
  /** Who reads each input: the steps whose `reads` name it in the pipeline, and `read-by`. */
  readonly readers = new Map<string, string[]>()
  readonly exhibits: Record<string, ExhibitWords> = {}
  readonly described = new Map<string, { note: string | null; ranges: Range[] }>()
  readonly takeDir: string
  readonly own: readonly Own[]
  readonly callLogs: ReadonlySet<string>

  constructor(takeDir: string, own: readonly Own[], callLogs: ReadonlySet<string>) {
    this.takeDir = takeDir
    this.own = own
    this.callLogs = callLogs
  }

  reads(input: string, by: readonly string[]): void {
    this.readers.set(input, [...new Set([...(this.readers.get(input) ?? []), ...by])])
  }

  isOwn(file: string): boolean {
    return this.own.some((f) => f.path === file)
  }

  /** One entry, keyed by a path in the take: an exhibit's, or a file of the take's own. */
  entry(key: string, entry: FilesEntry, exhibits: readonly string[], ran: boolean): void {
    const say: Say = (level, message) => {
      this.problems.push({ level, key, message })
    }
    const file = path.posix.normalize(key)
    const exhibit = file.startsWith(`${FILES.exhibits}/`)
      ? file.slice(FILES.exhibits.length + 1)
      : null
    if (pathIn(this.takeDir, file) === null) {
      say('error', 'outside the take; files.yaml describes the take’s own files')
      return
    }
    if (exhibit === null && !this.isOwn(file)) {
      say(
        'warning',
        NOT_OWN.has(file.split('/')[0] ?? '')
          ? `stillroom's own file; nothing draws a note on it`
          : 'no such file in the take',
      )
      return
    }
    if (exhibit !== null && ran && !exhibits.includes(exhibit)) {
      say('warning', 'the latest run filed no such exhibit')
    }
    if (entry['read-by'] !== undefined) this.readBy(file, entry['read-by'], say)
    if (entry.columns !== undefined) this.columns(exhibit, entry.columns, say)
    const ranges = entry.ranges === undefined ? [] : this.ranges(exhibit, file, entry.ranges, say)
    if (exhibit === null) this.described.set(file, { note: entry.note ?? null, ranges })
    else this.exhibits[exhibit] = { note: entry.note ?? null, columns: entry.columns ?? {} }
  }

  readBy(file: string, by: readonly string[], say: Say): void {
    if (!file.startsWith(`${FILES.inputs}/`)) {
      say('error', `read-by: only a file under ${FILES.inputs}/ is read by the take's code`)
      return
    }
    const readers = by.map((b) => path.posix.normalize(b))
    for (const [i, reader] of readers.entries()) {
      if (!this.isOwn(reader) || reader.startsWith(`${FILES.inputs}/`)) {
        say('warning', `read-by: no file of code ${by[i] ?? reader} in the take`)
      }
    }
    this.reads(file, readers)
  }

  columns(exhibit: string | null, columns: Readonly<Record<string, string>>, say: Say): void {
    if (exhibit === null) {
      say('error', `columns: only an exhibit under ${FILES.exhibits}/ has columns to describe`)
      return
    }
    const theirs = this.callLogs.has(exhibit)
      ? Object.keys(columns).filter((c) => c in CALL_LOG_COLUMNS)
      : []
    if (theirs.length > 0) {
      say(
        'warning',
        `columns: ${theirs.join(', ')} is a call log column, which stillroom describes itself`,
      )
    }
  }

  ranges(exhibit: string | null, file: string, ranges: readonly RangeEntry[], say: Say): Range[] {
    const drawn = exhibit === null ? this.own.find((f) => f.path === file) : undefined
    if (drawn === undefined) {
      say('error', `ranges: only the take's code and inputs have ranges drawn`)
      return []
    }
    if (drawn.leftOut) return []
    if (!drawn.text) {
      say('error', `ranges: ${file} is not text`)
      return []
    }
    return rangesOf(this.takeDir, drawn, ranges, say)
  }
}

/**
 * The take's files with what `files.yaml` says about each, the notes and column sentences on
 * its exhibits, and every problem with `files.yaml`. `entries` is `files.yaml` as parsed, or
 * empty when there is none. `ran` is whether the take has run, and `absent` what the record this
 * copy came from went without, by path in the take.
 */
export function readMethod(
  takeDir: string,
  pipeline: Pipeline | null,
  entries: Readonly<Record<string, FilesEntry>>,
  exhibits: readonly string[],
  { ran, absent }: { ran: boolean; absent: readonly Listed[] },
): Method {
  const own = [...ownFiles(takeDir), ...absent.flatMap(absentFile)]
  const perStep = pipeline === null ? [] : stepFiles(pipeline)
  const steps = pipeline?.steps ?? []
  const callLogs = new Set(steps.flatMap((s) => (s.kind === 'call' ? [exhibitOf(s.writes)] : [])))
  const d = new Describer(takeDir, own, callLogs)
  for (const input of pipeline?.inputs ?? []) {
    if (input.source.kind !== 'local') continue
    const by = steps.flatMap((s, i) => (s.reads.includes(input.name) ? (perStep[i] ?? []) : []))
    d.reads(`${FILES.inputs}/${input.source.file}`, by)
  }
  for (const [key, entry] of Object.entries(entries)) d.entry(key, entry, exhibits, ran)

  // A call log's own columns are described by stillroom, beside the agent's on kept columns.
  for (const log of callLogs) {
    const theirs = d.exhibits[log]
    d.exhibits[log] = {
      note: theirs?.note ?? null,
      columns: { ...theirs?.columns, ...CALL_LOG_COLUMNS },
    }
  }

  const reading = ordered(own, [...new Set(perStep.flat())], d.readers)
  const place = (p: string): number => reading.findIndex((f) => f.path === p)
  const files = reading.map((f): TakeFile => {
    const words = d.described.get(f.path)
    const by = f.kind === 'input' ? (d.readers.get(f.path) ?? []) : []
    return {
      path: f.path,
      kind: f.kind,
      size: f.size,
      format: f.format,
      text: f.text,
      leftOut: f.leftOut,
      note: words?.note ?? null,
      readBy: by.filter((p) => place(p) !== -1).toSorted((a, b) => place(a) - place(b)),
      ranges: words?.ranges ?? [],
    }
  })
  return { files, exhibits: d.exhibits, problems: d.problems }
}
