import type { Item, Walkdown } from './schema.ts'
import { HUNK_REF } from './schema.ts'

/** One element with the YAML path that reaches it, for a message that names the field. */
export interface Located {
  readonly item: Item
  readonly path: string
  readonly depth: number
  readonly parent: Item | null
}

/** Every element in the tree, root first, in document order. */
export function everyItem(root: Walkdown): Located[] {
  const out: Located[] = []
  const visit = (item: Item, path: string, depth: number, parent: Item | null): void => {
    out.push({ item, path, depth, parent })
    item.items?.forEach((child, i) => visit(child, `${path}items[${i}].`, depth + 1, item))
  }
  visit(root, '', 0, null)
  return out
}

/** The elements below `item`, itself excluded, in document order. */
export function descendants(item: Item): Item[] {
  const out: Item[] = []
  for (const child of item.items ?? []) {
    out.push(child)
    out.push(...descendants(child))
  }
  return out
}

export const hasChildren = (item: Item): boolean => (item.items?.length ?? 0) > 0
export const hasGrandchildren = (item: Item): boolean => (item.items ?? []).some(hasChildren)

export interface HunkRef {
  readonly raw: string
  readonly file: string
  readonly index: number
  /** The hunk id without the slice: what `walkdown hunks` prints. */
  readonly id: string
  readonly slice: { readonly from: number; readonly to: number } | null
}

/** A hunk reference taken apart. The schema has already checked the shape. */
export function parseHunkRef(raw: string): HunkRef {
  const m = HUNK_REF.exec(raw)
  const g = m?.groups
  if (g === undefined || g['file'] === undefined || g['index'] === undefined) {
    throw new Error(`not a hunk id: ${raw}`)
  }
  const slice =
    g['from'] === undefined || g['to'] === undefined
      ? null
      : { from: Number(g['from']), to: Number(g['to']) }
  return {
    raw,
    file: g['file'],
    index: Number(g['index']),
    id: `${g['file']}#${g['index']}`,
    slice,
  }
}

/** Every hunk reference an element makes, at its foot and in its detail, in order. */
export function hunkRefsOf(item: Item): string[] {
  const inline = (item.detail ?? []).flatMap((b) => (b.type === 'hunks' ? b.refs : []))
  return [...(item.hunks ?? []), ...inline]
}
