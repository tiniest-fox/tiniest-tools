import type { Screen } from '../view/model.ts'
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
 * The screens from the top page up to `id`, following each one's parent. The stack is
 * this chain and nothing else, so a link that opens a drawer three levels down — an
 * `exposes` row — opens the two above it too, and the spines say how it was reached.
 */
export function chain(screens: ReadonlyMap<string, Screen>, id: string): Screen[] {
  const out: Screen[] = []
  let at = screens.get(id)
  while (at !== undefined) {
    out.unshift(at)
    at = at.parent === null ? undefined : screens.get(at.parent.screen)
  }
  // An id nothing names, or a chain cut off above, is empty rather than a broken stack.
  return out[0]?.id === TOP ? out : []
}
