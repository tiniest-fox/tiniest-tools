import { z } from 'zod'
import {
  CHANGE_KINDS,
  CLAIM_KINDS,
  FORMAT_VERSION,
  HUNK_REF,
  LINE_RANGE,
  SOURCE_REF,
} from './vocabulary.ts'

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
  .refine(
    (s) => HUNK_REF.test(s) || SOURCE_REF.test(s),
    'a hunk id looks like `src/a.ts#2`, `src/a.ts#2:12-30` or `src/a.ts#2:4-6,9`, and a source reference like `src/a.ts` or `src/a.ts:82-92`',
  )
  .describe(
    'A hunk id from `walkdown hunks <base>..<head>`: the file path, `#`, and the hunk’s number within that file, with an optional slice over the hunk’s printed lines, as `walkdown hunks` numbers them: `:12-30`, or several ranges in order, `:4-6,9,12-14`. Or a source reference, for code the diff does not touch or a snapshot’s code: a file path alone for the whole file at `head`, or with a slice over the file’s own line numbers, `src/a.ts:82-92`. A source reference draws as plain code at `head`, with no diff. Lines left out between two ranges are drawn as `⋯`; write a reference with a comma as a `- ` list item or in quotes, since a `[...]` list splits at commas. Code is never pasted; the tool extracts it from git.',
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

// A quoted text's language, on every figure that quotes one: one field to learn.
const LANG =
  'The language the text is written in, as shiki names it: `sql`, `json`, `ruby`, `yaml`. `build` colours it as a code block is coloured. Leave it out for a text in no language, such as a prompt or a log line, which is drawn in ink.'

const TextAnnotation = z
  .strictObject({
    lines: z
      .union([z.int().positive(), z.string().regex(LINE_RANGE, 'lines look like `3-5`, or `3`')])
      .describe(
        'The lines it is about, counted from 1 down the text as it is drawn: `3-5`, or one line, `3`. For a `before` and an `after`, count the diff’s lines, removed and added alike, as `walkdown read` numbers them.',
      ),
    claim: z
      .string()
      .describe(
        'One of this claim’s supporting claims, drawn as its row beside the text, level with these lines, which light while the row is pointed at, as an annotated snippet’s rows do: it is not drawn again under the rows, and it may not also be a flow step or another annotation’s claim.',
      ),
  })
  .meta({
    title: 'Text annotation',
    description:
      'A supporting claim tied to a range of a text’s lines: an excerpt’s, a case block’s or a sketch’s.',
  })

const TEXT_ANNOTATIONS =
  'Supporting claims tied to ranges of the lines, drawn as their rows beside the text (under it on a phone), in the order of their lines, whatever order they are written in.'

const Excerpt = z
  .strictObject({
    type: z.literal('excerpt').describe(FIGURE_TYPE),
    text: z
      .string()
      .optional()
      .describe(
        'The source text, verbatim: a log line, a prompt, a config file, a JSON object, a query plan. Write it, or a `before` and an `after`, never both.',
      ),
    before: z
      .string()
      .optional()
      .describe(
        'The text as it was, verbatim, in place of `text`: with an `after`, the two are drawn as one diff, removed and added lines tinted and signed as a code block’s diff is, with one set of `annotations`. Lines match only when they are the same text, so a text whose every line changes, such as a query plan carrying timings, reads as the whole of it removed and then added.',
      ),
    after: z.string().optional().describe('The same text as it is, with `before`.'),
    src: z
      .enum(['captured', 'derived'])
      .describe(
        '`captured` is text taken from a real run or file. `derived` was worked out by reading the code and is marked as such on the page.',
      ),
    where: z
      .string()
      .describe('Where this text lives or came from: the file, the log line, the store.'),
    lang: z.string().min(1).optional().describe(LANG),
    annotations: z
      .array(TextAnnotation)
      .min(1)
      .optional()
      .describe(`${TEXT_ANNOTATIONS} Leave them out for a text that needs no pointing at.`),
    how: z
      .string()
      .optional()
      .describe(
        `How it was obtained or made, in one sentence, drawn as a caption. ${SHORT_MARKDOWN}`,
      ),
    whitespace: z
      .literal('shown')
      .optional()
      .describe(
        `${WHITESPACE} Leave it out to draw the text as written. Only one \`text\`, with no \`lang\` and no \`annotations\`, shows its whitespace; for two texts, use \`before-after\`.${ESCAPES}`,
      ),
  })
  .meta({
    title: 'excerpt',
    description:
      'Source text with its provenance: where it lives and whether it was captured or derived. Given one `text` it is drawn as written; given a `before` and an `after`, as one diff. With `annotations` it is an annotated text, laid out as an annotated snippet is: the text on the left, and beside it a claim for each range of lines it explains, which lights that range as the reader points at it. Without them, the claim’s title and line say what matters in it.',
  })

const Chart = z
  .strictObject({
    kind: z
      .enum(['bar', 'line'])
      .describe(
        '`bar` draws a bar under each number of the `series` columns, all on one scale, so the numbers compare across the row and down the column. `line` draws a row under the table with a line for each series down the rows, in the order written, each scaled to its own largest value and labelled with it: for counts over time.',
      ),
    series: z
      .array(z.string().min(1))
      .min(1)
      .max(2)
      .describe(
        'The columns drawn, by heading: one or two of the data’s numeric columns. The first is drawn blue, the second amber.',
      ),
    scale: z
      .enum(['linear', 'log'])
      .optional()
      .describe(
        'How a bar’s length follows its number: `log` where the numbers span orders of magnitude, so a small one still shows, and the head says so. Linear when left out. A line is always linear.',
      ),
  })
  .meta({
    title: 'Chart',
    description:
      'A chart drawn into a data table from its own columns. It holds no data, so `walkdown read` prints the table it is drawn from.',
  })

const Table = z
  .strictObject({
    type: z.literal('table').describe(FIGURE_TYPE),
    columns: z
      .array(z.string())
      .min(1)
      .optional()
      .describe(
        'Column headings. `Backtick` code draws as code. Leave every heading empty for a table with no heading row. Leave it out with `data`, whose first row is its headings.',
      ),
    rows: z
      .array(z.array(z.string()))
      .optional()
      .describe(
        `Rows; each has one cell per column. Leave it out with \`data\`. ${SHORT_MARKDOWN}`,
      ),
    data: z
      .string()
      .optional()
      .describe(
        'A CSV file in the record folder, by path relative to the claim file the table is in, in place of `columns` and `rows`: its first row is the headings, and each cell is drawn as written, never as markdown. A column of numbers is set flush right in mono, its decimal points lined up. The file is the whole data or a sample of it, and it stays in the record folder, not the repository. `check` fails when it is missing or ragged, and `build` embeds it in the page. A long file scrolls in its own box.',
      ),
    note: z
      .string()
      .optional()
      .describe(
        'With `data`, and only with it: one line saying what the file holds and, if it is a sample, how it was sampled: `sample: every 16th query by id, 240 of 3,912 rows`, or `full data: every query measured on this branch`. Drawn in the table’s head beside the file’s path.',
      ),
    chart: Chart.optional().describe(
      'A bar or line chart drawn into the table from its data. Only a table with `data` has one.',
    ),
    caption: z.string().optional().describe(`One line under the table. ${SHORT_MARKDOWN}`),
  })
  .meta({
    title: 'table',
    description:
      'A table: a timeline, a list of surfaces, or anything with attributes to compare. Written out as `columns` and `rows`, or read from a CSV in the record folder as `data`, which may carry a bar or line chart. Use `data` for measurements and samples: the numbers are the evidence, and the table is where a reader checks them.',
  })

const CompareCell = z
  .strictObject({
    verdict: z
      .string()
      .min(1)
      .describe(
        'The answer, in a few words: `yes`, `MCP only`, `before every source rule`. Drawn in mono, so a reader takes in the row from its verdicts. Backtick code is the only markdown drawn in it.',
      ),
    mark: z
      .enum(['yes', 'no', 'mixed'])
      .optional()
      .describe(
        'A mark beside the verdict, on a small square of its tint: `yes` a green ✓, `no` a red ✕, `mixed` a ◐. A mark judges the option, and a ✕ reads as a failing, so give one only where an option can pass or fail the aspect; leave it out for a plain fact, such as which of two peers runs first.',
      ),
    explanation: z
      .string()
      .optional()
      .describe(`The whole answer, drawn under the verdict in small muted type. ${SHORT_MARKDOWN}`),
  })
  .meta({
    title: 'Compare cell',
    description: 'One option’s answer on one aspect: its verdict, a mark, and the whole of it.',
  })

const CompareOption = z
  .strictObject({
    name: z
      .string()
      .min(1)
      .describe(
        'The option, in a few words: `Global rule`, `All in SourceTransforms`. Drawn over its column, and on its lens button. No other option of the figure may use it.',
      ),
    chosen: z
      .literal(true)
      .optional()
      .describe(
        'Write `true` on the option that was picked, and the figure is a decision: the chosen option stands on the left and each option set aside faces it on the right. One option at most. Leave it out of every option to compare peers, the first written on the left.',
      ),
    fails: z
      .string()
      .optional()
      .describe(
        'On an option set aside, in a decision: the aspect it was set aside on, by its `name`. Its cell there is tinted red.',
      ),
    because: z
      .string()
      .optional()
      .describe(
        `On an option set aside, in a decision: why, in a sentence, drawn under the figure as \`SET ASIDE BECAUSE\` while this option faces the chosen one. ${SHORT_MARKDOWN}`,
      ),
  })
  .meta({
    title: 'Compare option',
    description:
      'One of the things compared: a peer, or in a decision the chosen option or one set aside.',
  })

const Aspect = z
  .strictObject({
    name: z
      .string()
      .min(1)
      .describe(
        'What is compared, in a few words: `Runs`, `Managed from`, `Covers a new podcast source`. Drawn in the grey column on the left. No other aspect of the figure, shared or not, may use it. Backtick code is the only markdown drawn in it.',
      ),
    cells: z
      .array(CompareCell)
      .min(2)
      .describe('One answer per option, in the order the options are written.'),
  })
  .meta({
    title: 'Aspect',
    description: 'One row of a comparison: an aspect the options differ on.',
  })

const SharedAspect = z
  .strictObject({
    name: z
      .string()
      .min(1)
      .describe(
        'What is the same, in a few words: `Claims`, `Display URL`. Drawn as an aspect is.',
      ),
    explanation: z
      .string()
      .describe(`How it works for every option, in a line, drawn across them. ${SHORT_MARKDOWN}`),
  })
  .meta({
    title: 'Shared aspect',
    description:
      'An aspect every option has in common, drawn as a row across the options after the rows that differ.',
  })

const Compare = z
  .strictObject({
    type: z.literal('compare').describe(FIGURE_TYPE),
    heading: z
      .string()
      .optional()
      .describe(
        'What is compared, a few words drawn in the figure’s bar after `COMPARE`: `where each part of the feature lives`.',
      ),
    options: z
      .array(CompareOption)
      .min(2)
      .describe(
        'The options, in order. With more than two, a strip of lenses in the figure’s bar picks what faces the left one: all of them at once, the first open, or one at a time.',
      ),
    aspects: z
      .array(Aspect)
      .min(1)
      .describe(
        'The aspects the options differ on, each a row, in the order written: the one that decides it first.',
      ),
    shared: z
      .array(SharedAspect)
      .min(1)
      .optional()
      .describe(
        'What the options have in common, so the reader sees what does not differ too. Leave it out when nothing does.',
      ),
    cost: z
      .string()
      .optional()
      .describe(
        `In a decision: what the chosen option costs, in a sentence, drawn under the figure as \`COST\`. ${SHORT_MARKDOWN}`,
      ),
  })
  .meta({
    title: 'compare',
    description:
      'Two or more options compared aspect by aspect: the aspect names in a grey column on the left, and the options facing each other across one line down the middle, each answer a short verdict in mono with a mark and the whole answer under it. Peers are compared with no winner; mark one option `chosen` and it is a decision, its options set aside each facing it in turn, the aspect each was set aside on tinted red. Use it in place of a `table` whose columns are the options and whose rows are what tells them apart.',
  })

const AtlasEntry = z
  .strictObject({
    claim: z
      .string()
      .describe(
        'One of this claim’s own supporting claims, drawn as this entry: its title is the entry’s name in the rail and on the card, its line is drawn under the name, then its kind, address and evidence, the first paragraph of its body, the files its `code` names, and a link that opens its page. It is not drawn again under the rows, and it may not also be a flow step, an annotation’s claim or another entry.',
      ),
    group: z
      .string()
      .min(1)
      .optional()
      .describe(
        'The group it is listed under: a heading over its run of names in the rail, and the card’s header while it is picked. Either every entry of the atlas names a group or none does, and a group’s entries are written one after another. Backtick code is the only markdown drawn in it.',
      ),
    values: z
      .record(z.string(), z.string())
      .optional()
      .describe(
        'Its value for each of the atlas’s `attributes`, by the attribute’s name: `Runs: One session per step`. An attribute left out is drawn as `—`. Backtick code is the only markdown drawn in a value.',
      ),
    excerpt: HunkRef.optional().describe(
      'A few lines of its code that show what it is, as a hunk id or a source reference, drawn on the card as a code block under its files. Slice it to the lines that show it: a type’s fields, a config’s keys. Leave it out where no few lines do.',
    ),
  })
  .meta({
    title: 'Atlas entry',
    description:
      'One entry of an atlas: a supporting claim, the group it is listed under, its value for each attribute, and the lines of code that show it.',
  })

const Atlas = z
  .strictObject({
    type: z.literal('atlas').describe(FIGURE_TYPE),
    heading: z
      .string()
      .optional()
      .describe(
        'What the entries are, a few words drawn in the figure’s bar after `ATLAS` and the count: `Orkestra’s key components`. Backtick code is the only markdown drawn in it.',
      ),
    attributes: z
      .array(z.string().min(1))
      .min(1)
      .optional()
      .describe(
        'The names of what every entry is described by, in the order the card draws them, each a mono label beside its value: `[Declared in, Runs, Ends or fails]`. No two the same. Leave them out and the card draws none.',
      ),
    entries: z
      .array(AtlasEntry)
      .min(2)
      .describe(
        'The entries, in the order the rail lists them and the reader steps through them. The first is picked when the page opens.',
      ),
  })
  .meta({
    title: 'atlas',
    description:
      'Some of this claim’s supporting claims laid out as entries a reader browses: a rail of their names, under group headings, beside one full card for the entry picked, in one frame. The card holds the tallest entry’s height, so picking another swaps only its content; its header names the entry’s group and steps through the entries, `‹ 2 / 8 ›`. A card draws the entry’s name, line and evidence, its value for each attribute, the first paragraph of its body, its files, an excerpt of its code and a link to its page. On a phone the rail is a row of chips over the same card. Use it where a claim’s parts are peers a reader explores one at a time, such as the components of a system, rather than steps in an order, which is a `flow`.',
  })

const GuideFile = z
  .strictObject({
    path: z
      .string()
      .regex(/^[^\s:]+$/, 'a file path, `src/a.ts`, with no space and no `:`')
      .describe(
        'The file, by its path in the repository: one the diff changes, or for a snapshot one at `head`. Drawn as its name in the concept’s directory tree. A file is listed once in the whole guide: it belongs to one concept.',
      ),
    says: z
      .string()
      .min(1)
      .describe(
        'What the file is to this concept, or what the change does to it, in one sentence, drawn under its name: all a reader sees of the file until they open it. Backtick code is the only markdown drawn in it.',
      ),
    lines: z
      .array(HunkRef)
      .min(1)
      .optional()
      .describe(
        'The lines a reader sees when they open the file, in the file’s order: for a change, hunk ids of this file, sliced to the lines that matter, `src/a.ts#1:4-12`; for a snapshot, source references to it, `src/a.ts:20-41`. Lines left out between two are drawn as `⋯ N lines`, and the foot says how many of the file’s are shown. Leave it out to show every hunk of the file, or for a snapshot the whole file, in a frame that scrolls: right for a file that is short or new. Listing a file accounts for all of its hunks, whichever lines are chosen.',
      ),
  })
  .meta({
    title: 'Guide file',
    description:
      'One file of a concept: its path, one sentence about it, and the lines chosen from it.',
  })

const Concept = z
  .strictObject({
    claim: z
      .string()
      .describe(
        'One of the central claim’s own supporting claims, drawn as this concept: its title is the concept’s name, in a few words, its `line` the one sentence under it, and its own supporting claims the rows listed in it. It has no body, no `code` and no `kind`, since a concept has no page: its address scrolls to it. It may also be a step of the top page’s flow, whose number its header then carries, but not an annotation’s claim, an atlas entry or the claim a label step opens.',
      ),
    files: z
      .array(GuideFile)
      .min(1)
      .describe(
        'The files that make the concept, drawn under its claims as a directory tree, directories first and each by name. A row opens its file in place.',
      ),
  })
  .meta({
    title: 'Concept',
    description:
      'One section of a guide: a supporting claim that names it, the claims under that claim, and the files that make it.',
  })

const Guide = z
  .strictObject({
    type: z.literal('guide').describe(FIGURE_TYPE),
    concepts: z
      .array(Concept)
      .min(1)
      .describe(
        'The concepts, in the order a reader should meet them, each numbered from `01`. Split the change by idea, not by directory: every file that serves one idea goes under it, its tests included.',
      ),
  })
  .meta({
    title: 'guide',
    description:
      'The change, or for a snapshot the code, laid out as a guide: numbered concepts, each a sentence, the claims about it and a directory tree of its files with a line on each. Reach for it first when recording a change. It is written once, as the last block of the central claim’s body, and drawn at the foot of the top page, under the flow: the central claim’s supporting claims that are neither concepts nor drawn by another figure come first, as a block about the whole change, then a `Changes` tab holding the concepts and an `Ideas` tab listing every claim by kind. At rest the guide shows no code and no long prose. A claim or a file opens in place, in a frame grown from its own row, one at a time; a claim that has supporting claims outside its own figures, or whose figures draw a claim that is not a leaf, opens its page instead and is drawn as a full row. A flow step that is a concept scrolls to it.',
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
    lang: z.string().min(1).optional().describe(`${LANG} Both sides take it.`),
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
      'One text before and after the change, drawn whole and side by side (stacked on a phone), never as a diff, with nothing highlighted unless `whitespace` is `shown`; a `lang` colours both sides. The claim’s title and line say what to look at. For one text drawn as a diff with claims beside it, use an `excerpt` with a `before` and an `after`. To say in your own words what was so before and what is so after, use `shift`.',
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

const CaseBlock = z
  .strictObject({
    text: z.string().describe('The text, verbatim: a request, a response, a row, a log line.'),
    src: z
      .enum(['captured', 'derived'])
      .describe(
        '`captured` is text taken from a real run or file. `derived` was worked out by reading the code and is marked as such on the page.',
      ),
    where: z
      .string()
      .describe('Where this text came from, drawn in its head: `Judge::Request · turn t_91c4`.'),
    lang: z.string().min(1).optional().describe(LANG),
    annotations: z.array(TextAnnotation).min(1).optional().describe(TEXT_ANNOTATIONS),
  })
  .meta({
    title: 'Case block',
    description: 'One text of a case, drawn as an excerpt is: a request, or the response under it.',
  })

const Case = z
  .strictObject({
    name: z
      .string()
      .min(1)
      .describe(
        'What tells this case from the others, in a few words: `cache hit`, `miss: a different date`. Drawn on its button. No other case of the figure may use it.',
      ),
    blocks: z
      .array(CaseBlock)
      .min(1)
      .describe('Its texts, stacked in the order written: a request over its response.'),
  })
  .meta({
    title: 'Case',
    description:
      'One real example the figure shows: a different input, not the same input drawn another way.',
  })

const Cases = z
  .strictObject({
    type: z.literal('cases').describe(FIGURE_TYPE),
    cases: z
      .array(Case)
      .min(2)
      .describe(
        'The examples, each a button above the figure, the first picked when the page opens. Pick ones that go different ways: a hit and a miss, a high score and a low one.',
      ),
    how: z
      .string()
      .optional()
      .describe(`How the cases were captured or made, drawn as a caption. ${SHORT_MARKDOWN}`),
  })
  .meta({
    title: 'cases',
    description:
      'Named examples a reader picks between from a strip of buttons, as a flow’s lenses are picked, each one or more annotated texts stacked: a request over its response, for a cache hit and for a miss. No outcome is drawn: the case’s name and its annotations’ claims say how it came out. Use it where the reader learns how something behaves from seeing it go different ways. For one text, use `excerpt`.',
  })

const Sketch = z
  .strictObject({
    type: z.literal('sketch').describe(FIGURE_TYPE),
    outlines: z
      .string()
      .min(1)
      .describe('What it outlines, drawn in its head: `EvaluateWithJudge, in outline`.'),
    text: z
      .string()
      .describe(
        'The pseudo-code, in the notation the `pseudo` skill sets out and coloured as a ```` ```pseudo ```` fence is: `x = value`, `each x in xs`, `if` / `else`, `while`, `return`; two-space indentation for blocks; a rules line such as `parallel, retries: 3` above the block it governs, and handlers such as `when: error` inside it; `{a hole}` for a step not worth spelling out; `#` for a comment. One statement to a line, and a call only for a name the code has. Keep it to a screen: it is an outline, not the code again.',
      ),
    annotations: z
      .array(TextAnnotation)
      .min(1)
      .describe(
        `${TEXT_ANNOTATIONS} Each claim is a group of lines: its title says what they do, and its \`code\` is the real code they stand for, drawn under its row as links to its page, so every claim here has \`code\`.`,
      ),
  })
  .meta({
    title: 'sketch',
    description:
      'Pseudo-code for the whole change or snapshot, in the top page’s body only: drawn in a dashed box with no line numbers, so it cannot be read as real code, and its groups of lines annotated with claims that link to the real code each stands for. Use it where the code is spread over files and the reader needs the shape before the lines.',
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
      .optional()
      .describe(
        'The step’s code: hunk ids, sliced to what the step does. Drawn in full under the step’s row in a rail, a map’s reading column and a fan. Leave it out to draw only the `key` lines, in all three places and on the station: a line or two is what the reader takes in beside a flow.',
      ),
    key: z
      .array(HunkRef)
      .min(1)
      .optional()
      .describe(
        'One to three of those lines that do the work, as hunk ids again: each one a hunk `lines` names, and inside its slice. A map’s station draws them under its title, and grows to hold them; on a phone they sit in a box under the stop bar. Written without `lines`, they are the step’s whole code, drawn wherever `lines` would be. Leave it out and the station stays a compact box with no code.',
      ),
  })
  .meta({
    title: 'Step code',
    description:
      'The code a flow step runs: all of it, and the key lines a map shows, or the key lines alone. It names `lines`, `key` or both.',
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
        'A word or two for the branch: `artifact`, `send back`. Written on the arrow on the map; the steps say nothing of it, so a step whose claim is about the choice explains it in its own words.',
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
    again: z
      .record(z.string(), z.string())
      .optional()
      .describe(
        `What a step does differently when the lens's payload comes round a loop to it again, by the step's name as a hop names it: \`route.turn: Resumes the session instead of starting one.\` Each one a step the payload reaches again on a later run. Drawn under that step's back-line. Leave a step out and its back-line stands alone. ${SHORT_MARKDOWN}`,
      ),
  })
  .meta({
    title: 'Lens',
    description:
      'A named subset of a flow that a reader picks from the buttons above it: its steps and hops stay lit on the map and the rest fade, and the column draws only its steps. It takes one side of each fork it passes, on each run: a second run round a loop may take another. `START` marks its first step in reading order and `END` each lit step with no lit hop out; a fan has no `START`. It may carry one payload.',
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
        'Named subsets of the flow a reader can pick, each drawn as a button above it; the first is picked when the page opens. Use them in place of a table that traces inputs through the flow. A flow with a fork has them, one way through to a lens; a fan need not. Leave them out of a flow with no fork and the whole flow is its one lens, with no buttons.',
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
        'The code each step runs, by the step’s name as a hop names it: `guard.size: { lines: [app/x.rb#2:30-33], key: [app/x.rb#2:33] }`. A step left out draws no code. A flow carries code or payloads, never both: with code, neither the flow nor any lens names a `payload`.',
      ),
  })
  .meta({
    title: 'flow',
    description:
      'A value followed through some of this claim’s supporting claims, its steps, with hops between them. A flow with no fork, join or loop is drawn as a numbered rail. A flow whose first step has a hop to every other step, with no hop anywhere else and no hop labelled, is drawn as a fan: one value and everything that reads it, the start pinned beside its readers, which are unnumbered and in the order written; a `breaking` reader is one the value damages. Anything else, and a fan with `spans`, is drawn as a map beside the steps. A claim has at most one flow or walkthrough.',
  })

// A walkthrough's table file is named as a payload file is: by path, relative to the claim file.
const TABLE_PATH =
  'A table file, by path relative to the claim file the walkthrough is in: `tables/route.yaml`. Its fields are under [Walkthrough table](#walkthrough-table). `check` fails when it is missing and reads it with the record.'

const Option = z
  .strictObject({
    from: z
      .string()
      .describe(
        'The step the option leaves: one of this walkthrough’s `steps`, by its claim id or a label step’s `label`.',
      ),
    to: z
      .string()
      .describe(
        'The step taking it leads to, named as `from` names one. A walkthrough never goes back: no option reaches a step on the way to `from`.',
      ),
    label: z
      .string()
      .optional()
      .describe(
        'A word or two naming the option, `applies`, `none kept`: drawn large on its card, and on the line over the next step as the pick. Every option out of a step with two or more has one; a step with one option draws it as `continue`.',
      ),
    rule: z
      .string()
      .optional()
      .describe(
        'The test that sends the walk this way, as the code states it: `applicability ≥ 0.45 and mismatch < 0.50`. Drawn in mono on the card, and after the pick on the line over the next step.',
      ),
    means: z
      .string()
      .optional()
      .describe(`What taking this option means, in a sentence on its card. ${SHORT_MARKDOWN}`),
    narrows: z
      .record(z.string(), z.string())
      .optional()
      .describe(
        'What taking it pins down in the table, by table address: `answer 1.applicability: "≥ 0.45"`, `relevance: "< 0.50"`, `answer 1.verdict: applies`. A table address is a row and a column joined by `.`, a whole column, a whole row, or a field. The pinned text replaces the cell’s placeholder from the next step on; a later pick pinning the same cell wins. Write it yourself: the page never works it out from `rule`, since only you know which row fails which way.',
      ),
  })
  .meta({
    title: 'Option',
    description:
      'One way out of a walkthrough step, drawn as a card the reader picks: its label, its rule, what it means, and where it leads.',
  })

const KeyCode = z
  .strictObject({
    key: z
      .array(HunkRef)
      .min(1)
      .describe(
        'One to three lines that do the step’s work, as hunk ids sliced to them. Drawn under the step’s text, as a map’s station draws its key lines.',
      ),
  })
  .meta({
    title: 'Key lines',
    description: 'The code a walkthrough step runs, as its key lines only.',
  })

const Walkthrough = z
  .strictObject({
    type: z.literal('walkthrough').describe(FIGURE_TYPE),
    steps: z
      .array(z.union([z.string(), LabelStep]))
      .min(2)
      .describe(
        'The steps, as a flow’s are: each the id of one of this claim’s own supporting claims, once, or a label step. The first is where the walk starts; a step with no option out is an outcome. A claim step draws its claim’s title, line and markdown body, so write that body as a short list of how the step works.',
      ),
    hops: z
      .array(Option)
      .min(1)
      .describe(
        'The options out of each step, in the order their cards are drawn. Every step has to be reachable from the start, and no option leads back. A step has three options at most.',
      ),
    code: z
      .record(z.string(), KeyCode)
      .optional()
      .describe(
        'The key lines each step runs, by the step’s name as an option names it: `score: { key: [app/judge.rb#3:12] }`. A step left out draws no code.',
      ),
    table: z.string().optional().describe(`The table the decision reads and writes. ${TABLE_PATH}`),
  })
  .meta({
    title: 'walkthrough',
    description:
      'A decision, walked one question at a time: the reader reads a step, picks one of its options, and goes on to the step it leads to, until an outcome. A trail over the step goes back to any step already passed, and a line over the step names the last pick and changes it. Beside the step, its table: every cell its type or range until a pick pins it, with what the step reads and writes tinted; each outcome shows its example. Use it where the reader’s question is which way something goes and why, and a flow where it is what happens to a thing, in what order. A claim has at most one flow or walkthrough.',
  })

const TableColumn = z
  .strictObject({
    name: z
      .string()
      .min(1)
      .describe(
        'The column’s name, as table addresses name it: `applicability`. No `.` in it, since a table address joins a row and a column with one.',
      ),
    head: z
      .string()
      .optional()
      .describe('A shorter heading to draw, `applic.`. Leave it out to draw the name.'),
    holds: z
      .string()
      .min(1)
      .describe('What the cells hold, `probability`, drawn in italics as a cell’s placeholder.'),
    range: z
      .string()
      .optional()
      .describe(
        'The range the cells can take, `0 – 1`, drawn as the placeholder in place of what it holds.',
      ),
  })
  .meta({ title: 'Table column', description: 'A column of a walkthrough’s table.' })

const TableRow = z
  .strictObject({
    name: z.string().min(1).describe('The row’s name, drawn first: `answer 1`, `chunk 2`.'),
    cells: z
      .array(z.string())
      .min(1)
      .optional()
      .describe(
        'The columns this row has, by name; the rest are drawn `—`. Leave it out for every column.',
      ),
  })
  .meta({ title: 'Table row', description: 'A row of a walkthrough’s table.' })

const TableField = z
  .strictObject({
    name: z.string().min(1).describe('The field’s name, as table addresses name it: `answerable`.'),
    holds: z
      .string()
      .min(1)
      .describe('What it holds, `string`, drawn in italics as its placeholder.'),
    range: z
      .string()
      .optional()
      .describe(
        'The range it can take, `0 – 1`, drawn as the placeholder in place of what it holds.',
      ),
  })
  .meta({ title: 'Table field', description: 'One value drawn on a line of its own.' })

const StepMarks = z
  .strictObject({
    reads: z
      .array(z.string())
      .min(1)
      .optional()
      .describe('The table addresses the step reads, tinted coral while it is the step on screen.'),
    writes: z
      .array(z.string())
      .min(1)
      .optional()
      .describe(
        'The table addresses the step writes, tinted green while it is the step on screen.',
      ),
  })
  .meta({
    title: 'Step marks',
    description: 'What one step of a walkthrough reads and writes, as table addresses.',
  })

const Example = z
  .strictObject({
    input: z
      .string()
      .describe('A real input that goes this way, drawn quoted: `When does the pool close?`.'),
    values: z
      .string()
      .optional()
      .describe(
        'The values that sent it here, in one line of mono: `A301: applicability 0.88, mismatch 0.10`.',
      ),
    outcome: z.string().optional().describe(`What came of it, in a sentence. ${SHORT_MARKDOWN}`),
  })
  .meta({ title: 'Example', description: 'One real case that reaches an outcome.' })

/** A walkthrough's table file: its own YAML file beside a claim, named by the walkthrough. */
export const WalkTableFile = z
  .strictObject({
    input: z
      .array(TableField)
      .min(1)
      .optional()
      .describe('What the decision is given, each on a line over the table: `query`.'),
    heading: z
      .string()
      .optional()
      .describe('The heading over the rows’ names, `candidate`. Leave it out for none.'),
    columns: z.array(TableColumn).min(1).describe('The columns, in order.'),
    rows: z.array(TableRow).min(1).describe('The rows, in order.'),
    fields: z
      .array(TableField)
      .min(1)
      .optional()
      .describe('Values the decision works out, each on a line under the table: `route`.'),
    steps: z
      .record(z.string(), StepMarks)
      .optional()
      .describe(
        'What each step reads and writes, by the step’s name as an option names it. Table addresses are as `narrows` writes them.',
      ),
    examples: z
      .record(z.string(), Example)
      .optional()
      .describe(
        'One real case for each outcome, by the outcome’s name as an option names it: drawn under the outcome when the walk reaches it. An outcome reached by more than one option can have one for each, keyed by the option as `from → to`: `any evidence kept? → no_match`. The walk shows the one for the option it took, or else the outcome’s own.',
      ),
  })
  .meta({
    title: 'Walkthrough table',
    description:
      'The data a walkthrough decides on, as a table of rows and typed columns with fields over and under it, what each step reads and writes, and one real example per outcome. A YAML file of its own beside the claim whose walkthrough names it; a folder holding only table files is not a claim. The page pins it beside the step: each cell shows its range or type until a pick narrows it.',
  })

export type WalkTable = z.infer<typeof WalkTableFile>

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

const StageCell = z.union([z.string(), z.number(), z.boolean()])

const StageTable = z
  .strictObject({
    columns: z
      .array(z.string())
      .min(2)
      .describe(
        'Column headings, the first over the rows’ names: `[candidate, applicability, mismatch, kept]`. No two the same.',
      ),
    rows: z
      .array(z.array(StageCell))
      .min(1)
      .describe(
        'One row per candidate, each one cell per column, its name first: `[answer 1, 0.88, 0.10, kept]`. No two rows share a name. A cell is drawn as written, in mono; a column of numbers is set flush right.',
      ),
  })
  .meta({
    title: 'Stage table',
    description:
      'A payload stage drawn as a table: a row per candidate and a column per score, for a step that scores several things at once, where the same data as JSON runs a screen tall. A cell that differs from the same row and column in the table the step received is tinted as added.',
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
    table: StageTable.optional().describe(
      'The payload as it leaves the step, as a table in place of `data`: a stage has one or the other. Leave it out when the step changes nothing.',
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
      'Example data followed through a flow: what goes in, the payload after each step, and what comes out. A YAML file of its own, not a claim file, beside the claim whose flow names it; a folder holding only payload files is not a claim. The page reads it in the lens’s column: the input under `START`, each stage under its step’s row and before its code, with only what changed drawn and the rest folded, and the outcome after `END`. Round a loop, the column reads on: a step the payload reaches again is a back-line with its stage, and one it first reaches on a later run is drawn in full.',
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

const FIGURE_LIST = [
  BeforeAfter,
  Shift,
  Excerpt,
  Cases,
  Sketch,
  Snippet,
  Table,
  Compare,
  Atlas,
  Image,
  Gallery,
  Flow,
  Walkthrough,
  Guide,
] as const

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
      'States the answer; the question is implied. “The step prompt opens on the instruction”, not “What changed in step.md”. An atlas entry is the exception: its title is its short name, `trak` or `plan`, because the atlas rail and the phone’s chips draw it and have room for no more, and its answer goes in its `line`. Backtick code is the only markdown drawn in it.',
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

const SHA = /^[0-9a-f]{40}$/

const recordFields = {
  walkdown: z.literal(FORMAT_VERSION).describe('The format version. Always 1 for now.'),
  slug: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'lowercase words joined by `-`, `walkdown-anchors`')
    .describe(
      'The page’s name: `publish` puts it at `<repository>/<slug>.html`, and the header strip draws it. Lowercase words joined by `-`. Keep it when the record is rewritten, so the page stays at the same address.',
    ),
  base: z
    .string()
    .regex(SHA, 'the full 40-character SHA')
    .optional()
    .describe(
      'Where the change starts, as a full SHA: the record walks the diff from `base` to `head`, and every hunk id is numbered within it. For one commit it is that commit’s parent; for pull requests merged in a row, the commit before the first. Leave it out for a snapshot, which describes the code at `head` and has no diff.',
    ),
  head: z
    .string()
    .regex(SHA, 'the full 40-character SHA')
    .describe(
      'The commit the record describes, as a full SHA: where the diff ends, or for a snapshot the code it walks, usually `HEAD` when the record is written. Source references are read here, and a published page opens with it. A record cannot name the commit that holds it, so one written before its pull request names the last commit before its own.',
    ),
  prs: z
    .array(z.string().regex(/^https?:\/\/\S+$/, 'a link, `https://github.com/owner/repo/pull/42`'))
    .optional()
    .describe(
      'Links to the pull requests the change went in by, in order, each drawn in the header as its number: `https://github.com/owner/repo/pull/42` reads `#42`. A GitHub link also makes the commits links. Leave it out before there is one, or for a snapshot.',
    ),
  change: z
    .enum(CHANGE_KINDS)
    .optional()
    .describe(
      'What kind of change this is, drawn in the header: `fix`, `feature` or `refactor`. Leave it out for a change that is none of them, and for a snapshot.',
    ),
  motivation: z
    .string()
    .describe(
      `Why the change was made, in a sentence or two: the problem a reader would not know from the code. For a snapshot, why the record walks this code. Drawn first in the header, under the title, in a box of its own over \`before\` and \`after\`. ${SHORT_MARKDOWN}`,
    ),
  before: z
    .string()
    .optional()
    .describe(
      `What was so before the change, in a sentence, drawn in the header in a box beside \`after\`, under the motivation. The top page's body carries the figure; this is the one-line version. A record with a \`base\` writes it; a snapshot does not. ${SHORT_MARKDOWN}`,
    ),
  after: z
    .string()
    .optional()
    .describe(
      `What is so after the change, in a sentence. A record with a \`base\` writes it; a snapshot does not. ${SHORT_MARKDOWN}`,
    ),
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
      'A walkdown, as a folder: a record of one diff, `base..head`, or a snapshot of the code at one commit, `head` alone. Its `index.md` is the central claim, drawn as the top page, and the folder’s name is its id. Its header holds these fields, the record’s and the claim’s together. The top page opens on the slug, the title and line, then the header — a row of facts (diff or snapshot, the change’s kind, the commits, the pull requests), the motivation, and for a diff the change before and after in a sentence each — and the markdown under it is the top page’s body: the one figure that tells the change best.',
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
      'What the claim says and shows, in order: strings of markdown and figures (`before-after`, `shift`, `excerpt`, `cases`, `sketch`, `snippet`, `table`, `compare`, `atlas`, `image`, `gallery`, `flow`, `walkthrough`, and on the central claim `guide`). Drawn on the claim’s page under its title. A claim whose body is at most one markdown string, with no code and no supporting claims, is a leaf: its row shows that markdown in place instead of opening a page.',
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
          'Supporting claims: each is drawn as a row on this claim’s page, in the order written, and opens its own page over it unless it is a leaf. A flow in the body names some of them as its steps, an atlas some as its entries, and the annotations of a snippet, an excerpt, a case or a sketch some as the claims beside its lines: those are drawn there instead. A guide names some of the central claim’s as its concepts, and draws the rest itself.',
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
export type Walkthrough = z.infer<typeof Walkthrough>
export type Snippet = z.infer<typeof Snippet>
export type Excerpt = z.infer<typeof Excerpt>
export type Cases = z.infer<typeof Cases>
export type Sketch = z.infer<typeof Sketch>
export type Table = z.infer<typeof Table>
export type Compare = z.infer<typeof Compare>
export type Atlas = z.infer<typeof Atlas>
export type Guide = z.infer<typeof Guide>
export type TextAnnotation = z.infer<typeof TextAnnotation>
