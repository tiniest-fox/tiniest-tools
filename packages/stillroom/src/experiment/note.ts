import fs from 'node:fs'
import path from 'node:path'
import { UsageError } from '@tiniestfox/kit/errors'
import { FILES, type TakeAddress } from './format.ts'
import { experimentsDir, foldersIn } from './place.ts'

/*
 * `note` appends one note to a take's `notes.jsonl`, stamped with the time and the take's
 * latest run. Appending is the only way a note is written, so the file is a history: the page
 * shows each note with when it was added, and `check` refuses a line dated before the one
 * above it, which only an edit could make.
 */

export interface Noted {
  readonly file: string
  /** The latest run the note follows; `null` before the take has run. */
  readonly run: number | null
}

/** The take's latest run by number, from its `runs/` folders. */
function latestRun(takeDir: string): number | null {
  const ns = foldersIn(path.join(takeDir, FILES.runs))
    .filter((n) => /^\d+$/.test(n))
    .map(Number)
  return ns.length === 0 ? null : Math.max(...ns)
}

export function appendNote(
  root: string,
  at: TakeAddress,
  text: string,
  now: Date = new Date(),
): Noted {
  const dir = path.join(experimentsDir(root), at.experiment, at.stage, at.take)
  if (!fs.existsSync(dir)) {
    throw new UsageError(`${at.experiment}/${at.stage}/${at.take} does not exist`)
  }
  const said = text.trim()
  if (said === '') throw new UsageError('a note says something: give its text')
  const run = latestRun(dir)
  const file = path.join(dir, FILES.notes)
  fs.appendFileSync(file, `${JSON.stringify({ at: now.toISOString(), run, text: said })}\n`)
  return { file, run }
}
