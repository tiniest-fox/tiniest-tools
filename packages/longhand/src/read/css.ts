// # CSS
//
// CSS read by the convention, through postcss, which keeps comments as nodes with their
// offsets. `/* # */` is the title and `/* ## */` starts a region; a rule with a comment
// directly above it is a section, the comment its prose; uncommented rules run together as
// code. A comment inside a rule is a note over the declaration after it. A file postcss
// cannot parse returns null and is drawn as numbered code.

import type { Runs } from '@tiniestfox/kit/ui/syntax'
import { parse as parseCss, type ChildNode, type Root } from 'postcss'
import type { Span } from './model.ts'
import { readConvention, type RawComment, type Read, type Statement } from './convention.ts'
import { blockText, lineTable } from './text.ts'

/** A node's offsets into the text: from its first character to just past its last. */
function offsets(node: ChildNode): Span | null {
  const start = node.source?.start?.offset
  const end = node.source?.end?.offset
  return start === undefined || end === undefined ? null : { from: start, to: end }
}

/** A rule's name in its heading: the selector, or the at-rule as written. */
function nameOf(node: ChildNode): string {
  if (node.type === 'rule') return node.selector.replace(/\s+/g, ' ')
  if (node.type === 'atrule') return `@${node.name} ${node.params}`.trim()
  if (node.type === 'decl') return node.prop
  return 'comment'
}

/** A file's tree from postcss, or null when postcss cannot read it. */
function parse(text: string): Root | null {
  try {
    return parseCss(text)
  } catch {
    // postcss throws a CssSyntaxError on what it cannot read; the file then draws as code.
    return null
  }
}

/**
 * The lines a comment inside a rule is about: the node after it, among its siblings. A
 * comment last in its rule covers the line below.
 */
function coverer(root: Root, lineAt: (offset: number) => number): (end: number) => Span | null {
  const after = new Map<number, ChildNode>()
  root.walkComments((c) => {
    const end = offsets(c)?.to
    let next = c.next()
    while (next?.type === 'comment') next = next.next()
    if (end !== undefined && next !== undefined) after.set(end, next)
  })
  return (end) => {
    const node = after.get(end)
    const o = node === undefined ? null : offsets(node)
    return o === null ? null : { from: lineAt(o.from), to: lineAt(o.to) }
  }
}

/** A CSS file by the convention, or null when it does not parse. */
export function readCss(path: string, text: string, runs: readonly Runs[] | null): Read | null {
  const root = parse(text)
  if (root === null) return null
  const comments: RawComment[] = []
  root.walkComments((c) => {
    const o = offsets(c)
    if (o === null) return
    const raw = text.slice(o.from, o.to)
    comments.push({ start: o.from, end: o.to, md: blockText(raw.slice(2, -2)), line: false })
  })
  const cover = coverer(root, lineTable(text))
  const statements = root.nodes.flatMap((node): Statement[] => {
    const o = offsets(node)
    if (node.type === 'comment' || o === null) return []
    return [
      { start: o.from, end: o.to, group: 'section', name: nameOf(node), kind: node.type, cover },
    ]
  })
  return readConvention(path, text, { comments, statements }, runs, { uncommented: 'statements' })
}
