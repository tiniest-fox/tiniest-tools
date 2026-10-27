// # The wire
//
// What the server sends the page, as JSON. Values only, like `read/model.ts`, because the page
// imports it too: the two ends of the wire read one set of shapes.

import type { Doc, DocDiff } from '../read/model.ts'

/** Where diff mode measures from: the merge base of `HEAD` with `ref`. */
export interface Base {
  readonly ref: string
  readonly sha: string
}

/** A path that differs between the base and the working tree. */
export interface Changed {
  readonly path: string
  readonly status: 'added' | 'modified' | 'deleted'
}

/** The checkout as the page lists it. */
export interface Tree {
  /** The checkout's folder name, for the window's title. */
  readonly name: string
  /** Every file in the working tree that git does not ignore, `/`-separated, sorted. */
  readonly files: readonly string[]
  /** Null when `HEAD` shares no history with the base ref, or the ref does not resolve. */
  readonly base: Base | null
  /** Empty when there is no base. */
  readonly changed: readonly Changed[]
}

/** One file, as the mode asks for it. */
export type Model =
  | { readonly mode: 'working'; readonly doc: Doc }
  | {
      readonly mode: 'diff'
      readonly diff: DocDiff
      /** What the change is against, as the page names it: `main @ 6a0365a`. */
      readonly against: string
    }

/**
 * One settled burst of saves. `paths` are the checkout's files it touched, `.git`'s own among
 * them when a ref moved; empty when the platform named no file, so the page rereads what it
 * shows.
 */
export interface Saved {
  readonly paths: readonly string[]
  /**
   * When the burst settled, in ms since the epoch. The event stream sends its last event to a
   * page as it connects, which a page that loaded since has already read past.
   */
  readonly at: number
}

/** Where the page reads its events. */
export const EVENTS = '/events'
