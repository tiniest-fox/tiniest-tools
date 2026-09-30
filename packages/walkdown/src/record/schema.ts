import { z } from 'zod'
import { CHANGE_KINDS, CLAIM_KINDS, FORMAT_VERSION, HUNK_REF, LINE_RANGE } from './vocabulary.ts'

/*
 * The record format, with the description of every field — `walkdown reference` prints
 * these, so a description is written for the agent authoring a record, not for us.
 *
 * A record is a tree of claims. The schema names only what the page draws: a field the
 * format does not name is an error that names it (`step.md:4  detail: not a field here`),
 * so a record written against an older format is told which line to change. `GLOSSARY.md`
 * fixes the words used here.
 */

const HunkRef = z
  .string()
  .regex(HUNK_REF, 'a hunk id looks like `src/a.ts#2`, `src/a.ts#2:12-30` or `src/a.ts#2:4-6,9`')
  .describe(
    'A hunk id from `walkdown hunks <commit>`: the file path, `#`, and the hunk’s number within that file, with an optional slice over the hunk’s printed lines, as `walkdown hunks` numbers them: `:12-30`, or several ranges in order, `:4-6,9,12-14`. Lines left out between two ranges are drawn as `⋯`; write an id with a comma as a `- ` list item or in quotes, since a `[...]` list splits at commas. Code is never pasted; the tool extracts it from git.',
  )

// In the assembled record `type` names the figure; a claim file writes it as the fence's
// second word instead, so the reference leaves it out of each figure's fields.
const FIGURE_TYPE = 'Names the figure: the second word of its fence, ```` ```yaml flow ````.'

// Every markdown field says it, since an author writing one field reads only that one.
const REFERENCE =
  'A link to `#` and a claim’s id is a reference, `[the size guard](#guard.size)`: it may name any claim in the record, and a click opens that claim.'

const Markdown = z
  .string()
  .describe(
    `Markdown (CommonMark with GFM: paragraphs, lists, bold, code, tables). Raw HTML is shown as text, never rendered. In a claim file it is the prose between figure fences. ${REFERENCE}`,
  )

// A short piece of markdown in a header or a figure: a line, a caption, a `how`, a cell.
const SHORT_MARKDOWN = `Markdown, lists included. A list needs a \`|\` block scalar, because \`>-\` folds line breaks into spaces. ${REFERENCE}`

// The same switch on `excerpt` and `before-after`: one field to learn, not a figure.
const WHITESPACE =
  'Write `shown` to draw invisible characters as glyphs — `·` a space, `→` a tab, `␍` a carriage return, `␊` a line feed, `⍽` a no-break space — and each text’s size in bytes.'
const ESCAPES =
  ' A claim file’s line endings are read as `\\n`, so a `\\r` reaches the text only as an escape in a double-quoted string: `text: "First\\r\\nSecond"`.'

const Excerpt = z
  .strictObject({
    type: z.literal('excerpt').describe(FIGURE_TYPE),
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
    how: z
      .string()
      .optional()
      .describe(
        `How it was obtained or made, in one sentence, drawn as a caption. ${SHORT_MARKDOWN}`,
      ),
    whitespace: z
      .literal('shown')
      .optional()
      .describe(`${WHITESPACE} Leave it out to draw the text as written.${ESCAPES}`),
  })
  .meta({
    title: 'excerpt',
    description:
      'Source text with its provenance: where it lives and whether it was captured or derived. The page draws the text as written, with nothing highlighted, or with its invisible characters shown; the claim’s title and line say what matters in it.',
  })

