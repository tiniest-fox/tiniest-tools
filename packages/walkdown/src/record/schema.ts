import { z } from 'zod'
import { FORMAT_VERSION, HUNK_REF, NOTE_KINDS } from './vocabulary.ts'

/*
 * The record format, with the description of every field — `walkdown reference` prints
 * these, so a description is written for the agent authoring a record, not for us.
 *
 * A record is a tree of claims. The schema names only what the page draws: a field the
 * format does not name is an error that names it (`claims[0].detail: not a field here`),
 * so a record written against an older format is told which line to change. `GLOSSARY.md`
 * fixes the words used here.
 */

const HunkRef = z
  .string()
  .regex(HUNK_REF, 'a hunk id looks like `src/a.ts#2` or `src/a.ts#2:12-30`')
  .describe(
    'A hunk id from `walkdown hunks <commit>`: the file path, `#`, and the hunk’s number within that file, with an optional `:from-to` slice over the hunk’s printed lines. Code is never pasted; the tool extracts it from git.',
  )

const Markdown = z
  .string()
  .describe(
    'Markdown (CommonMark with GFM: paragraphs, lists, bold, code, tables). Raw HTML is shown as text, never rendered. Write it as a YAML block scalar (`|`).',
  )

const Excerpt = z
  .strictObject({
    type: z.literal('excerpt').describe('Names the figure.'),
    text: z
      .string()
      .describe('The source text, verbatim: a log line, a prompt, a config file, a JSON object.'),
    src: z
      .enum(['captured', 'derived'])
      .describe(
        '`captured` is text taken from a real run or file. `derived` was worked out by reading the code and is marked as such on the page.',
      ),
    where: z
      .string()
      .describe('Where this text lives or came from: the file, the log line, the store.'),
    how: z.string().optional().describe('How it was obtained or made, in one sentence.'),
  })
  .meta({
    title: 'excerpt',
    description:
      'Source text with its provenance: where it lives and whether it was captured or derived. The page draws the text as written, with nothing highlighted; the claim’s title and line say what matters in it.',
  })

const Table = z
  .strictObject({
    type: z.literal('table').describe('Names the figure.'),
    columns: z.array(z.string()).min(1).describe('Column headings.'),
    rows: z.array(z.array(z.string())).describe('Rows; each has one cell per column, in Markdown.'),
    caption: z.string().optional().describe('One line under the table.'),
  })
  .meta({
    title: 'table',
    description: 'A table: a timeline, a list of surfaces, or anything with attributes to compare.',
  })

const Side = z
  .strictObject({
    text: z.string().describe('The whole text on this side, verbatim. Elide with a `[…]` line.'),
    where: z
      .string()
      .describe(
        'Where this side’s text came from: the file and commit, the log line, the store. Drawn under the side’s label.',
      ),
  })
  .meta({
    title: 'Side',
    description: 'One side of a before-after: its text and where it came from.',
  })

const BeforeAfter = z
  .strictObject({
    type: z.literal('before-after').describe('Names the figure.'),
    before: Side.describe('The text before the change.'),
    after: Side.describe('The same text after the change.'),
    how: z.string().optional().describe('How the two texts were produced.'),
  })
  .meta({
    title: 'before-after',
    description:
      'One text before and after the change, drawn whole and side by side (stacked on a phone), with nothing highlighted. The claim’s title and line say what to look at.',
  })

const Image = z
  .strictObject({
    type: z.literal('image').describe('Names the figure.'),
    src: z
      .string()
      .describe(
        'A PNG, JPEG, GIF, WebP or SVG file, by path relative to the record file. `check` fails when it is missing, and `build` embeds it in the page.',
      ),
    alt: z.string().describe('The sentence you would have written without the picture.'),
    caption: z.string().optional().describe('One line under the image.'),
  })
  .meta({
    title: 'image',
    description:
      'A drawing no other figure can express: a screenshot, or an SVG you drew. Embedded HTML is not a figure.',
  })

const Hop = z
  .strictObject({
    from: z.string().describe('The step the hop leaves: one of this flow’s `steps`.'),
    to: z
      .string()
      .describe(
        'The step the hop reaches. A hop back to a step on the way to `from` is a loop, drawn dashed.',
      ),
    label: z
      .string()
      .optional()
      .describe(
        'A word or two for the branch: `artifact`, `send back`. Written on the arrow, and on the step it leads to.',
      ),
  })
  .meta({ title: 'Hop', description: 'An arrow from one step of a flow to another.' })

const Flow = z
  .strictObject({
    type: z.literal('flow').describe('Names the figure.'),
    steps: z
      .array(z.string())
      .min(2)
      .describe(
        'Ids of this claim’s own supporting claims, each once. The first is the start. Supporting claims left out are drawn after the body, under “Not in the flow”.',
      ),
    hops: z
      .array(Hop)
      .optional()
      .describe(
        'The arrows between steps. Leave them out and the steps are joined in the order listed. Every step has to be reachable from the start; no hop joins a step to itself, and none is written twice.',
      ),
  })
  .meta({
    title: 'flow',
    description:
      'A value followed through some of this claim’s supporting claims, its steps, with hops between them. A flow with no fork, join or loop is drawn as a numbered rail; anything else as a map beside the steps. A claim has at most one flow.',
  })

