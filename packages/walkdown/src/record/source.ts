import type { Document, LineCounter } from 'yaml'
import { isMap, isNode, isScalar, isSeq } from 'yaml'
import type { Place } from './problems.ts'

/*
 * Where each part of the assembled record was written, so a problem found in the tree
 * names a file and a line. It sits beside the record rather than in it: the record is
 * what the page embeds, and the schema names only what the page draws.
 */

export type Segment = string | number

/** A YAML text inside a claim file — its header, or a figure's fence — parsed. */
export interface YamlSource {
  readonly doc: Document
  readonly lines: LineCounter
  /** The file's number for the text's first line, less one. */
  readonly offset: number
}

export interface BlockSource {
  /** The first line of prose, or the line of a figure's opening fence. */
  readonly line: number
  /** A figure's YAML; `null` for prose. */
  readonly yaml: YamlSource | null
}

export interface ClaimSource {
  /** Relative to the record folder, `/`-joined. */
  readonly file: string
  readonly header: YamlSource
  /** One per body block, in order. */
  readonly blocks: readonly BlockSource[]
}

/** Every claim's file, keyed by the path `everyClaim` gives the claim. */
export type Sources = ReadonlyMap<string, ClaimSource>

/** Every payload file a flow names, keyed by its path relative to the record folder. */
export type PayloadSources = ReadonlyMap<string, YamlSource>

/**
 * The line that holds `path` in a YAML text: a key's own line, or a list item's. A field
 * that is missing has no node, so the line of the map that should hold it stands in.
 */
export function lineIn(src: YamlSource, path: readonly Segment[]): number {
  const line = (offset: number): number => src.lines.linePos(offset).line + src.offset
  for (let n = path.length; n > 0; n--) {
    const parent = n === 1 ? src.doc.contents : src.doc.getIn(path.slice(0, n - 1), true)
    const last = path[n - 1]
    if (isMap(parent)) {
      const key = parent.items.find((p) => isScalar(p.key) && p.key.value === last)?.key
      if (isNode(key) && key.range) return line(key.range[0])
    } else if (isSeq(parent) && typeof last === 'number') {
      const item = parent.items[last]
      if (isNode(item) && item.range) return line(item.range[0])
    }
  }
  const root = src.doc.contents
  return isNode(root) && root.range ? line(root.range[0]) : src.offset + 1
}

/** A path as the author reads it: `code[1]`, `hops[0].to`. */
export function pathOf(segments: readonly Segment[]): string {
  return segments.map((p, i) => (typeof p === 'number' ? `[${p}]` : i === 0 ? p : `.${p}`)).join('')
}

export const placeIn = (file: string, src: YamlSource, path: readonly Segment[]): Place => ({
  file,
  line: lineIn(src, path),
  path: pathOf(path),
})

/**
 * Where a field of a claim was written. `fields` is the path within the assembled claim:
 * `['code', 1]` is in the header, `['body', 2, 'steps', 1]` inside the third block's
 * fence, and `[]` the claim's file itself.
 */
export function placeOf(sources: Sources, claim: string, fields: readonly Segment[]): Place | null {
  const src = sources.get(claim)
  if (src === undefined) return null
  if (fields.length === 0) return { file: src.file, line: 1, path: '' }
  const [first, index, ...rest] = fields
  if (first === 'body' && typeof index === 'number') {
    const block = src.blocks[index]
    if (block === undefined) return { file: src.file, line: 1, path: '' }
    if (block.yaml === null || rest.length === 0)
      return { file: src.file, line: block.line, path: '' }
    return placeIn(src.file, block.yaml, rest)
  }
  return placeIn(src.file, src.header, fields)
}
