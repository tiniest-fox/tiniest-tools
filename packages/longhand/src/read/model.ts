// # The document model
//
// What a file reads as, and what a change to it reads as: the shapes the reader hands the
// view. The reader runs on a server (oxc-parser is a native binding, and shiki carries its
// grammars), so the view takes these finished and never sees source it has to parse. That is
// the view's whole public interface, and why this file holds values only: a host's page
// imports it, and so does a server that sends it over HTTP as JSON.
//
// Line numbers are 1-based, as a person reads them in a gutter.

import type { FenceRuns, Runs } from '@tiniestfox/kit/ui/syntax'

// ## A document
//
// The shapes a file reads as: its lines, its margin notes, and the parts it is cut into.

/** One line of code as drawn: an end-of-line comment is lifted off into a note. */
export interface Line {
  readonly n: number
  readonly text: string
  /** The line's syntax colour, over the line as written (`@tiniestfox/kit/ui/syntax`). */
  readonly runs: Runs | null
}

/**
 * A comment drawn in the margin beside the lines it is about. `block` is a comment above a
 * statement inside a body (a nested doc comment among them), over that one statement;
 * `line` an end-of-line comment; `doc` a constant's doc comment, over the constant.
 */
export interface Note {
  readonly from: number
  readonly to: number
  readonly md: string
  readonly kind: 'block' | 'line' | 'doc'
}

/** A block of code: its lines, and the notes in its margin. */
export interface Code {
  readonly lines: readonly Line[]
  readonly notes: readonly Note[]
}

/** Which source lines a part was read from, its comments included. */
export interface Span {
  readonly from: number
  readonly to: number
}

/**
 * One piece of a document, in file order. A `region` is a `##` heading with the prose under
 * it; a `section` a commented or section-kind declaration, its doc comment's first sentence
 * the heading and the rest its prose; `code` whatever runs together without a heading —
 * imports, a block of constants, uncommented statements and rules.
 */
export type Part =
  | {
      readonly t: 'region'
      readonly id: string
      readonly text: string
      readonly intro: string
      readonly span: Span
    }
  | { readonly t: 'prose'; readonly md: string; readonly span: Span }
  | {
      readonly t: 'section'
      readonly id: string
      /** The declaration's name, or a CSS rule's selector. */
      readonly name: string
      /** `function`, `class`, `interface`, `type`, `const`, `rule`, … */
      readonly kind: string
      /** The doc's first sentence, or null for a declaration with no doc. */
      readonly head: string | null
      /** The doc after its first sentence; empty when there is none. */
      readonly doc: string
      readonly code: Code
      readonly span: Span
    }
  | {
      readonly t: 'code'
      readonly code: Code
      /** A run of constants, each one's doc beside it as a note. */
      readonly constants: boolean
      readonly span: Span
    }

/**
 * A file as a document. `convention` is TypeScript or CSS read by the comment convention;
 * `markdown` a markdown file drawn as one page; `code` anything else, or a file the reader
 * could not parse, as numbered lines.
 */
export type Doc =
  | {
      readonly kind: 'convention'
      readonly path: string
      readonly title: string | null
      readonly parts: readonly Part[]
      /** The colour of the code fences in its comments, found by `fenceRunsOf`. */
      readonly fences: FenceRuns
    }
  | {
      readonly kind: 'markdown'
      readonly path: string
      readonly title: string | null
      readonly md: string
      /** The colour of the page's code fences, found by `fenceRunsOf`. */
      readonly fences: FenceRuns
    }
  | {
      readonly kind: 'code'
      readonly path: string
      readonly title: null
      readonly lines: readonly Line[]
    }

/** An entry of a file's outline: a region at level 2, a section at level 3. */
export interface OutlineEntry {
  readonly level: 2 | 3
  readonly text: string
  readonly id: string
}

// ## A change
//
// The shapes a change to a file reads as: its words in pieces, its prose in blocks, its code
// in rows, and the parts that changed.

/**
 * A changed run of a comment's words, read against the old text. `add` is words added,
 * `swap` words replaced (the old words in `was`), `del` words removed, which take no room
 * in the new text. `same` is unchanged text between them.
 */