const Table = z
  .strictObject({
    type: z.literal('table').describe(FIGURE_TYPE),
    columns: z
      .array(z.string())
      .min(1)
      .describe(
        'Column headings. `Backtick` code draws as code. Leave every heading empty for a table with no heading row.',
      ),
    rows: z
      .array(z.array(z.string()))
      .describe(`Rows; each has one cell per column. ${SHORT_MARKDOWN}`),
    caption: z.string().optional().describe(`One line under the table. ${SHORT_MARKDOWN}`),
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
    type: z.literal('before-after').describe(FIGURE_TYPE),
    before: Side.describe('The text before the change.'),
    after: Side.describe('The same text after the change.'),
    how: z
      .string()
      .optional()
      .describe(`How the two texts were produced, drawn as a caption. ${SHORT_MARKDOWN}`),
    whitespace: z
      .literal('shown')
      .optional()
      .describe(
        `${WHITESPACE} The characters one side has and the other does not are marked, from a character diff walkdown works out: use it when the change is in characters you cannot see, such as a line ending. Leave it out to draw both texts as written, with nothing marked.${ESCAPES}`,
      ),
  })
  .meta({
    title: 'before-after',
    description:
      'One text before and after the change, drawn whole and side by side (stacked on a phone), with nothing highlighted unless `whitespace` is `shown`. The claim’s title and line say what to look at. To say in your own words what was so before and what is so after, use `shift`.',
  })

// A panel is prose the author writes, not quoted text, so it is markdown rather than a
// `Side`: nothing else belongs to it, and an object would make every author write `text:`.
const PANEL = `Markdown. Write it as a \`>-\` block scalar, because in plain YAML \` #\` starts a comment and a leading backtick is refused; a list needs \`|\`, because \`>-\` folds line breaks into spaces. ${REFERENCE}`

const Shift = z
  .strictObject({
    type: z.literal('shift').describe(FIGURE_TYPE),
    before: z.string().describe(`What was so before this change, in a sentence or two. ${PANEL}`),
    after: z.string().describe(`What is so after this change, in a sentence or two. ${PANEL}`),
  })
  .meta({
    title: 'shift',
    description:
      'A short summary of what this change moved: a Before panel and an After panel joined by an arrow, side by side (stacked on a phone). The labels are fixed, so write no bold Before. or After. lead-in. It means before and after this change and nothing else. To show one text as it was and as it is, verbatim, use `before-after`.',
  })

const Image = z
  .strictObject({
    type: z.literal('image').describe(FIGURE_TYPE),
    src: z
      .string()
      .describe(
        'A PNG, JPEG, GIF, WebP or SVG file, by path relative to the claim file the figure is in. `check` fails when it is missing, and `build` embeds it in the page.',
      ),
    alt: z.string().describe('The sentence you would have written without the picture.'),
    caption: z.string().optional().describe(`One line under the image. ${SHORT_MARKDOWN}`),
  })
  .meta({
    title: 'image',
    description:
      'A drawing no other figure can express: a screenshot, or an SVG you drew. Embedded HTML is not a figure. For several screenshots of one change, use `gallery`.',
  })

const Shot = z
  .strictObject({
    label: z
      .string()
      .min(1)
      .describe(
        'What tells this shot from the others in its group, in a few words: `businesses · 1440`, `empty`. Drawn over the picture in mono capitals.',
      ),
    src: z
      .string()
      .describe(
        'A PNG, JPEG, GIF, WebP or SVG file, by path relative to the claim file the figure is in. `check` fails when it is missing, and `build` embeds it in the page.',
      ),
    alt: z.string().describe('The sentence you would have written without the picture.'),
    caption: z
      .string()
      .optional()
      .describe(
        `What to look at in this shot, drawn under it when it is opened full screen; the gallery itself shows no per-shot caption. ${SHORT_MARKDOWN}`,
      ),
  })
  .meta({
    title: 'Shot',
    description: 'One screenshot in a gallery group: its label, its file and its alt.',
  })

const ShotGroup = z
  .strictObject({
    name: z
      .string()
      .min(1)
      .describe(
        'What the group’s shots have in common, in a few words: `Scrolling`, `At 390px`. Drawn as the group’s heading in mono capitals, with its count of shots.',
      ),
    caption: z
      .string()
      .optional()
      .describe(`One line under the group’s heading. ${SHORT_MARKDOWN}`),
    shots: z
      .array(Shot)
      .min(1)
      .describe('The group’s shots in order: three across on a wide page, one across on a phone.'),
  })
  .meta({
    title: 'Shot group',
    description: 'A named set of shots in a gallery.',
  })

