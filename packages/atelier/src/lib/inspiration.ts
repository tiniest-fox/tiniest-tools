// # A study's references
//
// The set of websites and pictures a study draws on, what was said about each, and whether the
// person approved it. This is the only code that reads or writes them, so the commands and the
// gallery cannot disagree.
//
// A set lives in the study's `inspiration/` folder, one folder per reference:
//
// - `2026-12-29-3/reference.json` is what it is: its link, its name and the agent's line.
// - `2026-12-29-3/picture.jpg` is its capture, or the image somebody supplied.
// - `2026-12-29-3/approval.json` is whether it is approved, and who said so.
// - `2026-12-29-3/notes.md` and its state are its notes, kept as a round's are.
// - `notes.md` beside those folders holds notes about the set as a whole.
// - `numbers/3` says that 3 has been given out, and on what day.
//
// **Each fact has a file of its own, so nothing has to be locked.** The person approves in the
// gallery while an agent adds and removes from other processes, and none of them ever rewrites
// a file another is writing.

import fs from 'node:fs'
import path from 'node:path'
import { isObject } from '@tiniestfox/kit/json'
import { type NotesHome, notesWithState, splitLine } from './notes.ts'
import { currentDay, INSPIRATION, notesFile, type ReferenceDir, type Study } from './paths.ts'
import { pictureOf } from './picture.ts'

/** Who did something: the person, or the agent. The notes say it the same way. */
export type By = 'you' | 'agent'

/** Whether a reference is approved, by whose hand that was recorded, and when. */
export type Approval = { approved: boolean; by: By; day: string }

/** A point on a picture, as fractions of its width and height from the top left. */
export type Spot = { x: number; y: number }

/** One note on a reference. */
export type ReferenceNote = {
  day: string | null
  text: string
  /** Where it was pinned, or null for a note on the whole reference. */
  spot: Spot | null
  addressed: boolean
}

/** One reference, with everything known about it. */
export type Reference = {
  n: number
  dir: string
  day: string
  name: string
  /** The page it came from, or null for a picture with no link. */
  url: string | null
  /** What to look at, in the agent's words. Null when the person added it and said nothing. */
  line: string | null
  addedBy: By
  /** How far down the picture the line is about, as a fraction, or null for the top. */
  at: number | null
  /** The words on the page that `at` was found by, so a new capture can look for them again. */
  words: string | null
  picture: { file: string; width: number; height: number } | null
  /** Why there is no picture, or null when there is one. */
  problem: string | null
  /** What is probably over the page in the picture, such as a login dialog, or null. */
  covered: string | null
  /** Null while nobody has said either way. */
  approval: Approval | null
  notes: ReferenceNote[]
}

/** What a new reference is made of. */
export type NewReference = Pick<
  Reference,
  'name' | 'url' | 'line' | 'addedBy' | 'at' | 'words' | 'problem' | 'covered'
> & {
  picture: Buffer | null
}

/** Whether a reference is approved as things stand. */
export const isApproved = ({ approval }: Reference): boolean => approval?.approved === true

// ## Where things are

const REFERENCE = 'reference.json'
const APPROVAL = 'approval.json'

/** The set's folder, which is also where notes about the whole set go. */
export const setHome = (study: { dir: string }): NotesHome => ({
  dir: path.join(study.dir, INSPIRATION),
})

/** The file that says what a reference is. */
export const referenceFile = (dir: string): string => path.join(dir, REFERENCE)

/** A folder to build in, on the same disk as the study, so a finished one is moved in whole. */
function scratch(study: { dir: string }, name: string): string {
  const cache = path.join(study.dir, '..', '..', '.cache')
  fs.mkdirSync(cache, { recursive: true })
  return fs.mkdtempSync(path.join(cache, `${name}-`))
}

