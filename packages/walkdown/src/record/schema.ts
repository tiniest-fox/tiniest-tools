import { z } from 'zod'

/*
 * The record format, with the description of every field — `walkdown reference` prints
 * these, so a description is written for the agent authoring a record, not for us.
 *
 * The vocabulary is wider than v1 renders. `kind: schema`, `axes` and `when` are in the
 * schema so the reference can say they exist and are refused, and so an agent that writes
 * one is told "not supported yet" by name rather than "unknown field". `unsupported.ts`
 * is where they are refused; this file only names them.
 */

export const FORMAT_VERSION = 1

/**
 * `path#n`, with an optional `:a-b` slice over the hunk's printed lines. Kept as a regex
 * rather than a parsed object so the YAML stays one string per reference.
 */
export const HUNK_REF = /^(?<file>[^#\s]+)#(?<index>\d+)(?::(?<from>\d+)-(?<to>\d+))?$/

const HunkRef = z
  .string()
  .regex(HUNK_REF, 'a hunk id looks like `src/a.ts#2` or `src/a.ts#2:12-30`')
  .describe(
    'A hunk id from `walkdown hunks <commit>`: the file path, `#`, and the hunk’s number within that file, with an optional `:from-to` slice over the hunk’s printed lines. Code is never pasted; the tool extracts it from git.',
  )

const Markdown = z.string().describe('Markdown. Write it as a YAML block scalar (`|`).')

const Prose = z
  .strictObject({
    type: z.literal('prose').describe('Names the block.'),
    text: Markdown.describe('The paragraph or list, as Markdown.'),
  })
  .meta({ title: 'prose', description: 'A paragraph or list. The plain block.' })

const Excerpt = z
  .strictObject({
    type: z.literal('excerpt').describe('Names the block.'),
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
      'Source text with its provenance: where it lives and whether it was captured or derived. The page draws the text as written, with nothing highlighted; the element’s title and claims say what matters in it.',
  })

const Table = z
  .strictObject({
    type: z.literal('table').describe('Names the block.'),
    columns: z.array(z.string()).min(1).describe('Column headings.'),
    rows: z.array(z.array(z.string())).describe('Rows; each has one cell per column, in Markdown.'),
    caption: z.string().optional().describe('One line under the table.'),
  })
  .meta({
    title: 'table',
    description: 'A table. Use it for figures, a timeline, or anything with attributes to compare.',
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
    type: z.literal('before-after').describe('Names the block.'),
    before: Side.describe('The text before the change.'),
    after: Side.describe('The same text after the change.'),
    how: z.string().optional().describe('How the two texts were produced.'),
  })
  .meta({
    title: 'before-after',
    description:
      'One text before and after the change, drawn whole and side by side (stacked on a phone), with nothing highlighted. The element’s title and claims say what to look at.',
  })

const Image = z
  .strictObject({
    type: z.literal('image').describe('Names the block.'),
    src: z
      .string()
      .describe(
        'A PNG or SVG file, by path relative to the record file. `check` fails when it is missing.',
      ),
    alt: z.string().describe('The sentence you would have written without the picture.'),
    caption: z.string().optional().describe('One line under the image.'),
  })
  .meta({
    title: 'image',
    description:
      'A drawing no other block can express: a screenshot, or an SVG you drew. Embedded HTML is not a block.',
  })

const HunksBlock = z
  .strictObject({
    type: z.literal('hunks').describe('Names the block.'),
    refs: z.array(HunkRef).min(1).describe('The hunks to show at this point.'),
  })
  .meta({
    title: 'hunks',
    description:
      'Code from the commit, inline in the detail. An element’s own `hunks:` field is the fold at its foot; this block puts hunks in the flow of the prose.',
  })

/*
 * A figure is one block from the same vocabulary, not a list: stacking two figures was
 * never designed. `prose` and `table` are not figures at all. `image` and `hunks` are, and
 * `unsupported.ts` refuses them here until a round designs how a stage draws them.
 */
const Figure = z
  .discriminatedUnion('type', [BeforeAfter, Excerpt, Image, HunksBlock])
  .describe(
    'The one thing to look at while reading this element, drawn under its title and line: a `before-after` of a text the change moved, or an `excerpt` shown as written. Exactly one block. `image` and `hunks` are not supported here yet; `check` refuses them.',
  )

export const Block = z
  .discriminatedUnion('type', [Prose, Excerpt, Table, BeforeAfter, Image, HunksBlock])
  .describe('One block of detail. The `type` field says which.')

const SpineKind = z
  .enum(['sections', 'flow', 'schema'])
  .describe(
    'How an element lays out its children; required when `items` is present. `sections` is an ordered list, the fallback. `flow` follows a value through stages: children are the stages in order, and `edges` may name the path. `schema` draws changed data shapes as field tables — not supported yet; `check` refuses it.',
  )

const Edges = z
  .array(z.tuple([z.string(), z.string()]))
  .describe(
    'For `flow` only: `[from, to]` pairs over the children’s ids. Leave it out and the children in order are the path. Only a straight line is supported yet; a fork or a join is refused by `check`.',
  )

const ExposesRow = z
  .strictObject({
    group: z
      .string()
      .describe(
        'The surface: UI, API, Prompt, On disk, Config, MCP, or whatever this codebase has.',
      ),
    where: z
      .string()
      .optional()
      .describe('The place on that surface: the screen, the endpoint, the file.'),
    what: z
      .string()
      .describe(
        'What this change puts there. For an untouched surface, say “Nothing.” and why in one sentence.',
      ),
    opens: z
      .string()
      .optional()
      .describe('The id of the element that makes it, so the row opens there.'),
    none: z
      .boolean()
      .optional()
      .describe(
        '`true` marks a surface this change leaves empty. Every surface is listed, including these.',
      ),
  })
  .meta({ title: 'Exposes row', description: 'One row of “What it exposes”.' })

const Headline = z
  .strictObject({
    before: Markdown.describe('What a person saw or did before the change, in a paragraph.'),
    after: Markdown.describe('The same after it.'),
    asked: Markdown.optional().describe(
      'What was asked for, when it differs from what shipped enough to say.',
    ),
  })
  .meta({
    title: 'Headline',
    description: 'The headline: before and after, and what was asked for.',
  })

const Page = z
  .strictObject({
    id: z.string().describe('Unique within the record.'),
    title: z.string().describe('States what the page holds.'),
    blocks: z.array(Block).describe('The page’s content.'),
  })
  .meta({
    title: 'Page',
    description:
      'A page of its own, opened over the page it belongs to and closed back to the same scroll position: the accounting rules, a figures table.',
  })

const When = z
  .record(z.string(), z.string())
  .describe(
    'Axis values under which this element is shown. Axes are not supported yet; `check` refuses this field.',
  )

const itemFields = {
  id: z
    .string()
    .describe(
      'Unique across the whole record. Notes and `exposes` rows anchor to it. Dots are fine: `step.lead`.',
    ),
  title: z
    .string()
    .describe(
      'States the answer; the question is implied. “The step prompt opens on the instruction”, not “What changed in step.md”.',
    ),
  line: z.string().optional().describe('One sentence under the title.'),
  figure: Figure.optional(),
  headline: Headline.optional().describe(
    'For an element that opens as a page of its own (one whose children have children): its own before and after.',
  ),
  exposes: z
    .array(ExposesRow)
    .optional()
    .describe(
      'For an element that opens as a page: every surface it touches, including the ones it leaves empty.',
    ),
  detail: z
    .array(Block)
    .optional()
    .describe(
      'The blocks behind this element: its worked example, its source text, its drawing. Drawn in the popout for a claim, in place for a stage, at the top of a page. A stage’s one text to look at goes in `figure` instead.',
    ),
  hunks: z
    .array(HunkRef)
    .optional()
    .describe(
      'The hunks this element accounts for, folded at its foot. `check` warns about hunks no element names.',
    ),
  kind: SpineKind.optional(),
  edges: Edges.optional(),
  when: When.optional(),
  pages: z
    .array(Page)
    .optional()
    .describe('For an element that opens as a page: pages of its own.'),
}

// Written out because zod cannot infer a recursive type; `| undefined` on each optional
// field is what `exactOptionalPropertyTypes` needs to accept zod's `.optional()`.
export interface Item {
  readonly id: string
  readonly title: string
  readonly line?: string | undefined
  readonly figure?: z.infer<typeof Figure> | undefined
  readonly headline?: z.infer<typeof Headline> | undefined
  readonly exposes?: z.infer<typeof ExposesRow>[] | undefined
  readonly detail?: z.infer<typeof Block>[] | undefined
  readonly hunks?: string[] | undefined
  readonly kind?: z.infer<typeof SpineKind> | undefined
  readonly edges?: [string, string][] | undefined
  readonly when?: globalThis.Record<string, string> | undefined
  readonly pages?: z.infer<typeof Page>[] | undefined
  readonly items?: Item[] | undefined
}

export const Item: z.ZodType<Item> = z
  .strictObject({
    ...itemFields,
    get items() {
      return z
        .array(Item)
        .optional()
        .describe(
          'Children, laid out by `kind`. An element with children is a stage drawn in place with its children as claims, each opening a popout; an element whose children have children opens as a page of its own, with a card where it sits.',
        )
    },
  })
  .meta({
    title: 'Element',
    description:
      'An element of the record: a stage of a flow, a step within one, a change within a bundle, a section. Every level of the tree is one of these.',
  })

const SetAside = z
  .strictObject({
    what: z.string().describe('The alternative.'),
    why: z.string().describe('What ruled it out.'),
  })
  .meta({ title: 'Set aside', description: 'An alternative that was not taken.' })

const noteFields = {
  id: z.string().describe('Unique across the record.'),
  on: z
    .array(z.string())
    .describe(
      'Ids of the elements this note concerns. It is drawn on each, and collected on the page for its kind. Empty means the record as a whole.',
    ),
  title: z.string().describe('One line.'),
}

const Decision = z
  .strictObject({
    ...noteFields,
    kind: z.literal('decision').describe('Names the kind of note.'),
    chosen: z.string().describe('What was chosen.'),
    setAside: z.array(SetAside).describe('What was not, and why.'),
    costs: z.string().optional().describe('What the choice gives up.'),
  })
  .meta({
    title: 'decision',
    description: 'A choice made along the way: chosen against set aside.',
  })

const Drift = z
  .strictObject({
    ...noteFields,
    kind: z.literal('drift').describe('Names the kind of note.'),
    plan: z.string().describe('What the plan said.'),
    shipped: z.string().describe('What shipped instead.'),
    foundBy: z.string().optional().describe('Who or what noticed the difference.'),
  })
  .meta({ title: 'drift', description: 'Where the work moved from the plan.' })

const Open = z
  .strictObject({
    ...noteFields,
    kind: z.literal('open').describe('Names the kind of note.'),
    body: z.string().describe('What is unfinished or unknown.'),
    settles: z.string().optional().describe('What would settle it.'),
  })
  .meta({ title: 'open', description: 'Something left unfinished.' })

const Warning = z
  .strictObject({
    ...noteFields,
    kind: z.literal('warning').describe('Names the kind of note.'),
    hides: z.string().optional().describe('Where a fault would hide.'),
    notice: z.string().optional().describe('How you would notice it.'),
    notCovered: z
      .boolean()
      .optional()
      .describe(
        '`true` when the warning is that nothing tests this. Anchor it to the element whose evidence is missing.',
      ),
    body: z.string().optional().describe('Anything the fields above do not carry.'),
  })
  .meta({ title: 'warning', description: 'Where a bug would hide, or what nothing covers.' })

const Info = z
  .strictObject({
    ...noteFields,
    kind: z.literal('info').describe('Names the kind of note.'),
    body: z.string().describe('The thing worth knowing.'),
  })
  .meta({ title: 'info', description: 'Worth knowing, and none of the other kinds.' })

export const Note = z
  .discriminatedUnion('kind', [Decision, Drift, Open, Warning, Info])
  .describe('A note anchored to one or more elements. The `kind` field says which shape it has.')

export const NOTE_KINDS = ['decision', 'drift', 'open', 'warning', 'info'] as const
export type NoteKind = (typeof NOTE_KINDS)[number]

const Axes = z
  .record(z.string(), z.array(z.string()))
  .describe(
    'Independent axes, each a closed list of values. Not supported yet; `check` refuses this field.',
  )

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
    axes: Axes.optional(),
    notes: z
      .array(Note)
      .optional()
      .describe('Notes by kind, anchored to elements anywhere in the tree.'),
    ...itemFields,
    kind: SpineKind,
    get items() {
      return z.array(Item).min(1).describe('The top-level elements.')
    },
  })
  .meta({
    title: 'Record',
    description:
      'A walkdown: one record of one change, or a bundle of records. The root is an element like any other, with the commit and the notes beside it.',
  })

export type Walkdown = z.infer<typeof Walkdown>
export type Block = z.infer<typeof Block>
export type Figure = z.infer<typeof Figure>
export type Note = z.infer<typeof Note>
export type ExposesRow = z.infer<typeof ExposesRow>
export type Page = z.infer<typeof Page>
export type Headline = z.infer<typeof Headline>