const Gallery = z
  .strictObject({
    type: z.literal('gallery').describe(FIGURE_TYPE),
    groups: z
      .array(ShotGroup)
      .min(1)
      .describe(
        'The groups, in order, each under its own heading. Group by what the shots show together — a state, a width — so the heading says it once. A single group is fine.',
      ),
  })
  .meta({
    title: 'gallery',
    description:
      'A set of screenshots of one change, in named groups: widths, states, before and after. A click on a shot opens it full screen, where the arrow keys step through every shot of the gallery in the order written and the picture can be seen at one file pixel per screen pixel. For one picture, use `image`.',
  })

const Annotation = z
  .strictObject({
    lines: z
      .union([z.int().positive(), z.string().regex(LINE_RANGE, 'lines look like `30-31`, or `30`')])
      .describe(
        'The lines it is about, as `walkdown hunks` numbers the hunk’s printed lines: `30-31`, or one line, `30`. They are inside the snippet’s slice. The page tags the row with the file’s own line numbers, `L91–92`, and lights these lines when the row is pointed at.',
      ),
    claim: z
      .string()
      .describe(
        'One of this claim’s supporting claims, drawn as its row beside the code, which stays pinned as the rows scroll past and lights these lines while the row is read, as a flow’s map follows its steps: it is not drawn again under the rows, and it may not also be a flow step or another annotation’s claim.',
      ),
  })
  .meta({
    title: 'Annotation',
    description: 'A supporting claim tied to a range of a snippet’s lines.',
  })

const Snippet = z
  .strictObject({
    type: z.literal('snippet').describe(FIGURE_TYPE),
    code: z
      .array(HunkRef)
      .min(1)
      .describe(
        'The code to show, each hunk id drawn as a block of its own. A slice cuts the hunk to the lines doing the work, and `⋯` stands for lines left out between its ranges. With `annotations`, name one.',
      ),
    annotations: z
      .array(Annotation)
      .min(1)
      .optional()
      .describe(
        'Supporting claims tied to ranges of the lines, drawn as their rows beside the code (under it on a phone), in the order of their lines, whatever order they are written in. Leave them out for plain code between two paragraphs.',
      ),
  })
  .meta({
    title: 'snippet',
    description:
      'Code from the commit, drawn as it is after the change: removed lines left out, added lines on a green tint, the file’s line numbers beside them, and a `code | diff` switch in the head that shows the change. The text comes from git, never from the record. With `annotations` it is an annotated snippet: the code pinned on the left, and beside it a claim for each range it explains, which lights that range as the reader reaches it.',
  })

const StepCode = z
  .strictObject({
    lines: z
      .array(HunkRef)
      .min(1)
      .describe(
        'The step’s code: hunk ids, sliced to what the step does. Drawn in full under the step’s row in a rail, a map’s reading column and a fan.',
      ),
    key: z
      .array(HunkRef)
      .min(1)
      .optional()
      .describe(
        'One to three of those lines that do the work, as hunk ids again: each one a hunk `lines` names, and inside its slice. A map’s station draws them under its title, and grows to hold them; on a phone they sit in a box under the stop bar. Leave it out and the station stays a compact box with no code.',
      ),
  })
  .meta({
    title: 'Step code',
    description: 'The code a flow step runs: all of it, and the key lines a map shows.',
  })

const Hop = z
  .strictObject({
    from: z
      .string()
      .describe(
        'The step the hop leaves: one of this flow’s `steps`, by its claim id or a label step’s `label`.',
      ),
    to: z
      .string()
      .describe(
        'The step the hop reaches, named as `from` names one. A hop back to a step on the way to `from` is a loop, drawn dashed.',
      ),
    label: z
      .string()
      .optional()
      .describe(
        'A word or two for the branch: `artifact`, `send back`. Written on the arrow, and on the step it leads to.',
      ),
  })
  .meta({ title: 'Hop', description: 'An arrow from one step of a flow to another.' })

