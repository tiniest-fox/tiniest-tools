import fs from 'node:fs'
import path from 'node:path'
import { spreadOf } from '../exhibit/profile.ts'
import { recordsOf, type Row } from '../exhibit/table.ts'
import { FILES, runFile, type RunFile, type StepRecord } from '../experiment/format.ts'
import { hashFile } from '../experiment/hash.ts'
import type {
  CallSummary,
  LineKind,
  LogLine,
  RunLog,
  Segment,
  Spread,
} from '../experiment/model.ts'
import { exhibitOf, readPipeline } from '../experiment/pipeline.ts'
import { lookup } from '../experiment/request.ts'

/*
 * A run's output cut into one segment per step, in the order the steps ran. `run` writes each
 * line a step's command sends to stderr behind `<table>: `, and writes one line per step to
 * stdout that starts with the step's table name, so both cut cleanly; a line that names no
 * step, such as one from loading the pipeline, goes in a segment of its own, first.
 *
 * A call step's lines are never sent. stillroom wrote them itself, one per retry, and the
 * person chose to read a call step through its call log instead: its summary stands in for
 * them, and nothing else on the page shows them. The summary is drawn only on the run that
 * made the call log the take holds now, because a take keeps one table per step, and an
 * earlier run's calls were not kept.
 *
 * A script step whose table is a recorded call log is drawn the same way, so a reader compares
 * it with a sent one directly. Its lines are the agent's script's, so they are sent whenever
 * there are no blocks to stand for them, as on a run that failed.
 */

/** The most of a stream the page is sent: its end, which is where a failure is. */
export const OUTPUT_TAIL = 1 << 20

/** The end of a file, and how many bytes before it were left off. */
export function tailOf(file: string, bytes = OUTPUT_TAIL): { text: string; cut: number | null } {
  if (!fs.existsSync(file)) return { text: '', cut: null }
  const size = fs.statSync(file).size
  if (size <= bytes) return { text: fs.readFileSync(file, 'utf8'), cut: null }
  const fd = fs.openSync(file, 'r')
  try {
    const buf = Buffer.alloc(bytes)
    fs.readSync(fd, buf, 0, bytes, size - bytes)
    return { text: buf.toString('utf8'), cut: size - bytes }
  } finally {
    fs.closeSync(fd)
  }
}

/** What a line of output is: a stack frame, an error, a warning, or plain. */
export function kindOf(text: string): LineKind {
  const t = text.trim()
  if (t === '') return 'blank'
  if (/^at .*node:internal|^at async node:|^Node\.js v/.test(t)) return 'internal'
  if (t.startsWith('at ') || /^File ".*", line \d+/.test(t)) return 'frame'
  if (/^\^+$/.test(t)) return 'caret'
  if (t.startsWith('file://')) return 'where'
  if (/\b\w*(Error|Exception)\b:/.test(t) || t.startsWith('Traceback ')) return 'error'
  if (/^warning\b/i.test(t) || /\bWarning:/.test(t)) return 'warning'
  return 'plain'
}

/** A stream's lines; when its start was cut, the first line is only part of one and is dropped. */
function linesOf(text: string, cut: boolean): string[] {
  const lines = text.split('\n')
  if (lines.at(-1) === '') lines.pop()
  if (cut) lines.shift()
  return lines
}

/** Each line of both streams under the step that wrote it, `null` for none. */
function byStep(
  stderr: readonly string[],
  stdout: readonly string[],
  steps: readonly string[],
): Map<string | null, LogLine[]> {
  const by = new Map<string | null, LogLine[]>()
  const put = (step: string | null, line: LogLine): void => {
    by.set(step, [...(by.get(step) ?? []), line])
  }
  for (const [i, line] of stderr.entries()) {
    const m = /^([^:\s]+): ?(.*)$/.exec(line)
    const step = m !== null && steps.includes(m[1] ?? '') ? (m[1] ?? null) : null
    const text = step === null ? line : (m?.[2] ?? '')
    put(step, { stream: 'stderr', n: i + 1, text, kind: kindOf(text) })
  }
  for (const [i, line] of stdout.entries()) {
    // The runner pads each step's name to the longest; the longest name of several that
    // start a line is the step, so `calls` is never read as `call`.
    const step =
      steps
        .filter((s) => line === s || line.startsWith(`${s} `))
        .toSorted((a, b) => b.length - a.length)[0] ?? null
    put(step, { stream: 'stdout', n: i + 1, text: line, kind: kindOf(line) })
  }
  return by
}

const numbers = (rows: readonly Row[], read: (r: Row) => unknown): number[] =>
  rows.flatMap((r) => {
    const v = read(r)
    return typeof v === 'number' && Number.isFinite(v) ? [v] : []
  })

/**
 * Token counts over a call log: its own column, or, for a log written before the column was,
 * read from each response where the request file says the count is.
 */
