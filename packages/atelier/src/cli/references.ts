// # References as text
//
// How `atelier inspiration read` and `atelier brief` tell an agent what is in a study's set and
// what the person made of it. Both print this, so neither can word it differently.

import path from 'node:path'
import { fields, heading, indent, list, section, WIDTH } from '@tiniestfox/kit/report'
import {
  isApproved,
  reactionTo,
  type Reference,
  type ReferenceNote,
  referencesOf,
  setNotes,
  type Spot,
} from '../lib/inspiration.ts'
import type { Study } from '../lib/paths.ts'

/** Everything about a set, with paths a reader can open from where they are. */
export type SetReport = {
  approved: ToldReference[]
  /** Not a rejection: the person has said nothing either way, or took an approval back. */
  notApproved: ToldReference[]
  /** Notes about the set as a whole. Each reference carries its own. */
  notes: ReferenceNote[]
}

/** One reference as `--json` gives it. */
type ToldReference = Omit<Reference, 'dir' | 'notes'> & {
  notes: ToldNote[]
  /**
   * The command that takes a covered picture again. Null for one that is not covered, and for one
   * the person has reacted to, which keeps its picture.
   */
  retake: string | null
}

/** The command that takes a reference's picture again, or puts a file named after it in its place. */
export const retakeOf = (study: Pick<Study, 'slug'>, n: number): string =>
  `atelier inspiration picture ${study.slug} ${n}`

/** A note with its pin in the picture's own pixels as well, which is what crops a picture. */
type ToldNote = ReferenceNote & { pixel: { x: number; y: number } | null }

/** Reads a study's set as it stands. */
export function setReport(study: Study, cwd: string): SetReport {
  const all = referencesOf(study)
  const tell = (reference: Reference): ToldReference => ({
    ...told(reference, cwd),
    retake:
      reference.covered === null || reactionTo(reference) !== null
        ? null
        : retakeOf(study, reference.n),
  })
  return {
    approved: all.filter(isApproved).map(tell),
    notApproved: all.filter((one) => !isApproved(one)).map(tell),
    notes: setNotes(study),
  }
}

/** One reference with its folder left out and its paths made relative. */
function told(
  { dir: _, picture, notes, ...rest }: Reference,
  cwd: string,
): Omit<ToldReference, 'retake'> {
  return {
    ...rest,
    picture: picture === null ? null : { ...picture, file: path.relative(cwd, picture.file) },
    notes: notes.map((note) => ({ ...note, pixel: pixelOf(note.spot, picture) })),
  }
}

/** A pin in the picture's own pixels, or null without a pin or a picture. */
function pixelOf(spot: Spot | null, picture: Reference['picture']): ToldNote['pixel'] {
  if (spot === null || picture === null) return null
  return { x: Math.round(spot.x * picture.width), y: Math.round(spot.y * picture.height) }
}

/** The set in three groups: approved, not approved, and what was said about any of it. */
export function setSections({ approved, notApproved, notes }: SetReport): string[] {
  const all = [...approved, ...notApproved].toSorted((a, b) => a.n - b.n)
  const said = [
    ...notes.map((note) => `the whole set: ${words(note)}`),
    ...all.flatMap((one) => one.notes.map((note) => noteLine(one, note))),
  ]
  return [
    ...group('approved', 'design from these', approved),
    ...group('not approved', 'leave out of the design; this is not a dislike', notApproved),
    ...(said.length === 0
      ? []
      : section('notes on references', ['act on these, approved or not'], list(said))),
  ]
}

/** One group of references, counted, or `none`. */
function group(title: string, says: string, references: ToldReference[]): string[] {
  const body = references.flatMap((one, i) => [...(i === 0 ? [] : ['']), ...referenceLines(one)])
  return section(
    title,
    [String(references.length), says],
    references.length === 0 ? ['none'] : body,
  )
}

/** One reference: what it is, where it came from and the picture to open. */
function referenceLines(one: ToldReference): string[] {
  const { n, name, addedBy, approval, picture, problem, covered, retake, url, line, at } = one
  const about = [addedBy === 'you' ? 'added by the person' : null, approvalLine(approval)]
  const rows: [string, string][] = []
  if (line !== null) rows.push(['look at', line])
  if (url !== null) rows.push(['link', url])
  if (picture === null) rows.push(['picture', `none — ${problem ?? 'nobody has supplied one'}`])
  else {
    const start = at === null ? '' : `, the line is about ${percent(at)} down`
    rows.push(['picture', `${picture.file}  ${picture.width}×${picture.height}${start}`])
  }
  if (covered !== null) {
    const next = retake === null ? '' : `; look at it, then take it again: ${retake} [<file>]`
    rows.push(['covered', `probably — ${covered}${next}`])
  }
  return [heading(`${n}  ${name}`, ...about), ...indent(fields(rows, WIDTH - 8), 3)]
}

/** Whose record an approval is, when that is not plain from the group it is in. */
function approvalLine(approval: Reference['approval']): string | null {
  if (approval === null || approval.by === 'you') return null
  return approval.approved ? 'approval recorded by the agent' : 'approval taken back by the agent'
}

/** One note, with the picture and the place on it, so the part meant can be found from here. */
function noteLine({ n, name, picture }: ToldReference, note: ToldNote): string {
  const { spot, pixel } = note
  const where =
    spot === null || pixel === null || picture === null
      ? ''
      : ` — pinned ${percent(spot.x)} across and ${percent(spot.y)} down, at pixel ${pixel.x},${pixel.y} of ${picture.file}`
  return `${n} ${name}: ${words(note)}${where}`
}

/** A note's day and text, and whether it has been dealt with. */
const words = ({ day, text, addressed }: ReferenceNote): string =>
  `${day === null ? '' : `${day}  `}${text}${addressed ? ' (dealt with)' : ''}`

/** A fraction as a whole percentage. */
const percent = (part: number): string => `${Math.round(part * 100)}%`
