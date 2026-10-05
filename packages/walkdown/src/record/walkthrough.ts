import type { FlowGraph } from '@tiniestfox/kit/flow/graph'
import { flowGraph } from './flow.ts'
import type { WalkTable, Walkthrough } from './schema.ts'

/*
 * A walkthrough as a graph, and the addresses its table answers to. `check` reads both to
 * refuse what the page could not draw, and the view model to work out what each pick pins
 * down, so the two cannot read an address differently.
 *
 * Types only from the schema: the page imports this, and zod must stay out of the page.
 */

/**
 * A walkthrough's steps and options as a flow's graph: its ranks give the reading order, and
 * its loops are what `check` refuses, since a walk never goes back.
 */
export function walkGraph(walk: Walkthrough): FlowGraph {
  return flowGraph({
    type: 'flow',
    steps: walk.steps,
    hops: walk.hops.map((h) =>
      h.label === undefined
        ? { from: h.from, to: h.to }
        : { from: h.from, to: h.to, label: h.label },
    ),
  })
}

/** A table cell's key, `row\ncolumn`. A field's key is its name, which holds no newline. */
export const cellKey = (row: string, column: string): string => `${row}\n${column}`

/** The columns a row has: those it names, or every one. */
export const cellsOf = (table: WalkTable, row: WalkTable['rows'][number]): string[] =>
  table.columns.map((c) => c.name).filter((c) => row.cells === undefined || row.cells.includes(c))

/**
 * The cells and fields an address names, by key: a field, a whole row, a whole column (each
 * row that has it), or a row and a column joined at the last `.`. A column's name holds no
 * `.`, so the last one is the join.
 */
export function cellsAt(
  table: WalkTable,
  address: string,
): { ok: true; keys: string[] } | { ok: false; why: string } {
  const fields = [...(table.input ?? []), ...(table.fields ?? [])]
  if (fields.some((f) => f.name === address)) return { ok: true, keys: [address] }
  const row = table.rows.find((r) => r.name === address)
  if (row !== undefined) {
    return { ok: true, keys: cellsOf(table, row).map((c) => cellKey(row.name, c)) }
  }
  if (table.columns.some((c) => c.name === address)) {
    const keys = table.rows
      .filter((r) => cellsOf(table, r).includes(address))
      .map((r) => cellKey(r.name, address))
    return { ok: true, keys }
  }
  const dot = address.lastIndexOf('.')
  const at = table.rows.find((r) => r.name === address.slice(0, dot))
  const column = address.slice(dot + 1)
  if (dot < 0 || at === undefined || !table.columns.some((c) => c.name === column)) {
    return { ok: false, why: `"${address}" names no row, column or field of the table` }
  }
  if (!cellsOf(table, at).includes(column)) {
    return { ok: false, why: `the row "${at.name}" has no "${column}" cell` }
  }
  return { ok: true, keys: [cellKey(at.name, column)] }
}

/** How an example keyed by the option into its outcome is written: `from → to`. */
export const VIA = ' → '

/** An example's key taken apart: the outcome, and the step the option leaves, if written. */
export function exampleKey(key: string): { from: string | null; outcome: string } {
  const at = key.lastIndexOf(VIA)
  return at < 0
    ? { from: null, outcome: key }
    : { from: key.slice(0, at), outcome: key.slice(at + VIA.length) }
}
