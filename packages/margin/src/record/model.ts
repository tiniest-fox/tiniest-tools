import type { Runs } from '@tiniestfox/kit/ui/syntax'
import type { Range } from './format.ts'

/*
 * Values only: the record as the loader assembles it, and the review the server hands the
 * page. The page imports this file, so nothing here may reach Node.
 */

/** Where something in the record was written: a file of the folder, a line, the field. */
export interface Place {
  readonly file: string
  readonly line: number
  /** `pieces[0].lines[1]`; `''` for the file as a whole. */
  readonly path: string
}

/** A range of a piece, with where it was written. */
export interface PlacedRange {
  readonly range: Range
  readonly at: Place
}

export interface RecordPiece {
  readonly path: string
  readonly reason: string
  /** Null when the piece names no lines and shows every hunk of the file. */
  readonly ranges: readonly PlacedRange[] | null
  readonly at: Place
}

/** A note or a concern: text about a range of one file. A concern's range is one line. */
export interface Remark {
  readonly path: string
  readonly range: Range
  readonly text: string
  readonly at: Place
}

export interface RecordGroup {
  readonly id: string
  readonly title: string
  /** The group's text, markdown. */
  readonly text: string
  readonly pieces: readonly RecordPiece[]
  readonly notes: readonly Remark[]
  readonly concerns: readonly Remark[]
  /** The group's file in the folder, `<id>.md`. */
  readonly file: string
}

/** One entry of `glossary.yaml`. */
export interface RecordTerm {
  readonly term: string
  readonly aliases: readonly string[]
  /** Markdown, never itself marked. */
  readonly definition: string
  /** Where each of its words was written: the term's, then each alias's. */
  readonly at: readonly Place[]
}

/** A record folder, read and checked against its schema. */
export interface MarginRecord {
  readonly title: string | null
  /** `index.md`'s body, markdown. */
  readonly text: string
  readonly groups: readonly RecordGroup[]
  /** `glossary.yaml`'s entries in order; empty for a record without one. */
  readonly glossary: readonly RecordTerm[]
}

/** A line of a file as the review draws it. */
export interface LineRow {
  readonly kind: 'line'
  /** `+` added, `-` removed, ` ` unchanged. */
  readonly sign: ' ' | '+' | '-'
  readonly text: string
  /** The line's number at the merge base; null for an added line. */
  readonly old: number | null
  /** The line's number at the head; null for a removed line. */
  readonly new: number | null
  /**
   * Whether the line sits in a hunk of the pull request's diff, where GitHub takes a line
   * comment. A comment on any other line goes into the review's summary as a link.
   */
  readonly inDiff: boolean
  readonly runs?: Runs
}

/** Lines of the file a piece skips between two of its ranges. */
export interface GapRow {
  readonly kind: 'gap'
  /** The head's lines skipped, `from` to `to`; null when only removed lines are skipped. */
  readonly from: number | null
  readonly to: number | null
  /** The groups that show changes in the skipped lines, `other` among them; none when unchanged. */
  readonly changedIn: readonly string[]
}

export type Row = LineRow | GapRow

export type FileStatus = 'added' | 'modified' | 'deleted' | 'unchanged'

export interface Piece {
  readonly path: string
  /** Null in Other, where no agent said why. */
  readonly reason: string | null
  readonly status: FileStatus
  /** Changed lines this piece shows. */
  readonly added: number
  readonly removed: number
  readonly rows: readonly Row[]
}

/** A note or a concern, by the side and lines it names. */
export interface Mark {
  readonly path: string
  readonly side: Range['side']
  readonly from: number
  readonly to: number
  readonly text: string
}

export interface Group {
  readonly id: string
  readonly title: string
  readonly text: string
  /** True for Other, the group of every changed line no group names, drawn last and closed. */
  readonly other: boolean
  readonly pieces: readonly Piece[]
  readonly notes: readonly Mark[]
  readonly concerns: readonly Mark[]
}