export type Piece =
  | { readonly k: 'same'; readonly s: string }
  | { readonly k: 'add'; readonly s: string }
  | { readonly k: 'swap'; readonly s: string; readonly was: string }
  | { readonly k: 'del'; readonly was: string }

/**
 * A heading or a comment's prose in a change: the new text, and the pieces it changed by
 * when it did. Null `pieces` is unchanged, or new with nothing to compare against.
 */
export interface Text {
  readonly now: string
  readonly pieces: readonly Piece[] | null
}

/**
 * One markdown block of a changed comment, in the new text's order. A paragraph, a quote and
 * each list item carry their own pieces, so a change keeps the comment's paragraphs and
 * lists. A fence, a heading or a table is compared whole: drawn as written, marked `add` or
 * `swap` when it changed. A block removed whole is a paragraph, or a list item, holding one
 * `del` piece.
 */
export type ProseBlock =
  | { readonly k: 'para'; readonly pieces: readonly Piece[] }
  | { readonly k: 'quote'; readonly pieces: readonly Piece[] }
  | { readonly k: 'list'; readonly ordered: boolean; readonly items: readonly (readonly Piece[])[] }
  | { readonly k: 'whole'; readonly md: string; readonly change: 'same' | 'add' | 'swap' }

/**
 * A comment's prose in a change: the new markdown, and its blocks marked when it changed.
 * Null `blocks` is unchanged, or new with nothing to compare against.
 */
export interface Prose {
  readonly now: string
  readonly blocks: readonly ProseBlock[] | null
}

/**
 * A code line in a change. `n` is its number in the working text and `was` in the old one;
 * an added line has no `was`, a removed one no `n`.
 */
export interface Row {
  readonly n: number | null
  readonly was: number | null
  readonly tone: 'add' | 'del' | null
  readonly text: string
  readonly runs: Runs | null
}

/**
 * One piece of a change, in file order. A `region` heads the changes under it, once per run
 * of them, and is drawn whether or not its own words changed. A `section` is a changed
 * declaration under its heading, `code` a changed run of code with no heading (constants
 * among it, as an ordinary code diff), `prose` a changed free-standing comment.
 */
export type Change =
  | { readonly t: 'region'; readonly id: string; readonly head: Text; readonly intro: Prose }
  | {
      readonly t: 'section'
      readonly id: string
      readonly name: string
      /** The declaration's kind, as the document's section has it: `function`, `rule`, … */
      readonly kind: string
      readonly status: 'new' | 'changed' | 'removed'
      readonly head: Text
      readonly doc: Prose
      readonly rows: readonly Row[]
      /** The margin notes, drawn only for a new section, whose lines are all new. */
      readonly notes: readonly Note[]
    }
  | { readonly t: 'code'; readonly rows: readonly Row[] }
  | { readonly t: 'prose'; readonly md: Prose }

/** A file's change: the working text against a base. */
export interface DocDiff {
  readonly path: string
  /** The working text's title; a changed one carries its pieces. */
  readonly title: Text | null
  /** Null when either side is not read by the convention: the change is drawn as code. */
  readonly changes: readonly Change[] | null
  /** The whole file's line diff, for a file drawn as code, or empty. */
  readonly rows: readonly Row[]
}

// ## The outline
//
// What a document lists beside it, and the anchors its headings jump to.

/** A file's regions and sections, for an outline beside it. */
export function outlineOf(doc: Doc): OutlineEntry[] {
  if (doc.kind === 'markdown') {
    // `##` headings outside fences; enough for an outline, which only names and jumps.
    const out: OutlineEntry[] = []
    let fence = false
    for (const line of doc.md.split('\n')) {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence
      const h = fence ? null : /^(#{2,3})\s+(.+?)\s*#*\s*$/.exec(line)
      if (h?.[1] === undefined || h[2] === undefined) continue
      out.push({ level: h[1].length === 2 ? 2 : 3, text: h[2], id: slug(h[2]) })
    }
    return out
  }
  if (doc.kind === 'code') return []
  return doc.parts.flatMap((p): OutlineEntry[] =>
    p.t === 'region'
      ? [{ level: 2, text: p.text, id: p.id }]
      : p.t === 'section'
        ? [{ level: 3, text: p.head ?? p.name, id: p.id }]
        : [],
  )
}

/** A heading's anchor: its words, lower case, joined by dashes. */
export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[`*_]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
}
