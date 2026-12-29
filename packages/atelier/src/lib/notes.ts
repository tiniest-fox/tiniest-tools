import fs from 'node:fs'
import path from 'node:path'
import { isObject } from '@tiniestfox/kit/json'
import { currentDay, notesFile, type Round } from './paths.ts'

/**
 * What is known about a round's notes beyond the words themselves.
 *
 * **`notes.md` stays exactly what it was**: append-only lines of prose, written by
 * `atelier note` and by the chrome's pin route, read by `atelier brief` and by a
 * person. Everything a machine needs and a reader does not — where a pin was left,
 * whether anyone has dealt with it — lives here instead, in a sibling file keyed to
 * the same lines.
 *
 * That split is the whole of how a note got a state without giving up append-only.
 * `notes/2026-08/a-note-that-can-be-done.md` argues it: the text is a snapshot and
 * stays frozen, the marking is mutable, and keeping them in separate files means the
 * mutable half can never rewrite the frozen one by accident.
 *
 * It also solves a problem the written line could not. A pin's **anchor** —  the
 * path, tag and text that find its element again — is machine data with no business
 * in a sentence somebody reads. Putting it in the line would have meant a JSON blob
 * in the middle of prose; leaving it out entirely would have meant a written pin
 * could never be drawn back onto the design, which is most of why anchoring exists.
 */
export type NoteState = {
  /** Dealt with, by whom and when. Absent while it is still asking for something. */
  addressed?: { by: 'you' | 'agent'; day: string }
  /** Where the pin was left, for a note that was one. See `app/lib/pin.ts`. */
  anchor?: unknown
  /** Which design and specimen it was left on, so the chrome knows where to draw it. */
  designId?: string
  specimen?: string | null
  /**
   * The first characters of the line this belongs to.
   *
   * **A drift check, not an identity.** The key is the line's index, which is stable
   * because the file only ever grows — but a person may still open `notes.md` and
   * edit it, and an index that has silently slid one line is how a tick ends up
   * against somebody else's sentence. Comparing a prefix costs nothing and turns a
   * wrong answer into a missing one.
   */
  stamp: string
}

export type Notes = Record<string, NoteState>

/** A folder that keeps notes: a round's, a reference's, or a set of references'. */
export type NotesHome = { dir: string }

/** The sibling. Named beside the file it describes so the pair is obvious in a listing. */
export function statePath(home: NotesHome): string {
  return path.join(home.dir, 'notes.state.json')
}

/** How much of a line is kept to notice that it changed. Enough to differ, short enough to store. */
const STAMP = 40

export const stampOf = (line: string): string => line.slice(0, STAMP)

/**
 * One entry, read field by field rather than cast.
 *
 * The same care `loadPrefs` takes over `localStorage`, and for the same reason: this
 * file is on disk in a directory a person is invited to look at, so it may have been
 * hand-edited, half-written, or produced by an older shape of this code. An entry
 * that does not parse is dropped, which reads downstream as *not addressed* — the
 * safe direction, since a lost tick costs a second look and a wrong one costs the work.
 */
function parseState(value: unknown): NoteState | null {
  if (!isObject(value)) return null
  const stamp = value['stamp']
  if (typeof stamp !== 'string') return null

  const entry: NoteState = { stamp }

  const addressed = value['addressed']
  if (isObject(addressed) && typeof addressed['day'] === 'string') {
    entry.addressed = {
      by: addressed['by'] === 'agent' ? 'agent' : 'you',
      day: addressed['day'],
    }
  }
  if (isObject(value['anchor'])) entry.anchor = value['anchor']
  if (typeof value['designId'] === 'string') entry.designId = value['designId']
  entry.specimen = typeof value['specimen'] === 'string' ? value['specimen'] : null

  return entry
}

export function readNotes(home: NotesHome): Notes {
  const notes: Notes = {}
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(statePath(home), 'utf8'))
    if (!isObject(parsed)) return notes
    for (const [key, value] of Object.entries(parsed)) {
      const entry = parseState(value)
      if (entry !== null) notes[key] = entry
    }
  } catch {
    /* absent, or not JSON — a round with no state has no state */
  }
  return notes
}

export function writeNotes(home: NotesHome, notes: Notes): void {
  fs.writeFileSync(statePath(home), JSON.stringify(notes, null, 2) + '\n')
}

/**
 * The round's notes, one entry per note rather than one per line of the file.
 *
 * **A note begins at `- ` and runs until the next one does.** Everything else is a
 * continuation of the note above it, and anything before the first bullet is a
 * preamble belonging to the file rather than to any note.
 *
 * This used to be `split('\n').filter(nonBlank)`, which is right for a file where
 * every note is one line — and `atelier note` now guarantees that, see `oneLine`.
 * It was not right for the files already on disk. A round in this very repo has a
 * whole markdown document in its `notes.md`: headings, blank lines, wrapped bullets,
 * 63 lines of which 12 are notes. The old reader called that **50 notes**, and once
 * notes grew a state that meant fifty separately tickable items, most of them half
 * a sentence. Nothing was wrong with the file that made the panel wrong; the reader
 * was counting lines and calling them notes.
 *
 * Tolerant on the way in, strict on the way out: this reads whatever is there, and
 * `oneLine` stops another one being written.
 */
