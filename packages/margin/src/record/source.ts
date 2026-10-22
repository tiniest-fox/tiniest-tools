import type { Document, LineCounter } from 'yaml'
import { isMap, isNode, isScalar, isSeq } from 'yaml'
import type { Place } from './model.ts'

/*
 * Where each field of a group file's header was written, so a problem found anywhere —
 * in the schema, against the diff, by the staleness test — names a file and a line.
 */

export type Segment = string | number

/** A file's YAML header, parsed. */
export interface YamlSource {
  readonly doc: Document
  readonly lines: LineCounter
  /** The file's number for the header's first line, less one. */
  readonly offset: number
}

/**
 * The line that holds `path`: a key's own line, or a list item's. A field that is missing
 * has no node, so the line of the map that should hold it stands in.
 */
function lineIn(src: YamlSource, path: readonly Segment[]): number {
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

/** A path as the author reads it: `pieces[1].lines[0]`. */
function pathOf(segments: readonly Segment[]): string {
  return segments.map((p, i) => (typeof p === 'number' ? `[${p}]` : i === 0 ? p : `.${p}`)).join('')
}

export const placeIn = (file: string, src: YamlSource, path: readonly Segment[]): Place => ({
  file,
  line: lineIn(src, path),
  path: pathOf(path),
})
