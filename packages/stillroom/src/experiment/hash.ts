import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { FILES } from './format.ts'

/*
 * Content hashes: of a table, of a take's code, of a step's fingerprint. Contents rather than
 * file times, because a checkout or a reverted edit changes a time and leaves the contents
 * as they were.
 */

export const hashText = (text: string): string => createHash('sha256').update(text).digest('hex')

/**
 * A range's lines, short enough to write by hand in `files.yaml`: it tells two versions of
 * a few lines apart, which is all it is asked.
 */
export const rangeHash = (lines: readonly string[]): string =>
  hashText(lines.join('\n')).slice(0, 8)

const hashes = new Map<string, { key: string; hash: string }>()

/**
 * A file's hash, kept while its time and size are unchanged. The loader asks for every
 * pipeline input's hash on each page request, and rehashing a large exhibit each time would
 * be the one slow read the loader otherwise never makes.
 */
export function hashFile(file: string): string {
  const stat = fs.statSync(file)
  const key = `${stat.mtimeMs}\0${stat.size}`
  const kept = hashes.get(file)
  if (kept?.key === key) return kept.hash
  const hash = hashOf(file)
  hashes.set(file, { key, hash })
  return hash
}

/** Read a piece at a time: Node refuses to hold a file past 2 GB, and a left-out one may be. */
function hashOf(file: string): string {
  const h = createHash('sha256')
  const piece = Buffer.allocUnsafe(1 << 20)
  const from = fs.openSync(file, 'r')
  try {
    let read = fs.readSync(from, piece)
    while (read > 0) {
      h.update(piece.subarray(0, read))
      read = fs.readSync(from, piece)
    }
  } finally {
    fs.closeSync(from)
  }
  return h.digest('hex')
}

/**
 * What a take holds that is not code: what stillroom writes and what only the page reads. A
 * take's notes or a lens changing re-runs nothing. `pipeline.yaml` is left out too, because each
 * step's own config is in its fingerprint, and editing one step should not re-run the rest.
 */
const NOT_CODE: ReadonlySet<string> = new Set([
  FILES.take,
  FILES.notes,
  // Retired, but a take moved off one should not re-run every step for the move.
  FILES.retiredNotes,
  FILES.retiredNote,
  FILES.retiredHow,
  FILES.retiredInputNotes,
  FILES.files,
  FILES.lenses,
  FILES.gold,
  FILES.overview,
  FILES.pipeline,
  FILES.exhibits,
  FILES.runs,
])

/**
 * Left out at every depth: hidden files, and what an interpreter writes beside the code it
 * runs. Python leaves `__pycache__/` next to every module a step imports, so counting it
 * would make every first run invalidate itself.
 */
const SKIPPED = (name: string): boolean => name.startsWith('.') || name === '__pycache__'

/** Every file of the take's code, and of its `inputs/`, by path and contents. */
export function codeHash(takeDir: string): string {
  const h = createHash('sha256')
  const walk = (rel: string): void => {
    const entries = fs
      .readdirSync(path.join(takeDir, rel), { withFileTypes: true })
      .filter((e) => !SKIPPED(e.name) && !(rel === '' && NOT_CODE.has(e.name)))
      .toSorted((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    for (const e of entries) {
      const name = rel === '' ? e.name : `${rel}/${e.name}`
      if (e.isDirectory()) walk(name)
      else if (e.isFile()) {
        h.update(`${name}\0`)
        h.update(fs.readFileSync(path.join(takeDir, name)))
        h.update('\0')
      }
    }
  }
  walk('')
  return h.digest('hex')
}