const LabelStep = z
  .strictObject({
    label: z
      .string()
      .describe(
        'The words on the step, drawn in mono: a value such as `manual_edit = true`, or a point the flow passes that no claim is about. Hops name the step by these words, so no other step of the flow may use them.',
      ),
    where: z
      .string()
      .optional()
      .describe(
        'Where the value lives or comes from, drawn under the label: `app/models/document.rb:88`.',
      ),
    claim: z
      .string()
      .optional()
      .describe(
        'One of this claim’s supporting claims, whose page a click on the label opens. It may not also be a step, and it may not be a leaf, which has no page to open. It counts as in the flow, so it is not drawn under “Not in the flow”. Leave it out and the label opens nothing.',
      ),
  })
  .meta({
    title: 'Label step',
    description:
      'A flow step that is words rather than a claim: the value a fan starts from, or a point the flow passes. It has no number, no address and no evidence, and opens nothing unless it names a `claim`. In a rail it is an unnumbered row; on a map, a station with no address.',
  })

/** A flow step: a supporting claim's id, or a label. */
export type FlowStep = z.infer<typeof LabelStep> | string

const Span = z
  .strictObject({
    name: z
      .string()
      .describe(
        'What the scope is, a word or two: `transaction`, `Document#save`. Drawn in mono on a tab in the box’s top edge. No other span of the flow may use it.',
      ),
    line: z
      .string()
      .optional()
      .describe(
        'A short line after the name on the tab: `logidze.meta set`. The map’s tab drops it, and a long one is cut short with an ellipsis.',
      ),
    steps: z
      .array(z.string())
      .min(1)
      .describe(
        'The steps it holds, each named as a hop names one: a run of steps next to each other in reading order, with nothing between them left out. On a map it holds whole ranks, so a step drawn beside one it holds is held too: a span cannot hold one side of a fork and not the other.',
      ),
  })
  .meta({
    title: 'Span',
    description:
      'A scope some steps of a flow run inside, such as a database transaction: drawn as a box around them, named on a tab. A span may sit inside another, and the two may share a first or last step; spans that only partly overlap are refused.',
  })

export type FlowSpan = z.infer<typeof Span>

// A payload file is named as an image is: by path, relative to the claim file.
const PAYLOAD_PATH =
  'A payload file, by path relative to the claim file the flow is in: `payloads/crlf-edit.yaml`. Its fields are under [Payload file](#payload-file). `check` fails when it is missing and reads it with the record.'

const LensHop = z
  .strictObject({
    from: z.string().describe('The step the hop leaves, named as a hop of the flow names it.'),
    to: z.string().describe('The step the hop reaches.'),
  })
  .meta({
    title: 'Lens hop',
    description:
      'One of the flow’s hops, lit under the lens: its `from` and `to`, without its label.',
  })

const Lens = z
  .strictObject({
    name: z
      .string()
      .describe(
        'What the lens picks out, a few words: `CRLF edit`, `what broke`. Drawn on its button above the flow. No other lens of the flow may use it.',
      ),
    steps: z
      .array(z.string())
      .min(1)
      .describe(
        'The steps it lights, each named as a hop names one. They need not be a connected route: on a fan they are readers, and the start is always lit.',
      ),
    hops: z
      .array(LensHop)
      .min(1)
      .optional()
      .describe(
        'The hops it lights, each one of the flow’s hops between two of its steps. Leave them out and it lights the hops its payload’s stages take, or with no payload every hop whose two ends it lights. Write them when a fork rejoins and the case took one side: lighting both ends would light the other side too.',
      ),
    payload: z.string().optional().describe(`The data this lens carries. ${PAYLOAD_PATH}`),
  })
  .meta({
    title: 'Lens',
    description:
      'A named subset of a flow that a reader picks from the buttons above it: its steps and hops stay lit on the map and the rest fade, and the column draws only its steps. `START` marks its first step in reading order and `END` each lit step with no lit hop out; a fan has no `START`. It may carry one payload.',
  })