function tokens(rows: readonly Row[], column: string, at: string | null): Spread | null {
  if (rows.some((r) => column in r)) return spreadOf(numbers(rows, (r) => r[column]))
  if (at === null) return null
  return spreadOf(numbers(rows, (r) => lookup(r['response'], at)))
}

/** What a call log says about its calls. */
export function callSummaryOf(
  rows: readonly Row[],
  paths: { readonly in: string | null; readonly out: string | null } | null,
): CallSummary {
  const status: Record<string, number> = {}
  for (const r of rows) {
    const s = r['status']
    if (typeof s === 'number' || typeof s === 'string')
      status[String(s)] = (status[String(s)] ?? 0) + 1
  }
  const counted = rows.some((r) => 'attempts' in r)
  const retried = rows.flatMap((r) => {
    const attempts = r['attempts']
    const from = r['_from']
    return typeof attempts === 'number' && attempts > 1 && typeof from === 'number' ? [from] : []
  })
  // Time over the calls sent: a cached line's `ms` is the original call's, not this run's. A
  // recorded log may say nothing of the cache, so a line not marked cached counts as sent.
  const sent = rows.filter((r) => r['cached'] !== true && !('_error' in r))
  const times = numbers(sent, (r) => r['ms'])
  return {
    calls: rows.length,
    cached: rows.filter((r) => r['cached'] === true).length,
    errors: rows.filter((r) => '_error' in r).length,
    status,
    retried: counted ? retried : null,
    ms: spreadOf(times),
    msEmpty: sent.length - times.length,
    tokensIn: tokens(rows, 'tokens_in', paths?.in ?? null),
    tokensOut: tokens(rows, 'tokens_out', paths?.out ?? null),
  }
}

/** A call step's summary, when this run made the call log the take holds now. */
function callsOf(takeDir: string, n: number, step: StepRecord): CallSummary | null {
  const log = step.kind === 'call' || step.recorded === true
  if (!log || step.made !== n || step.output === null) return null
  const file = path.join(takeDir, FILES.exhibits, exhibitOf(step.writes))
  if (!fs.existsSync(file) || hashFile(file) !== step.output) return null
  const request = readPipeline(takeDir)?.pipeline?.steps.find(
    (s) => s.kind === 'call' && s.writes === step.writes,
  )
  const paths = request?.kind === 'call' ? request.request.tokens : null
  return callSummaryOf(recordsOf(file, 'jsonl').rows, paths)
}

function recordOf(file: string): RunFile | null {
  if (!fs.existsSync(file)) return null
  try {
    const parsed = runFile.safeParse(JSON.parse(fs.readFileSync(file, 'utf8')))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

function segmentOf(
  { takeDir, n, absent }: { takeDir: string; n: number; absent: readonly string[] },
  s: StepRecord,
  lines: LogLine[],
): Segment {
  const calls = callsOf(takeDir, n, s)
  return {
    step: s.writes,
    kind: s.kind,
    recorded: s.recorded === true,
    outcome: s.outcome,
    made: s.made,
    rows: s.rows,
    of: s.of ?? null,
    errors: s.errors,
    reads: Object.keys(s.inputs),
    error: s.error ?? null,
    lines: s.kind === 'call' || calls !== null ? [] : lines,
    calls,
    leftOut:
      calls === null &&
      (s.kind === 'call' || s.recorded === true) &&
      s.made === n &&
      absent.includes(`${FILES.exhibits}/${exhibitOf(s.writes)}`),
  }
}

/** A run of a take, `takeDir`, as segments. `absent` is the take's `leftOut`. */
export function runLogOf(takeDir: string, n: number, absent: readonly string[] = []): RunLog {
  const runDir = path.join(takeDir, FILES.runs, String(n))
  const steps = recordOf(path.join(runDir, FILES.run))?.steps ?? []
  const names = steps.map((s) => s.writes)
  const err = tailOf(path.join(runDir, FILES.stderr))
  const out = tailOf(path.join(runDir, FILES.stdout))
  const by = byStep(linesOf(err.text, err.cut !== null), linesOf(out.text, out.cut !== null), names)
  const none = by.get(null) ?? []
  const segments: Segment[] = steps.map((s) =>
    segmentOf({ takeDir, n, absent }, s, by.get(s.writes) ?? []),
  )
  const unowned: Segment = {
    step: null,
    kind: null,
    recorded: false,
    outcome: null,
    made: null,
    rows: null,
    of: null,
    errors: null,
    reads: [],
    error: null,
    lines: none,
    calls: null,
    leftOut: false,
  }
  return {
    run: n,
    segments: none.length > 0 ? [unowned, ...segments] : segments,
    cut: { stderr: err.cut, stdout: out.cut },
    leftOut: [FILES.stderr, FILES.stdout].filter((f) => absent.includes(`${FILES.runs}/${n}/${f}`)),
  }
}
