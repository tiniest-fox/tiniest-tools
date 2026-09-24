import fs from 'node:fs'
import path from 'node:path'
import type { Problem } from './problems.ts'
import { error } from './problems.ts'
import type { Item, Walkdown } from './schema.ts'
import { everyItem, hunkRefsOf, parseHunkRef } from './walk.ts'

/*
 * What the schema cannot say: ids are unique, every anchor lands, every edge names a
 * sibling, every image exists. Anything about the commit — whether a hunk id resolves,
 * what is uncovered — needs the repository and lives in `coverage.ts`.
 */
export function structural(root: Walkdown, recordFile: string): Problem[] {
  const located = everyItem(root)
  const problems: Problem[] = []

  const ids = new Map<string, string>()
  for (const { item, path: at } of located) {
    const seen = ids.get(item.id)
    if (seen !== undefined) {
      problems.push(
        error(
          `${at}id`,
          `"${item.id}" is also the id of ${seen === '' ? 'the record' : seen.replace(/\.$/, '')}`,
        ),
      )
    } else {
      ids.set(item.id, at)
    }
  }

  for (const { item, path: at } of located) {
    if (item.items !== undefined && item.kind === undefined) {
      problems.push(error(`${at}kind`, 'an element with items says how they are laid out'))
    }
    if (item.items === undefined && item.edges !== undefined) {
      problems.push(error(`${at}edges`, 'edges without items'))
    }
    problems.push(...edgeTargets(item, at))
    problems.push(...pageIds(item, at))
    for (const [i, row] of (item.exposes ?? []).entries()) {
      if (row.opens !== undefined && !ids.has(row.opens)) {
        problems.push(error(`${at}exposes[${i}].opens`, `no element has the id "${row.opens}"`))
      }
    }
    problems.push(...images(item, at, path.dirname(recordFile)))
    for (const raw of hunkRefsOf(item)) {
      const ref = parseHunkRef(raw)
      if (ref.slice !== null && ref.slice.from > ref.slice.to) {
        problems.push(error(`${at}hunks`, `"${raw}" slices backwards`))
      }
    }
  }

  const noteIds = new Set<string>()
  for (const [i, note] of (root.notes ?? []).entries()) {
    if (noteIds.has(note.id)) problems.push(error(`notes[${i}].id`, `"${note.id}" is used twice`))
    noteIds.add(note.id)
    for (const on of note.on) {
      if (!ids.has(on)) problems.push(error(`notes[${i}].on`, `no element has the id "${on}"`))
    }
  }

  return problems
}

function edgeTargets(item: Item, at: string): Problem[] {
  const siblings = new Set((item.items ?? []).map((c) => c.id))
  const out: Problem[] = []
  for (const [i, [from, to]] of (item.edges ?? []).entries()) {
    for (const end of [from, to]) {
      if (!siblings.has(end)) {
        out.push(error(`${at}edges[${i}]`, `"${end}" is not one of this element's children`))
      }
    }
  }
  return out
}

function pageIds(item: Item, at: string): Problem[] {
  const seen = new Set<string>()
  const out: Problem[] = []
  for (const [i, page] of (item.pages ?? []).entries()) {
    if (seen.has(page.id)) out.push(error(`${at}pages[${i}].id`, `"${page.id}" is used twice`))
    seen.add(page.id)
  }
  return out
}

function images(item: Item, at: string, dir: string): Problem[] {
  const out: Problem[] = []
  const blocks = [
    ...(item.detail ?? []).map((b, i) => [b, `${at}detail[${i}]`] as const),
    ...(item.pages ?? []).flatMap((p, pi) =>
      p.blocks.map((b, i) => [b, `${at}pages[${pi}].blocks[${i}]`] as const),
    ),
  ]
  for (const [block, where] of blocks) {
    if (block.type !== 'image') continue
    if (!fs.existsSync(path.resolve(dir, block.src))) {
      out.push(error(`${where}.src`, `no file at ${block.src} (relative to the record)`))
    }
  }
  return out
}
