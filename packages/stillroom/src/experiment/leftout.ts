// # What an experiment remembers about being archived
//
// `.archive.json` in the experiment's own folder: who agreed to it leaving this machine, and
// which files its records leave out. Hidden, so it is never in a record itself, and a copy
// restored somewhere else has to be agreed to there.

import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { pathIn } from '../exhibit/files.ts'
import { FILES } from './format.ts'

const STATE = '.archive.json'

const leftOut = z.strictObject({
  /** Its path in the experiment: `label/take-1/exhibits/stories.jsonl`. */
  path: z.string().min(1),
  size: z.number().int().nonnegative(),
  /** The SHA-256 of what was last seen there; not given where this copy never had the file. */
  hash: z.string().optional(),
  /**
   * Set when this copy came from a record without the file, with the take's latest run then.
   * A later run files its own tables, so what an older one filed is no longer missed.
   */
  absent: z.strictObject({ run: z.number().int().nullable() }).optional(),
})

const state = z.strictObject({
  /** Lapses when the experiment is renamed or the destination changes, as both are named. */
  agreed: z
    .strictObject({
      experiment: z.string(),
      destination: z.string(),
      at: z.string(),
      by: z.string(),
    })
    .nullable(),
  leftOut: z.array(leftOut),
  /**
   * Every contents a left-out file has been seen to hold, kept after the file changes, moves or
   * goes. A person was told these stay here, so no other file takes them along either.
   */
  held: z
    .array(z.strictObject({ hash: z.string(), size: z.number().int().positive() }))
    .default([]),
})

/** One file a record leaves out. */
export type LeftOut = z.infer<typeof leftOut>

/** Everything in `.archive.json`. */
export type ArchiveState = z.infer<typeof state>

/** The experiment's `.archive.json`, empty when it has none. One that does not read throws. */
export function readArchiveState(dir: string): ArchiveState {
  const file = path.join(dir, STATE)
  if (!fs.existsSync(file)) return { agreed: null, leftOut: [], held: [] }
  try {
    return state.parse(JSON.parse(fs.readFileSync(file, 'utf8')))
  } catch (err) {
    throw new Error(
      `${file} does not read; delete it, and the archive asks again what to leave out and who agreed`,
      { cause: err },
    )
  }
}

/** Writes it whole, so a command stopped partway leaves the old one. */
export function writeArchiveState(dir: string, now: ArchiveState): void {
  const partial = path.join(dir, `${STATE}.partial`)
  fs.writeFileSync(partial, `${JSON.stringify(state.parse(now), null, 2)}\n`)
  fs.renameSync(partial, path.join(dir, STATE))
}

/** The number of the latest run a take's `runs/` holds, or null for none. */
export function latestRun(takeDir: string): number | null {
  const runs = path.join(takeDir, FILES.runs)
  if (!fs.existsSync(runs)) return null
  const numbers = fs
    .readdirSync(runs)
    .filter((name) => /^\d+$/.test(name))
    .map(Number)
  return numbers.length === 0 ? null : Math.max(...numbers)
}

/** Whether a file is one the record this copy came from went without, and is still not here. */
export function isAbsent(dir: string, one: LeftOut): boolean {
  if (one.absent === undefined) return false
  const full = pathIn(dir, one.path)
  if (full === null || fs.existsSync(full)) return false
  const [stage = '', take = '', folder] = one.path.split('/')
  if (folder !== FILES.exhibits) return true
  return (latestRun(path.join(dir, stage, take)) ?? 0) <= (one.absent.run ?? 0)
}

/** What anything that would have read a left-out file says instead. */
export const leftOutSays = (name: string): string =>
  `${name} was left out of the record this copy came from`