const Flow = z
  .strictObject({
    type: z.literal('flow').describe(FIGURE_TYPE),
    steps: z
      .array(z.union([z.string(), LabelStep]))
      .min(2)
      .describe(
        'The steps, in order: each the id of one of this claim’s own supporting claims, once, or a label step. The first is the start. Supporting claims left out are drawn after the body, under “Not in the flow”.',
      ),
    hops: z
      .array(Hop)
      .optional()
      .describe(
        'The arrows between steps. Leave them out and the steps are joined in the order listed. Every step has to be reachable from the start; no hop joins a step to itself, and none is written twice.',
      ),
    spans: z
      .array(Span)
      .optional()
      .describe(
        'Scopes over runs of steps, each drawn as a box around the steps it holds: a transaction, a lock, a request. A span that holds another is drawn around it; of two that hold the same steps, the one written first is drawn outside. A flow shaped as a fan that has spans is drawn as a map.',
      ),
    lenses: z
      .array(Lens)
      .min(1)
      .optional()
      .describe(
        'Named subsets of the flow a reader can pick, each drawn as a button above it; the first is picked when the page opens. Use them in place of a table that traces inputs through the flow. Leave them out and the whole flow is its one lens, with no buttons.',
      ),
    payload: z
      .string()
      .optional()
      .describe(
        `The data the whole flow carries, when it has no \`lenses\`: with lenses, each lens names its own. ${PAYLOAD_PATH}`,
      ),
    code: z
      .record(z.string(), StepCode)
      .optional()
      .describe(
        'The code each step runs, by the step’s name as a hop names it: `guard.size: { lines: [app/x.rb#2:30-33], key: [app/x.rb#2:33] }`. A step left out draws no code.',
      ),
  })
  .meta({
    title: 'flow',
    description:
      'A value followed through some of this claim’s supporting claims, its steps, with hops between them. A flow with no fork, join or loop is drawn as a numbered rail. A flow whose first step has a hop to every other step, with no hop anywhere else and no hop labelled, is drawn as a fan: one value and everything that reads it, the start pinned beside its readers, which are unnumbered and in the order written; a `breaking` reader is one the value damages. Anything else, and a fan with `spans`, is drawn as a map beside the steps. A claim has at most one flow.',
  })

/*
 * A payload is data followed through a flow, in a YAML file of its own: real payloads run
 * to tens of lines a step, which would bury the flow's fence. `data` is any JSON value.
 */
const PayloadInput = z
  .strictObject({
    value: z
      .string()
      .optional()
      .describe(
        'The value going in, as one short line of mono: `` `raw: "First\\r\\nThird"` ``. Backtick code is the only markdown drawn in it.',
      ),
    data: z
      .json()
      .optional()
      .describe('The payload going in: any JSON value, written as YAML. Drawn pretty-printed.'),
  })
  .meta({
    title: 'Payload input',
    description: 'What enters the flow, drawn as `IN` beside `START`.',
  })

const PayloadStage = z
  .strictObject({
    step: z
      .string()
      .describe(
        'The step this stage is the payload after, named as a hop names one. It is in the lens, and a hop from an earlier stage’s step reaches it. A step taken twice, round a loop, is two stages: each pass is its own. Keep a stage at every lit step the payload passes, including a second pass that repeats the first.',
      ),
    does: z
      .string()
      .optional()
      .describe(
        `What the step does to the payload, or decides about it, in a sentence under the value. ${SHORT_MARKDOWN}`,
      ),
    value: z
      .string()
      .optional()
      .describe(
        'The value as it leaves the step, as one short line of mono. Backtick code is the only markdown drawn in it.',
      ),
    data: z
      .json()
      .optional()
      .describe(
        'The whole payload as it leaves the step: any JSON value, written as YAML. It is drawn diffed against the payload the step received. Leave it out when the step changes nothing.',
      ),
  })
  .meta({
    title: 'Payload stage',
    description:
      'The payload after one step. Stages are in the order the payload travels, and a stage’s place in that order is what the page goes by.',
  })

/** A payload file: its own YAML file beside a claim, named by a flow or a lens. */
export const PayloadFile = z
  .strictObject({
    input: PayloadInput.optional().describe('What goes in.'),
    stages: z
      .array(PayloadStage)
      .min(1)
      .describe(
        'The payload after each step it passes, in the order it passes them. It is diffed against the stage whose step hands it on: on a chain the stage before, on a fan the input.',
      ),
    outcome: z
      .string()
      .optional()
      .describe(`What came of it, drawn as \`OUT\` after the last stage. ${SHORT_MARKDOWN}`),
  })
  .meta({
    title: 'Payload file',
    description:
      'Example data followed through a flow: what goes in, the payload after each step, and what comes out. A YAML file of its own, not a claim file, beside the claim whose flow names it; a folder holding only payload files is not a claim. The page reads it in the lens’s column: the input under `START`, each stage under its step’s row and before its code, with only what changed drawn and the rest folded, and the outcome after `END`. Round a loop, the column reads on under a `pass 2` band.',
  })

