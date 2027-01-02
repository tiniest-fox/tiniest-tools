// # What was worked on last
//
// Which studies somebody is most likely to open next, so a starting gallery prepares those
// and leaves the rest until they are opened.
//
// A study's activity is the later of two moments: when a file that draws it was last written,
// and when it was last opened in the gallery. It follows the work, and the set it picks stays
// the same size however large the library grows.

import fs from 'node:fs'
import path from 'node:path'
import { isObject } from '@tiniestfox/kit/json'
import { discover, proofStudy, type Round, type Study } from './paths.ts'

// ## What a round is drawn from

/** Files at the top of a round's folder that say something about it and draw nothing. */
const SAID = new Set(['notes.md', 'notes.state.json', 'CLAUDE.md'])

/** Whether a path inside a round's folder can change its drawing: not output, nor a note. */
function draws(relative: string): boolean {
  const parts = relative.split(path.sep)
  if (parts.some((part) => part.startsWith('.'))) return false
  return parts[0] !== 'saved' && !SAID.has(relative)
}

/** Whether `file` is one a round is drawn from, or would be: a design, a shared file, an asset. */
export function drawsRound(round: Round, file: string): boolean {
  return file.startsWith(round.dir + path.sep) && draws(path.relative(round.dir, file))
}

/** One file a round is drawn from, as the disk describes it. */
export type Drawn = { file: string; relative: string; size: number; written: number }

/** Every file a round is drawn from, in a fixed order. */
export function drawnFrom(round: Round): Drawn[] {
  const found: Drawn[] = []
  const walk = (folder: string): void => {
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(folder, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const file = path.join(folder, entry.name)
      const relative = path.relative(round.dir, file)
      if (!draws(relative)) continue
      if (entry.isDirectory()) {
        walk(file)
        continue
      }
      // Missing when it went between the listing and this, or is a link to nothing.
      const stat = fs.statSync(file, { throwIfNoEntry: false })
      if (stat?.isFile() !== true) continue
      found.push({ file, relative, size: stat.size, written: stat.mtimeMs })
    }
  }
  walk(round.dir)
  return found.toSorted((a, b) => (a.relative < b.relative ? -1 : 1))
}

// ## What was opened

/** When each study was last opened, by id. In the cache, so deleting it only forgets. */
const openedFile = (dir: string): string => path.join(dir, '.cache', 'opened.json')

/** When each study was last opened in the gallery. */
function openedAt(dir: string): Map<string, number> {
  try {
    const read: unknown = JSON.parse(fs.readFileSync(openedFile(dir), 'utf8'))
    if (!isObject(read)) return new Map()
    return new Map(
      Object.entries(read).filter(
        (entry): entry is [string, number] => typeof entry[1] === 'number',
      ),
    )
  } catch {
    // Nothing opened yet, or a file cut short: either way, nothing is known.
    return new Map()
  }
}

/** Remember that a study was opened. Best effort: the gallery works without it. */
export function noteOpened(dir: string, studyId: string, now: number = Date.now()): void {
  const known = new Set(discover(dir).map(({ id }) => id))
  if (!known.has(studyId)) return
  const opened = openedAt(dir).set(studyId, now)
  // A deleted study's entry goes with the next write.
  const kept = [...opened].filter(([id]) => known.has(id))
  try {
    fs.mkdirSync(path.dirname(openedFile(dir)), { recursive: true })
    fs.writeFileSync(openedFile(dir), JSON.stringify(Object.fromEntries(kept)) + '\n')
  } catch {
    // Only the next start's guess is poorer for it.
  }
}

// ## The likely set

/** How many studies a start prepares. */
export const LIKELY = 6

/** Writes closer together than this were one act, such as a checkout, and say nothing apart. */
const TOGETHER = 2000

/** The round a study's card shows, and opens: the last on its shelf. */
export const cardRound = (study: Study): Round | null => study.rounds.at(-1) ?? null

/**
 * Every study that has a round, most recently worked on first.
 *
 * **Studies whose activity runs together are ordered by their date.** A clone or a checkout
 * writes every study within moments, in no order that means anything.
 */
export function byActivity(dir: string): Study[] {
  const opened = openedAt(dir)
  const dated = discover(dir)
    .filter((study) => study.rounds.length > 0)
    .map((study) => {
      const written = study.rounds.flatMap(drawnFrom).map((one) => one.written)
      const at = written.reduce((a, b) => Math.max(a, b), opened.get(study.id) ?? 0)
      return { study, at }
    })
    .toSorted((a, b) => b.at - a.at)

  const acts: Array<typeof dated> = []
  let last = Infinity
  for (const one of dated) {
    const act = acts.at(-1)
    if (act !== undefined && last - one.at <= TOGETHER) act.push(one)
    else acts.push([one])
    last = one.at
  }
  return acts.flatMap((act) =>
    act
      .toSorted((a, b) => b.study.created - a.study.created || b.at - a.at)
      .map(({ study }) => study),
  )
}

/**
 * The rounds a start prepares, likeliest first: the newest of each of the most recently
 * edited or opened studies, then the proofs, which are always current work.
 *
 * The one answer for both ways of serving a gallery, which differ only in what preparing is.
 */
export function likelyRounds(dir: string): Round[] {
  const recent = byActivity(dir).slice(0, LIKELY).map(cardRound)
  return [...recent, proofStudy(dir)?.latest ?? null].filter((round) => round !== null)
}
