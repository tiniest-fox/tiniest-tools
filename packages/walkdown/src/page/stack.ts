import type { Page } from '../view/model.ts'
import { TOP } from '../view/model.ts'

/*
 * The drawer stack as the drawer round settled it
 * (`.atelier/2026-09/drawer-stack/2026-09-24-final/spines-v2.tsx`), without React, so
 * `node --test` can reach it: Node cannot strip JSX.
 *
 * Every level beneath the top drawer, the top page included, is a spine of a set width,
 * and the drawer takes what is left. The spines nearest the top page drop first when the
 * drawer would go under its minimum, but the newest one always stays, because it is the
 * way back — on a phone that leaves one spine beside the drawer.
 */

/** A spine's width. `--spacing-spine` in `theme.css` says the same, for `w-spine`. */
export const SPINE = 40
/** The narrowest the drawer goes while a spine can still be dropped to make room. */
export const DRAWER_MIN = 640

/**
 * How many of the most recent spines show, and the drawer's width, when `depth` drawers
 * are open. `depth` has no ceiling: the view model's level is unbounded.
 */
export function layout(viewport: number, depth: number): { shown: number; drawer: number } {
  if (depth === 0) return { shown: 0, drawer: 0 }
  const room = Math.floor((viewport - DRAWER_MIN) / SPINE)
  const shown = Math.min(depth, Math.max(1, room))
  return { shown, drawer: viewport - shown * SPINE }
}

/**
 * The pages from the top page up to `id`, following each one's parent: the stack a page
 * loads with when it starts on a drawer, since no route has been walked yet.
 */
export function chain(pages: ReadonlyMap<string, Page>, id: string): Page[] {
  const out: Page[] = []
  let at = pages.get(id)
  while (at !== undefined) {
    out.unshift(at)
    at = at.parent === null ? undefined : pages.get(at.parent.page)
  }
  // An id nothing names, or a chain cut off above, is empty rather than a broken stack.
  return out[0]?.id === TOP ? out : []
}

/*
 * Once the page is open the stack is the reader's route: the page ids in the order they
 * were opened, the top page first. It is not the tree. A reference can open a claim in
 * another branch, and the spines have to say where the reader came from, so the way back
 * goes back there rather than up to the claim's parent. For the same reason a claim
 * already in the stack is pushed again, not closed back to: closing back would drop the
 * pages opened since, and those are the way the reader came.
 */

/** Opening `id`, from a row, a step or a reference: pushed over whatever is open. */
export const push = (stack: readonly string[], id: string): string[] => [...stack, id]

/** Prev and next walk the top drawer's neighbours, so they replace it rather than stack. */
export const swap = (stack: readonly string[], id: string): string[] =>
  stack.length > 1 ? [...stack.slice(0, -1), id] : push(stack, id)

/** Back to the page at `level`: everything opened over it closes. */
export const backTo = (stack: readonly string[], level: number): string[] =>
  stack.slice(0, Math.max(1, level + 1))
