/*
 * The values the page needs from the format, kept apart from the schema. The schema
 * imports zod, and anything the page imports as a value is bundled into every built
 * page: zod with its locales is most of a megabyte. Types from `schema.ts` cost nothing,
 * so only constants live here.
 */

export const FORMAT_VERSION = 1

/**
 * `path#n`, with an optional slice over the hunk's printed lines: `:a-b`, or several
 * ranges, `:a-b,c,d-e`, whose gaps the page draws as `⋯`. Kept as a regex rather than a
 * parsed object so the YAML stays one string per reference.
 */
export const HUNK_REF =
  /^(?<file>[^#\s]+)#(?<index>\d+)(?::(?<ranges>\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*))?$/

/**
 * A source reference: a file at the record's `head`, whole, `src/a.ts`, or sliced over its
 * own line numbers with the same ranges a hunk id takes, `src/a.ts:82-92`. Told apart from
 * a hunk id by having no `#n`, so `HUNK_REF` is tried first: a path may hold a `#`, but
 * not one followed by digits and the end, and never a `:` or a space.
 */
export const SOURCE_REF = /^(?<file>[^\s:]+)(?::(?<ranges>\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*))?$/

/** A line range an annotation names: `a-b`, or one line, `a`. */
export const LINE_RANGE = /^(?<from>\d+)(?:-(?<to>\d+))?$/

/** The kinds a claim may carry, in the order a row's evidence lists them. None is plain. */
export const CLAIM_KINDS = ['tradeoff', 'open', 'risk', 'breaking', 'measured'] as const

/**
 * The kinds of change a record may say it is, with the words the header draws. A change
 * of no one kind leaves it out rather than taking a fourth.
 */
export const CHANGE_KINDS = ['fix', 'feature', 'refactor'] as const

export const CHANGE_WORD: Readonly<Record<(typeof CHANGE_KINDS)[number], string>> = {
  fix: 'bug fix',
  feature: 'new functionality',
  refactor: 'refactor',
}

/**
 * The syntax classes a code block colours, GitHub Light's hues by what they mark: a
 * capitalised `name` (a component or type), a `call`, and so on. A built page carries each
 * run of a line as its place here from 1, 0 being plain ink (`src/html/syntax.ts`).
 */
export const SYNTAX_HUES = [
  'keyword',
  'string',
  'constant',
  'tag',
  'name',
  'call',
  'comment',
] as const