export type Payload = z.infer<typeof PayloadFile>

export const GlossaryEntry = z
  .strictObject({
    term: z
      .string()
      .min(1)
      .describe(
        'The word or phrase, as the record writes it: `manual_edit`, `source sync`. It is matched wherever the page draws prose, as a whole word and in any case. Code-styled on the glossary page when it looks like an identifier.',
      ),
    aliases: z
      .array(z.string().min(1))
      .min(1)
      .optional()
      .describe(
        'Other ways the record writes the same thing, each matched as the term is: `[manually edited, manual edit]`. Only these are matched, never a looser form, so list each inflection the prose uses. A word may belong to one entry only.',
      ),
    definition: z
      .string()
      .min(1)
      .describe(
        `What the term means here, in a sentence or two, for a reader who knows the codebase but not this area. Shown in the card over a marked word and on the glossary page. ${SHORT_MARKDOWN}`,
      ),
  })
  .meta({
    title: 'Glossary term',
    description:
      'One word the record defines. `glossary.yaml`, beside the root `index.md`, is a YAML list of these; leave the file out for a record with no terms. The page marks every occurrence of a term or an alias in its prose with a dotted underline: titles, lines, context, bodies, captions, `how`, table cells, the header and a payload’s `does`, and an inline code span whose whole text is a term. Code, map stations and hop labels are never marked. Hover shows the definition, a tap does on a phone, and the glossary page lists every term with the claims that use it. `check` refuses a word two entries claim and warns about a term the record never uses.',
  })

export type GlossaryEntry = z.infer<typeof GlossaryEntry>

/** `glossary.yaml`: the record's terms, in the order the glossary page lists them. */
export const GlossaryFile = z.array(GlossaryEntry)

const FIGURE_LIST = [BeforeAfter, Shift, Excerpt, Snippet, Table, Image, Gallery, Flow] as const

export const Figure = z
  .discriminatedUnion('type', FIGURE_LIST)
  .describe('A figure: something to look at. The `type` field says which.')

/** Every figure by its type, for the reference, which documents each as a fence. */
export const FIGURES: readonly { readonly type: string; readonly schema: z.ZodObject }[] =
  FIGURE_LIST.map((schema) => ({ type: schema.shape.type.value, schema }))

/** The figure types: what a fence's second word may be. */
export const FIGURE_TYPES: readonly string[] = FIGURES.map((f) => f.type)

export const Block = z
  .union([Markdown, Figure])
  .describe('One block of a body: a string is markdown, an object is a figure.')

const Kind = z
  .enum(CLAIM_KINDS)
  .optional()
  .describe(
    'Leave it out for a plain claim. Give one when the claim is one of these, and its row is marked with the kind’s icon, word and tint. `tradeoff`: what was chosen, what was set aside, and what it costs. `open`: something left unfinished or unknown, and what would settle it. `risk`: where a bug would hide, what nothing tests or what is taken on trust, and how you would notice. `breaking`: behaviour that others relying on this will see change, and what they should do about it. `measured`: a check that was actually run — a timing, a sample of real records, a count — and what it found. Only `measured` says something was confirmed.',
  )

const claimFields = {
  context: z
    .array(z.string().min(1))
    .min(1)
    .optional()
    .describe(
      'Where in the pipeline this claim’s code runs, as a breadcrumb of a few short parts from the outside in: `[nightly source sync, choosing which documents to re-read]`. Name the stage of the work, not the function that calls it. Drawn over the row’s address and over the page’s title, joined by `›` with the last part in ink. Give it wherever the area is not obvious to a reader who knows the codebase but not this part of it.',
    ),
  title: z
    .string()
    .describe(
      'States the answer; the question is implied. “The step prompt opens on the instruction”, not “What changed in step.md”. Backtick code is the only markdown drawn in it.',
    ),
  line: z
    .string()
    .optional()
    .describe(
      `One sentence under the title: a closed row shows its title and this line and nothing more. Leave it out only where the title says all there is, as for an item in a list of claims; a claim with a title alone, and no body, code or supporting claims, draws as its title on one row that opens nothing and keeps its kind. ${SHORT_MARKDOWN}`,
    ),
  code: z
    .array(HunkRef)
    .optional()
    .describe(
      'The hunks this claim accounts for, folded by file at the foot of its page. `check` warns about hunks nothing names: not a claim’s `code`, a snippet or a flow step’s code.',
    ),
}

