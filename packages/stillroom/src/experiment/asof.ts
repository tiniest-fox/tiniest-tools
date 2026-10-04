import { NAME } from './format.ts'
import type { TextMark } from './model.ts'

/*
 * `as-of`: what a piece of the agent's text was written against, and whether anything has
 * overtaken it since. A stamp is a take and one of its runs, `static/take-2 run 2`, readable
 * rather than a hash, because the mark has to say what overtook the text: "judge now keeps
 * take-5", "run 4 changed judgments.jsonl". The agent copies the current stamp from `check`,
 * the way it copies a range's hash, and nothing writes it for them.
 *
 * A run overtakes text only when the exhibits it left differ from the stamped run's, or when
 * it failed or did not finish, which leaves exhibits removed or half-written. A re-run that
 * changed nothing leaves the text alone: a mark that every reuse set off would stop meaning
 * anything. The exhibits are compared by the content hash each step recorded in `run.json`,
 * which a reused step carries forward, so a reuse compares equal to the run that made it.
 */

/** A take's run as `as-of` compares it: how it ended, and each exhibit's hash it left. */
export interface RunRecord {
  readonly n: number
  readonly ended: 'ok' | 'failed' | 'unfinished'
  /** By exhibit name; `null` for a run from before pipelines, which recorded none. */
  readonly outputs: ReadonlyMap<string, string> | null
}

/** One stamp: a take, `<phase>/<take>`, and its run; `null` for a take that has not run. */
export interface Stamp {
  readonly take: string
  readonly run: number | null
}

/** A stamp as `check` prints it and the agent pastes it. */
export const stampText = (s: Stamp): string => (s.run === null ? s.take : `${s.take} run ${s.run}`)

/** A list of stamps as YAML the agent can paste after `as-of: `. */
export function asOfText(stamps: readonly Stamp[], list: boolean): string {
  const each = stamps.map(stampText)
  return list ? `[${each.join(', ')}]` : (each[0] ?? '[]')
}

const STAMP = /^([^/\s]+)\/([^/\s]+)(?: run (\d+))?$/

function parsed(written: string): Stamp | null {
  const m = STAMP.exec(written.trim())
  if (m === null || !NAME.test(m[1] ?? '') || !NAME.test(m[2] ?? '')) return null
  return { take: `${m[1] ?? ''}/${m[2] ?? ''}`, run: m[3] === undefined ? null : Number(m[3]) }
}

const phaseOf = (take: string): string => take.split('/')[0] ?? ''

/** What has overtaken one take's text since its stamped run, or `null` when nothing has. */
function sinceRun(
  stamped: Stamp,
  runs: readonly RunRecord[],
  name: (take: string) => string,
): string | null {
  const latest = runs.at(-1)
  const who = name(stamped.take)
  if (stamped.run === null) return latest === undefined ? null : `${who} has run since`
  const was = runs.find((r) => r.n === stamped.run)
  if (was === undefined) return `${who} has no run ${stamped.run}`
  if (latest === undefined || latest.n === was.n) return null
  if (latest.ended === 'failed') return `${who} run ${latest.n} failed`
  if (latest.ended === 'unfinished') return `${who} run ${latest.n} did not finish`
  if (was.outputs === null || latest.outputs === null) return `${who} ran again (run ${latest.n})`
  const names = [...new Set([...was.outputs.keys(), ...latest.outputs.keys()])]
  const changed = names.filter((e) => was.outputs?.get(e) !== latest.outputs?.get(e)).toSorted()
  return changed.length === 0 ? null : `${who} run ${latest.n} changed ${changed.join(', ')}`
}

/**
 * Where text stamped `asOf` stands against `now`, the stamps it would carry if written today.
 * `follows` is `take` for a take's own text, which follows that take's runs, and `kept` for a
 * phase's findings or Results, which follow each phase's kept take.
 */
export function markOf(
  asOf: readonly string[] | null,
  now: readonly Stamp[],
  runsOf: (take: string) => readonly RunRecord[],
  follows: 'take' | 'kept',
): TextMark {
  // With nothing to follow, as a phase with no kept take, there is nothing to stamp against.
  if (asOf === null)
    return now.length === 0 ? { state: 'current', why: null } : { state: 'unconfirmed', why: null }
  const why: string[] = []
  const stamps: Stamp[] = []
  for (const w of asOf) {
    const s = parsed(w)
    if (s === null) why.push(`as-of “${w}” is not <phase>/<take> run <n>`)
    else stamps.push(s)
  }
  // A take's own text names the take by its id, as its tab does; the rest by its path.
  const name = (take: string): string => (follows === 'take' ? (take.split('/')[1] ?? take) : take)
  for (const n of now) {
    const phase = phaseOf(n.take)
    const s = stamps.find((x) => phaseOf(x.take) === phase)
    if (s === undefined || s.take !== n.take) {
      why.push(
        follows === 'take'
          ? `written against ${s?.take ?? 'another take'}`
          : `${phase} now keeps ${n.take.slice(phase.length + 1)}`,
      )
      continue
    }
    const since = sinceRun(s, runsOf(s.take), name)
    if (since !== null) why.push(since)
  }
  for (const s of stamps) {
    const phase = phaseOf(s.take)
    if (!now.some((n) => phaseOf(n.take) === phase)) {
      why.push(follows === 'take' ? `written against ${s.take}` : `${phase} keeps no take now`)
    }
  }
  return why.length === 0
    ? { state: 'current', why: null }
    : { state: 'outdated', why: why.join('; ') }
}