const Figure = z
  .discriminatedUnion('type', [BeforeAfter, Excerpt, Table, Image, Flow])
  .describe('A figure: something to look at. The `type` field says which.')

export const Block = z
  .union([Markdown, Figure])
  .describe('One block of a body: a string is markdown, an object is a figure.')

const claimFields = {
  id: z
    .string()
    .describe(
      'Unique across the whole record. Notes, flow steps and hops name it, and the page prints it as the claim’s address. Dots are fine: `step.lead`.',
    ),
  title: z
    .string()
    .describe(
      'States the answer; the question is implied. “The step prompt opens on the instruction”, not “What changed in step.md”. Backtick code is the only markdown drawn in it.',
    ),
  line: z
    .string()
    .optional()
    .describe('One sentence under the title. Backtick code is the only markdown drawn in it.'),
  body: z
    .array(Block)
    .optional()
    .describe(
      'What the claim says and shows, in order: strings of markdown and figures (`before-after`, `excerpt`, `table`, `image`, `flow`). Drawn on the claim’s page under its title.',
    ),
  code: z
    .array(HunkRef)
    .optional()
    .describe(
      'The hunks this claim accounts for, folded by file at the foot of its page. `check` warns about hunks no claim names.',
    ),
}

// Written out because zod cannot infer a recursive type; `| undefined` on each optional
// field is what `exactOptionalPropertyTypes` needs to accept zod's `.optional()`.
export interface Claim {
  readonly id: string
  readonly title: string
  readonly line?: string | undefined
  readonly body?: Block[] | undefined
  readonly code?: string[] | undefined
  readonly claims?: Claim[] | undefined
}

export const Claim: z.ZodType<Claim> = z
  .strictObject({
    ...claimFields,
    get claims() {
      return z
        .array(Claim)
        .optional()
        .describe(
          'Supporting claims: each is drawn as a row on this claim’s page and opens its own page over it. A flow in the body names some of them as its steps.',
        )
    },
  })
  .meta({
    title: 'Claim',
    description:
      'A statement with what supports it: its body, its code, and the claims under it. Every node of the record is one of these, and each has exactly one parent.',
  })

export type NoteKind = (typeof NOTE_KINDS)[number]

/*
 * One shape for every kind. The kind decides the icon and the hue; what the note says is
 * the author's markdown, in whatever order suits it. Per-kind fields (`chosen`, `plan`, `settles` …) were a form to fill in, and a form
 * reads as one on the page.
 */
export const Note = z
  .strictObject({
    id: z.string().describe('Unique across the record.'),
    kind: z
      .enum(NOTE_KINDS)
      .describe(
        '`decision`: a choice made along the way — say what was chosen, what was set aside and why, and what it gives up. `drift`: where the work moved from the plan — what the plan said, what shipped, and who noticed. `open`: something left unfinished or unknown, and what would settle it. `warning`: where a bug would hide and how you would notice, or what nothing tests. `info`: worth knowing, and none of the others.',
      ),
    on: z
      .array(z.string())
      .describe(
        'Ids of the claims this note concerns. It is drawn on each. Empty means the record as a whole, drawn on the top page.',
      ),
    title: z.string().describe('One line. Backtick code is the only markdown drawn in it.'),
    body: Markdown.describe(
      'What the note says, as markdown (CommonMark with GFM: paragraphs, lists, bold, code, tables). Raw HTML is shown as text, never rendered. Bold run-ins (`**Set aside:**`) are a good way to carry what a kind asks for.',
    ),
  })
  .meta({
    title: 'Note',
    description:
      'A note anchored to one or more claims: its kind, a one-line title and a markdown body.',
  })

export const Walkdown = z
  .strictObject({
    walkdown: z.literal(FORMAT_VERSION).describe('The format version. Always 1 for now.'),
    commit: z
      .string()
      .regex(/^[0-9a-f]{40}$/, 'the full 40-character SHA')
      .describe(
        'The merged commit, as its full SHA. Hunk ids are resolved against it, so write the record after the merge.',
      ),
    questions: z
      .array(z.string())
      .optional()
      .describe(
        'The questions this record promises to answer, agreed with the person. The page never shows them; the crit reads them.',
      ),
    notes: z
      .array(Note)
      .optional()
      .describe('Notes by kind, anchored to claims anywhere in the tree.'),
    ...claimFields,
    get claims() {
      return z
        .array(Claim)
        .min(1)
        .describe('The supporting claims of the central claim, drawn as rows on the top page.')
    },
  })
  .meta({
    title: 'Record',
    description:
      'A walkdown: one record of one change. The root is the central claim, drawn as the top page, with the commit and the notes beside it.',
  })

export type Walkdown = z.infer<typeof Walkdown>
export type Block = z.infer<typeof Block>
export type Figure = z.infer<typeof Figure>
export type Flow = z.infer<typeof Flow>
export type Note = z.infer<typeof Note>