const recordFields = {
  walkdown: z.literal(FORMAT_VERSION).describe('The format version. Always 1 for now.'),
  commit: z
    .string()
    .regex(/^[0-9a-f]{40}$/, 'the full 40-character SHA')
    .describe(
      'The merged commit, as its full SHA. Hunk ids are resolved against it, so write the record after the merge.',
    ),
  pr: z
    .string()
    .regex(/^https?:\/\/\S+$/, 'a link, `https://github.com/owner/repo/pull/5043`')
    .describe(
      'A link to the pull request that merged the change, drawn in the header as its number: `https://github.com/owner/repo/pull/5043` reads `#5043`. A GitHub link also makes the commit a link.',
    ),
  change: z
    .enum(CHANGE_KINDS)
    .optional()
    .describe(
      'What kind of change this is, drawn first in the header: `fix`, `feature` or `refactor`. Leave it out for a change that is none of them.',
    ),
  motivation: z
    .string()
    .describe(
      `Why the change was made, in a sentence or two: the problem a reader would not know from the code. Drawn first in the header, under the title, in a box of its own over \`before\` and \`after\`. ${SHORT_MARKDOWN}`,
    ),
  before: z
    .string()
    .describe(
      `What was so before the change, in a sentence, drawn in the header in a box beside \`after\`, under the motivation. The top page's body carries the figure; this is the one-line version. ${SHORT_MARKDOWN}`,
    ),
  after: z.string().describe(`What is so after the change, in a sentence. ${SHORT_MARKDOWN}`),
  questions: z
    .array(z.string())
    .optional()
    .describe(
      'The questions this record promises to answer, agreed with the person. The page never shows them; the crit reads them.',
    ),
}

/** The fields only the root `index.md` may hold. */
export const RECORD_ONLY: readonly string[] = Object.keys(recordFields)

const SectionMarker = z
  .strictObject({
    section: z
      .string()
      .min(1)
      .describe('The heading, a few words. Backtick code is the only markdown drawn in it.'),
  })
  .meta({
    title: 'Section',
    description:
      'A heading over the rows listed after it, up to the next section: written `- section: What breaks` among the ids. It heads rows only, never the body or a flow’s steps, so `check` refuses one with no row under it. Rows listed before the first section have no heading.',
  })

const ChildIds = z
  .array(z.union([z.string(), SectionMarker]))
  .describe(
    'The supporting claims, by id, in the order they are drawn as rows, with an optional `- section: <heading>` item heading the rows after it. Each id names a `<id>.md` or a `<id>/` folder beside this `index.md`, and every claim file beside it is listed here. Only an `index.md` lists claims.',
  )

/*
 * What an author writes: the header of one claim file. The assembled record below is what
 * the page draws, and its claims hold their children; a header lists them by id, and the
 * body is the markdown under it, so neither schema can stand in for the other. Both are
 * built from `claimFields`, so a field is described once.
 */
export const ClaimHeader = z
  .strictObject({
    // A supporting claim's alone: the central claim is the change itself, never one kind.
    kind: Kind,
    ...claimFields,
    claims: ChildIds.optional(),
  })
  .meta({
    title: 'Claim',
    description:
      'A statement with what supports it: its body, its code, and the claims under it. A claim with no supporting claims is one file, `<id>.md`. A claim with them is a folder, `<id>/`, holding its own `index.md` and a file or folder for each. The file or folder name is the claim’s id: unique across the whole record, and what flow steps name. Dots are fine: `step.lead.md`. The header between `---` lines holds these fields; the markdown under it is the body, and a fence opened with `yaml` and a figure type is a figure. A tradeoff, an open question, a risk, a breaking change or a measurement is a claim too, with a `kind`.',
  })

