import { useState } from 'react'

// # The annotated overlay
//
// Lines with notes beside them — café, naïve, 😀 — each note level with its first line.

// ## Layout
//
// How wide each column is, and how the rows sit.

/** The lines' width beside their rows. */
const LINES_W = 560
const GUTTER = 24 // the room the wires cross
const SIDE = sideOf(LINES_W)

/**
 * Where each row sits. A row that would overlap the one above is pushed down.
 *
 * Only the first may rise over the top.
 */
export function place(notes: readonly number[]): number[] {
  // Each row starts where the last one ended.
  let floor = 0
  return notes.map((n) => {
    const t = Math.max(floor, n) // never above the floor
    floor = t + GUTTER
    return t
  })
}

export const sideOf = (w: number): number => w + SIDE

export function bare(): void {}

// ## The view

/** A row the reader points at. */
export class Pointer {
  /** The row lit, or null. */
  lit: number | null = null

  /** Lights a row. */
  point(i: number): void {
    this.lit = i
  }
}

export interface Props {
  readonly notes: readonly number[]
}

export const hook = () => useState(0)