/** Writes an object as JSON a person can read. */
const writeJson = (file: string, value: unknown): void =>
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`)

/** Whether an error is about a file that is not there. */
const isGone = (err: unknown): boolean =>
  err instanceof Error && 'code' in err && err.code === 'ENOENT'

// ## Reading

/** A study's references, by number. */
export function referencesOf(study: Pick<Study, 'references'>): Reference[] {
  return study.references.flatMap((at) => {
    const found = readReference(at)
    return found === null ? [] : [found]
  })
}

/** The notes about the set as a whole. */
export const setNotes = (study: { dir: string }): ReferenceNote[] => notesOn(setHome(study))

/**
 * One reference, or null for one removed since its folder was listed.
 *
 * A file that will not read is said to be the problem, and the reference counts as the person's
 * own, since that is what keeps it from being removed.
 */
function readReference({ n, dir, created }: ReferenceDir): Reference | null {
  const raw = readJson(referenceFile(dir))
  if (raw === null && !fs.existsSync(dir)) return null
  const said = raw ?? {}
  const picture = pictureIn(dir)
  const problem =
    raw === null ? `its ${REFERENCE} cannot be read` : (textAt(said, 'problem') ?? 'no picture')
  return {
    n,
    dir,
    day: currentDay(new Date(created)),
    name: textAt(said, 'name') ?? `Reference ${n}`,
    url: textAt(said, 'url'),
    line: textAt(said, 'line'),
    addedBy: said['addedBy'] === 'agent' ? 'agent' : 'you',
    at: fraction(said['at']),
    words: textAt(said, 'words'),
    picture,
    problem: picture === null ? problem : null,
    covered: picture === null ? null : textAt(said, 'covered'),
    approval: readApproval(dir),
    notes: notesOn({ dir }),
  }
}

/** A JSON file's object, or null when there is none that reads. */
function readJson(file: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
    return isObject(parsed) ? parsed : null
  } catch {
    return null
  }
}

/** A string, or null when the field holds anything else. */
const textAt = (raw: Record<string, unknown>, key: string): string | null => {
  const held = raw[key]
  return typeof held === 'string' ? held : null
}

/** A number from 0 to 1, or null. */
const fraction = (raw: unknown): number | null =>
  typeof raw === 'number' && raw >= 0 && raw <= 1 ? raw : null

/** The picture in a reference's folder, measured from the file so its size is never wrong. */
function pictureIn(dir: string): Reference['picture'] {
  for (const type of ['jpg', 'png', 'webp', 'gif']) {
    const file = path.join(dir, `picture.${type}`)
    try {
      const size = pictureOf(fs.readFileSync(file))
      if (size !== null) return { file, width: size.width, height: size.height }
    } catch (err) {
      if (!isGone(err)) throw err
    }
  }
  return null
}

/** A reference's approval, or null when nobody has said either way. */
function readApproval(dir: string): Approval | null {
  const raw = readJson(path.join(dir, APPROVAL))
  const day = raw === null ? null : textAt(raw, 'day')
  if (raw === null || day === null) return null
  return { approved: raw['approved'] === true, by: raw['by'] === 'agent' ? 'agent' : 'you', day }
}

/** The notes a folder keeps, each with its pin. */
function notesOn(home: NotesHome): ReferenceNote[] {
  return notesWithState(home).map(({ line, state }) => {
    const { day, text } = splitLine(line)
    return { day, text, spot: spotIn(state?.anchor), addressed: state?.addressed !== undefined }
  })
}

// A picture has no elements to anchor to, as a design has, so a pin on one keeps only its point:
// `{ "spot": { "x": 0.3, "y": 0.62 } }`. `replacePicture` leaves a
// picture with a written note alone, so the point never drifts.
function spotIn(anchor: unknown): Spot | null {
  const spot = isObject(anchor) ? anchor['spot'] : null
  if (!isObject(spot)) return null
  const [x, y] = [fraction(spot['x']), fraction(spot['y'])]
  return x === null || y === null ? null : { x, y }
}

// ## Adding

/**
 * Adds a reference and answers with its number.
 *
 * It is built out of sight and moved in whole, so a reader never sees half of one. One the
 * person added themselves arrives approved: choosing it was the approval.
 */
export function addReference(study: { dir: string }, made: NewReference): number {
  const { picture, ...said } = made
  const aside = scratch(study, 'reference')
  // A folder of its own, since the scratch one is closed to everybody else on the machine.
  const building = path.join(aside, 'reference')
  try {
    fs.mkdirSync(building)
    writeJson(path.join(building, REFERENCE), said)
    if (picture !== null) writePicture(building, picture)
    if (made.addedBy === 'you') writeApproval(building, { approved: true, by: 'you' })
    const n = claimNumber(study)
    fs.renameSync(building, path.join(setHome(study).dir, `${currentDay()}-${n}`))
    return n
  } finally {
    fs.rmSync(aside, { recursive: true, force: true })
  }
}

/**
 * Gives out the next number, once.
 *
 * "I like 2 and 5" has to mean the same two later, so a number is claimed by a file that outlives
 * its reference. Creating that file fails when another process got there first. It says the day, which
 * is all that dates a set whose references have gone.
 */
function claimNumber(study: { dir: string }): number {
  const home = setHome(study).dir
  const numbers = path.join(home, 'numbers')
  fs.mkdirSync(numbers, { recursive: true })
  for (;;) {
    // The folders are read too, in case somebody tidied the claims away.
    const given = [...fs.readdirSync(numbers), ...fs.readdirSync(home)]
      .map((name) => Number(/(?:^|-)(\d+)$/.exec(name)?.[1] ?? 0))
      .reduce((most, n) => Math.max(most, n), 0)
    try {
      fs.writeFileSync(path.join(numbers, String(given + 1)), `${currentDay()}\n`, { flag: 'wx' })
      return given + 1
    } catch (err) {
      if (!(err instanceof Error && 'code' in err && err.code === 'EEXIST')) throw err
    }
  }
}

/** Writes a picture under its own kind's name, whole, and answers with the file. */
function writePicture(dir: string, bytes: Buffer): string {
  const found = pictureOf(bytes)
  if (found === null) throw new Error('that is not a PNG, JPEG, WebP or GIF picture')
  const file = path.join(dir, `picture.${found.type}`)
  fs.writeFileSync(`${file}.part`, bytes)
  fs.renameSync(`${file}.part`, file)
  return file
}

/**
 * Gives a reference a picture, in place of none or of a poor one.
 *
 * One that has been reacted to keeps the picture it was reacted to, or an approval and a pin
 * would come to mean something the person never saw.
 */
export function replacePicture(
  reference: Reference,
  bytes: Buffer,
  { at, words, covered }: Pick<Reference, 'at' | 'words' | 'covered'>,
): void {
  const { dir, n, name, url, line, addedBy } = reference
  if (reference.picture !== null) {
    // Asked of the disk again, since taking a new picture is slow enough to be approved meanwhile.
    const kept = reactionTo({ ...reference, approval: readApproval(dir) })
    if (kept !== null) throw new Error(`${n} ${name} keeps its picture — ${kept}`)
  }
  const file = writePicture(dir, bytes)
  const old = reference.picture?.file
  if (old !== undefined && old !== file) fs.rmSync(old, { force: true })
  writeJson(referenceFile(dir), { name, url, line, addedBy, at, words, problem: null, covered })
}

// ## Approving

/**
 * Approves a reference, or takes that back, and answers whether anything changed.
 *
 * Saying again what already stands changes nothing, so an agent repeating the person's own
 * choice does not put its name on it.
 */
export function setApproval(reference: Reference, approved: boolean, by: By): boolean {
  if (isApproved(reference) === approved) return false
  try {
    writeApproval(reference.dir, { approved, by })
  } catch (err) {
    if (isGone(err)) throw new Error(`${reference.n} is no longer in the set`, { cause: err })
    throw err
  }
  return true
}

/** Written beside itself and moved into place, so nobody reads half of one. */
function writeApproval(dir: string, said: Omit<Approval, 'day'>): void {
  const file = path.join(dir, APPROVAL)
  const next = `${file}.${process.pid}`
  writeJson(next, { ...said, day: currentDay() })
  fs.renameSync(next, file)
}

// ## Removing

/** What the person has said about a reference, in words, or null when nothing has been. */
export function reactionTo(reference: Reference): string | null {
  if (isApproved(reference)) return 'it is approved'
  return fs.existsSync(notesFile(reference)) ? 'it has a note' : null
}

/** Why a reference has to stay, or null when it may be removed. */
export const keptBecause = (reference: Reference): string | null =>
  reference.addedBy === 'you' ? 'the person added it' : reactionTo(reference)

/**
 * Takes a reference out of the set, unless there is a reason it has to stay.
 *
 * The person may approve it, or write on it, while this runs. So it is moved aside first, which
 * makes any later write fail and say so, then looked at again, and put back if one got in.
 */
export function removeReference(study: { dir: string }, reference: Reference): void {
  const refuse = (): void => {
    const reason = keptBecause({ ...reference, approval: readApproval(reference.dir) })
    if (reason !== null) throw new Error(`${reference.n} ${reference.name} stays — ${reason}`)
  }
  refuse()
  const aside = scratch(study, 'removed')
  const moved = path.join(aside, 'reference')
  fs.renameSync(reference.dir, moved)
  const reason = keptBecause({ ...reference, dir: moved, approval: readApproval(moved) })
  if (reason !== null) fs.renameSync(moved, reference.dir)
  fs.rmSync(aside, { recursive: true, force: true })
  refuse()
}
