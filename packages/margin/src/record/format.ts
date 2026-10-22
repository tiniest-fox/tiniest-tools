import { z } from 'zod'

/*
 * The record's format: a folder holding `index.md`, whose header lists the groups in reading
 * order and whose body introduces the change, and one `<group>.md` per group, whose header
 * holds its pieces, notes and concerns and whose body is the group's text. Every field is
 * described for the author's agent, which reads these through `check`'s messages.
 *
 * Code is named by path and line ranges on the new side, at the head the record is pushed
 * at — never by hunk, since a hunk's number moves when an earlier hunk splits, and the
 * staleness test is stated in lines and their text. A removed line has no new number and is
 * named `old N`, by its number at the merge base.
 */

/** A group's id, which is its file's name: lower case, digits and dashes. */
export const GROUP_ID = /^[a-z0-9][a-z0-9-]*$/

/** The id the page gives the group of every changed line no group names. */
export const OTHER = 'other'

/** Which side of the diff a range counts on: the head's lines, or the merge base's. */
export type Side = 'new' | 'old'

/** Lines `from` to `to`, both counted, on one side. */
export interface Range {
  readonly side: Side
  readonly from: number
  readonly to: number
}

const RANGE = /^(old\s+)?(\d+)(?:\s*-\s*(\d+))?$/

/** `12`, `12-30`, `old 7` or `old 7-9` read as a range, or a message saying what is wrong. */
export function parseRange(written: string | number): Range | string {
  const m = RANGE.exec(String(written).trim())
  if (m === null) return `"${written}" is not a range: write 12, 12-30, old 7 or old 7-9`
  const from = Number(m[2])
  const to = m[3] === undefined ? from : Number(m[3])
  if (from < 1) return `"${written}": lines count from 1`
  if (to < from) return `"${written}" runs backwards: write the lower line first`
  return { side: m[1] === undefined ? 'new' : 'old', from, to }
}

/** A range as an author writes it. */
export function formatRange(r: Range): string {
  const span = r.from === r.to ? `${r.from}` : `${r.from}-${r.to}`
  return r.side === 'old' ? `old ${span}` : span
}

const range = z
  .union([z.string(), z.number().int()])
  .describe('lines on the head: 12 or 12-30; a removed line is old 7, or old 7-9')

const path = z
  .string()
  .min(1)
  .refine((p) => !p.startsWith('/') && !p.startsWith('./') && !p.includes('\\'), {
    message: 'a path from the repository root, with forward slashes: src/app.ts',
  })
  .describe("a file's path from the repository root")

export const IndexHeader = z.strictObject({
  title: z
    .string()
    .min(1)
    .optional()
    .describe("the change's headline; the pull request's title when it is left out"),
  groups: z
    .array(z.string())
    .min(1)
    .describe('the group ids in reading order, each the name of a <group>.md beside index.md'),
})
export type IndexHeader = z.infer<typeof IndexHeader>

const Piece = z.strictObject({
  path,
  reason: z.string().min(1).describe('one line: what this file does for the group'),
  lines: z
    .array(range)
    .min(1)
    .optional()
    .describe("the ranges of the file this group shows; left out, every hunk of the file's diff"),
})

const Note = z.strictObject({
  path,
  lines: range.describe('the lines the note is about, inside one of the group’s pieces'),
  text: z.string().min(1).describe('what a reviewer should know about these lines'),
})

const Concern = z.strictObject({
  path,
  line: range.describe('the one line the concern is about: 12, or old 7 for a removed line'),
  text: z.string().min(1).describe('what might be wrong here, for the reviewer to judge'),
})

export const GroupHeader = z.strictObject({
  title: z.string().min(1).describe("the group's heading: the concept its pieces serve"),
  pieces: z.array(Piece).min(1).describe('the code the group shows, in reading order'),
  notes: z.array(Note).optional().describe('remarks drawn beside the lines they name'),
  concerns: z
    .array(Concern)
    .optional()
    .describe('lines the agent thinks a reviewer should look hard at, drawn as marks'),
})
export type GroupHeader = z.infer<typeof GroupHeader>

/** The record's terms, beside `index.md`. Optional: a record without it defines none. */
export const GLOSSARY_FILE = 'glossary.yaml'

/*
 * walkdown's shape, field for field, so an agent that has written one writes the other
 * unchanged.
 */
const GlossaryEntry = z.strictObject({
  term: z
    .string()
    .min(1)
    .describe(
      'the word or phrase as the record writes it; marked in its prose as a whole word, in any case',
    ),
  aliases: z
    .array(z.string().min(1))
    .min(1)
    .optional()
    .describe(
      'other ways the record writes the same thing, each matched as the term is; list every inflection the prose uses',
    ),
  definition: z
    .string()
    .min(1)
    .describe('what the term means in this change, in a sentence or two, for the reviewer'),
})

/** `glossary.yaml`: a list of terms, in the order the cover lists them. */
export const GlossaryFile = z.array(GlossaryEntry)
export type GlossaryFile = z.infer<typeof GlossaryFile>