export function noteLines(home: NotesHome): string[] {
  const file = notesFile(home)
  if (!fs.existsSync(file)) return []

  const notes: string[] = []
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (line.startsWith('- ')) notes.push(line)
    // Before the first bullet there is no note to continue, so it is the file's own
    // preamble and belongs to nobody.
    else if (notes.length > 0 && line.trim() !== '') {
      notes[notes.length - 1] += `\n${line}`
    }
  }
  return notes
}

/**
 * A note, as one line.
 *
 * The format rests on it — `SKILL.md` says a note *is* one line appended to the
 * round's `notes.md` — and nothing enforced it, so a multi-line string went in
 * verbatim and came back out as several notes. Collapsed rather than refused: the
 * rule is about the shape of the record, and a long sentence is still a note, while
 * a rejection would send someone looking for a syntax they had not broken.
 *
 * Where a genuinely long argument goes is `notes/YYYY-MM/` — `CLAUDE.md` has that,
 * and it is a different file for a different reason.
 */
export function oneLine(text: string): string {
  return text.trim().replace(/\s*\n\s*/g, ' ')
}

/**
 * The lines and what is known about each, with drift already resolved.
 *
 * A state entry whose stamp no longer matches the line at its index is **dropped
 * rather than trusted**. That is the safe direction: an outstanding note that was
 * really dealt with costs someone a second look, where a tick against the wrong
 * sentence costs them the work itself.
 */
export function notesWithState(
  home: NotesHome,
): { line: string; index: number; state: NoteState | null }[] {
  const state = readNotes(home)
  return noteLines(home).map((line, index) => {
    const found = state[String(index)]
    const kept = found !== undefined && found.stamp === stampOf(line) ? found : null
    return { line, index, state: kept }
  })
}

/** One note to write: its words, and whatever else is known about it. */
export type NewNote = { text: string; state?: Omit<NoteState, 'stamp'> }

/**
 * Appends notes, each a dated line, and keeps what is known about each beside them.
 *
 * Where a line landed is looked up after it is written, not counted before: `atelier note` may
 * append from another process in between, and a count would then put a pin against its line.
 */
export function addNotes(home: NotesHome, notes: readonly NewNote[]): void {
  const before = noteLines(home).length
  const bullets = notes.map(({ text }) => `- ${currentDay()}  ${oneLine(text)}`)
  fs.appendFileSync(notesFile(home), bullets.map((bullet) => `${bullet}\n`).join(''))
  if (notes.every(({ state }) => state === undefined)) return

  const lines = noteLines(home)
  const kept = readNotes(home)
  let from = before
  for (const [i, bullet] of bullets.entries()) {
    const at = lines.indexOf(bullet, from)
    const state = notes[i]?.state
    if (at < 0) continue
    from = at + 1
    if (state !== undefined) kept[String(at)] = { ...state, stamp: stampOf(bullet) }
  }
  writeNotes(home, kept)
}

/** A note's day and words. One that does not start with a day keeps its whole self as words. */
export function splitLine(line: string): { day: string | null; text: string } {
  const match = /^-\s+(\d{4}-\d{2}-\d{2})\s+(.*)$/s.exec(line.trim())
  return match === null
    ? { day: null, text: line.replace(/^-\s+/, '') }
    : { day: match[1] ?? null, text: match[2] ?? '' }
}

/** One note as the gallery's panel reads it. */
export type ToldNote = {
  index: number
  day: string | null
  text: string
  addressed: { by: 'you' | 'agent'; day: string } | null
  anchor: unknown
  pinnedOn: string | null
  specimen: string | null
}

/**
 * A folder's notes, with everything known about each, for the gallery.
 *
 * `atelier note` writes `- YYYY-MM-DD  text`, and a line that does not match — an older note, or
 * something typed by hand — keeps its whole self as the text rather than being dropped.
 */
export function toldNotes(home: NotesHome): ToldNote[] {
  return notesWithState(home).map(({ line, index, state }) => {
    const { day, text } = splitLine(line)
    return {
      index,
      day,
      text,
      addressed: state?.addressed ?? null,
      anchor: state?.anchor ?? null,
      pinnedOn: state?.designId ?? null,
      specimen: state?.specimen ?? null,
    }
  })
}

/** The phrase that marks `pick`'s own note, so a regeneration replaces it. */
export const GENERATED = 'is generated by `atelier pick`'

/** The designs a settled round was picked from, as `v2/ledger`, read off `pick`'s notes. */
export function pickedFrom(round: Round): string[] {
  const here = new Set(round.designs.map((design) => design.basename))
  return noteLines(round).flatMap((line) => {
    const from = line.includes(GENERATED) ? /from \S+\/([^/\s]+)\/([^/\s]+\.tsx)/.exec(line) : null
    const [, source, basename] = from ?? []
    return source !== undefined && basename !== undefined && here.has(basename)
      ? [`${source}/${basename.replace(/\.tsx$/, '')}`]
      : []
  })
}