export const RecordHeader = z
  .strictObject({
    ...recordFields,
    ...claimFields,
    claims: ChildIds.min(1),
  })
  .meta({
    title: 'Record',
    description:
      'A walkdown: one record of one change, as a folder. Its `index.md` is the central claim, drawn as the top page, and the folder’s name is its id. Its header holds these fields, the record’s and the claim’s together. The top page opens on the header — the change’s kind, the pull request and the commit, then the title and line, the motivation, and the change before and after in a sentence each — and the markdown under it is the top page’s body: the one figure that tells the change best.',
  })

export type ClaimHeader = z.infer<typeof ClaimHeader>
export type RecordHeader = z.infer<typeof RecordHeader>

/*
 * The assembled record: the tree the loader builds from the folder, which the view, the
 * page and the payload read. Its fields share their descriptions with the headers above.
 */

const Section = z
  .strictObject({
    heading: SectionMarker.shape.section,
    at: z
      .int()
      .nonnegative()
      .describe(
        'Where the marker was written: how many of the claims were listed before it. It heads the rows among the claims from there to the next section.',
      ),
  })
  .meta({
    title: 'Section',
    description: 'A section marker as the loader assembles it.',
  })

export type Section = z.infer<typeof Section>

const assembled = {
  sections: z
    .array(Section)
    .optional()
    .describe('The section markers among the claims, in the order written.'),
  id: z
    .string()
    .describe(
      'The claim’s file or folder name, unique across the whole record. Flow steps and hops name it, and the page prints it as the claim’s address.',
    ),
  body: z
    .array(Block)
    .optional()
    .describe(
      'What the claim says and shows, in order: strings of markdown and figures (`before-after`, `shift`, `excerpt`, `snippet`, `table`, `image`, `gallery`, `flow`). Drawn on the claim’s page under its title. A claim whose body is at most one markdown string, with no code and no supporting claims, is a leaf: its row shows that markdown in place instead of opening a page.',
    ),
}

// Written out because zod cannot infer a recursive type; `| undefined` on each optional
// field is what `exactOptionalPropertyTypes` needs to accept zod's `.optional()`.
export interface Claim {
  readonly id: string
  readonly kind?: ClaimKind | undefined
  readonly context?: string[] | undefined
  readonly title: string
  readonly line?: string | undefined
  readonly body?: Block[] | undefined
  readonly code?: string[] | undefined
  readonly sections?: Section[] | undefined
  readonly claims?: Claim[] | undefined
}

export const Claim: z.ZodType<Claim> = z
  .strictObject({
    id: assembled.id,
    kind: Kind,
    context: claimFields.context,
    title: claimFields.title,
    line: claimFields.line,
    body: assembled.body,
    code: claimFields.code,
    sections: assembled.sections,
    get claims() {
      return z
        .array(Claim)
        .optional()
        .describe(
          'Supporting claims: each is drawn as a row on this claim’s page, in the order written, and opens its own page over it unless it is a leaf. A flow in the body names some of them as its steps, and a snippet’s annotations some as the claims beside its lines: those are drawn there instead.',
        )
    },
  })
  .meta({
    title: 'Claim',
    description: 'A claim with its body and its supporting claims, as the loader assembles it.',
  })

export type ClaimKind = (typeof CLAIM_KINDS)[number]

export const Walkdown = z
  .strictObject({
    ...recordFields,
    id: assembled.id,
    ...claimFields,
    body: assembled.body,
    sections: assembled.sections,
    glossary: z
      .array(GlossaryEntry)
      .optional()
      .describe('The terms `glossary.yaml` defines, in the order written.'),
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
      'A walkdown as the loader assembles it from its folder: the central claim, with the header drawn over it.',
  })

export type Walkdown = z.infer<typeof Walkdown>
export type Block = z.infer<typeof Block>
export type Figure = z.infer<typeof Figure>
export type Flow = z.infer<typeof Flow>
export type Snippet = z.infer<typeof Snippet>