/** Why a record no longer describes the pull request's head. */
export interface StaleReason {
  /** `missing`: the commit the record was written at is not in the reviewer's clone. */
  readonly kind: 'range' | 'hunk' | 'missing'
  /**
   * The record's file and line for a range; the file and head line for a new hunk; the
   * trailer and its commit for a missing one.
   */
  readonly where: string
  readonly message: string
}

export type Freshness =
  | { readonly fresh: true }
  | { readonly fresh: false; readonly reasons: readonly StaleReason[] }

/** A glossary entry as the page draws it, with where the record's prose uses it. */
export interface Term {
  readonly term: string
  readonly aliases: readonly string[]
  readonly definition: string
  /** The groups whose prose uses it, in reading order. */
  readonly groups: readonly string[]
  /** The introduction uses it; it belongs to no group. */
  readonly introduction: boolean
}

/** Everything the reviewer's page draws, as the server sends it. */
export interface Review {
  readonly pr: {
    readonly number: number
    readonly title: string
    /** The pull request's description as its author wrote it, markdown; '' when there is none. */
    readonly body: string
    readonly url: string
    readonly author: string
    readonly baseBranch: string
    readonly headBranch: string
    /** The head the review is of, a full SHA. */
    readonly head: string
    /** The merge base of the base branch and the head, the diff's old side. */
    readonly base: string
  }
  /** The remote the record and head were fetched from, which `margin review` is run with again. */
  readonly remote: string
  /** The reviewer's GitHub login. */
  readonly viewer: string
  /** The pull request is the reviewer's own: the review can only comment. */
  readonly own: boolean
  /** The record's commit on `refs/margin/<n>`, and the head it was written at. */
  readonly record: { readonly commit: string; readonly head: string }
  readonly freshness: Freshness
  /** The record's headline, or the pull request's title. */
  readonly title: string
  readonly text: string
  /** The record's groups in reading order, then Other; empty when the record is stale. */
  readonly groups: readonly Group[]
  /** The record's terms, in the order `glossary.yaml` lists them. */
  readonly glossary: readonly Term[]
}

/** Which way a review goes. On the reviewer's own pull request it is always `comment`. */
export type Verdict = 'comment' | 'approve' | 'request_changes'

/** A comment drafted on one line: `RIGHT` is the head's side, `LEFT` the merge base's. */
export interface Draft {
  readonly path: string
  readonly line: number
  readonly side: 'RIGHT' | 'LEFT'
  readonly body: string
}

/** What the page posts to `/submit`. */
export interface Submission {
  readonly drafts: readonly Draft[]
  readonly summary: string
  readonly verdict: Verdict
}

/** The four steps `review` takes before the page can draw, in the order it takes them. */
export type StepName = 'fetch' | 'read' | 'check' | 'draw'

export interface Step {
  readonly name: StepName
  /** What the step does, in the page's words. */
  readonly label: string
  /** What it works on: the refs, the commit, the head; empty until it starts. */
  readonly detail: string
  readonly state: 'done' | 'now' | 'next' | 'failed'
}

/**
 * How far `review` has got, which the page shows while the review is built. The page opens
 * as soon as `review` starts, so it can arrive before any step has.
 */
export interface Progress {
  readonly pr: number
  readonly steps: readonly Step[]
  /** Set once the review is built; the page then reads `/review.json`. */
  readonly ready: boolean
  /** Why the review could not be built, as the terminal says it; null while it can be. */
  readonly failed: string | null
}

/**
 * What `publish` embeds in its page: the review, and when it was published. The page then
 * draws it read-only, a snapshot of the head the record was written at.
 */
export interface Published {
  readonly review: Review
  /** When it was published, ISO 8601. */
  readonly at: string
}

/**
 * The id of the published page's JSON element, and the attribute that marks it sealed: its
 * text is then the ciphertext of the `Published` it would otherwise hold.
 */
export const PUBLISHED_ID = 'margin-published'
export const PUBLISHED_SEALED = 'data-margin-sealed'
