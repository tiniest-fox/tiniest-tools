// # TypeScript
//
// TypeScript read by the convention, through oxc-parser: exact, and its spans count UTF-16
// units as JavaScript does, so they index the text directly. A file that does not parse
// returns null and is drawn as numbered code.

import { isObject } from '@tiniestfox/kit/json'
import type { Runs } from '@tiniestfox/kit/ui/syntax'
import { parseSync, type Expression, type Program } from 'oxc-parser'
import type { Span } from './model.ts'
import {
  readConvention,
  type Group,
  type RawComment,
  type Read,
  type Statement,
} from './convention.ts'
import { blockText, lineTable, lineText } from './text.ts'

/** A top-level statement, as oxc-parser gives it. */
type Top = Program['body'][number]

/** How a top-level statement reads: its group, name and kind. */
function classify(stmt: Top): { group: Group; name: string; kind: string } {
  const inner =
    stmt.type === 'ExportNamedDeclaration' && stmt.declaration !== null
      ? stmt.declaration
      : stmt.type === 'ExportDefaultDeclaration'
        ? stmt.declaration
        : stmt
  // Ifs, not a switch: the statement types are a long union, and every other one is code.
  const t = inner.type
  if (t === 'ImportDeclaration') return { group: 'imports', name: 'imports', kind: 'import' }
  if (t === 'FunctionDeclaration' || t === 'TSDeclareFunction')
    return { group: 'section', name: inner.id?.name ?? 'default', kind: 'function' }
  if (t === 'ClassDeclaration')
    return { group: 'section', name: inner.id?.name ?? 'default', kind: 'class' }
  if (t === 'TSInterfaceDeclaration')
    return { group: 'section', name: inner.id.name, kind: 'interface' }
  if (t === 'TSTypeAliasDeclaration') return { group: 'section', name: inner.id.name, kind: 'type' }
  if (t === 'VariableDeclaration') return binding(inner)
  if (t === 'TSEnumDeclaration') return { group: 'constants', name: inner.id.name, kind: 'enum' }
  return { group: 'statements', name: t, kind: 'statement' }
}

/**
 * A `const` or `let` holding a function or class is a section; any other binding is a
 * constant, joining the block of constants around it, as the person chose.
 */
function binding(decl: Extract<Top, { type: 'VariableDeclaration' }>): {
  group: Group
  name: string
  kind: string
} {
  const [first] = decl.declarations
  const name = first?.id.type === 'Identifier' ? first.id.name : 'binding'
  const fn =
    decl.declarations.length === 1 &&
    (decl.kind === 'const' || decl.kind === 'let') &&
    first?.init !== null &&
    first?.init !== undefined &&
    isFunctionOrClass(first.init)
  return { group: fn ? 'section' : 'constants', name, kind: decl.kind }
}

/** Through `as`, `satisfies`, `!` and parentheses, to a function or a class. */
function isFunctionOrClass(e: Expression): boolean {
  const t = e.type
  if (t === 'ArrowFunctionExpression' || t === 'FunctionExpression' || t === 'ClassExpression')
    return true
  if (
    t === 'TSAsExpression' ||
    t === 'TSSatisfiesExpression' ||
    t === 'TSNonNullExpression' ||
    t === 'ParenthesizedExpression'
  )
    return isFunctionOrClass(e.expression)
  return false
}

/** Any node of the tree, by the offsets every one carries. */
interface Node {
  readonly start: number
  readonly end: number
}

/** Every node under one, by its offsets: what a comment inside it may be about. */
function nodesIn(root: unknown, out: Node[] = []): Node[] {
  if (Array.isArray(root)) {
    for (const v of root) nodesIn(v, out)
    return out
  }
  if (!isObject(root)) return out
  const { start, end, type } = root
  if (typeof type === 'string' && typeof start === 'number' && typeof end === 'number')
    out.push({ start, end })
  for (const v of Object.values(root)) if (typeof v === 'object') nodesIn(v, out)
  return out
}

/**
 * The lines a comment inside a statement is about: the outermost node starting first after
 * it, inside the innermost node holding it. A comment closing a block has nothing after it
 * there, and covers the line below.
 */
function coverer(stmt: Top, lineAt: (offset: number) => number): (end: number) => Span | null {
  const nodes = nodesIn(stmt).toSorted((a, b) => a.start - b.start || b.end - a.end)
  return (end) => {
    const holder = nodes
      .filter((n) => n.start < end && n.end > end)
      .reduce<Node | null>(
        (best, n) => (best === null || n.end - n.start < best.end - best.start ? n : best),
        null,
      )
    const limit = holder?.end ?? stmt.end
    const next = nodes.find(
      (n) => n.start >= end && n.end <= limit && lineAt(n.start) > lineAt(end),
    )
    return next === undefined ? null : { from: lineAt(next.start), to: lineAt(next.end) }
  }
}

/** The grammar a TypeScript file's colour comes from. */
export const tsLang = (path: string): 'tsx' | 'ts' => (path.endsWith('x') ? 'tsx' : 'ts')

/** A TypeScript file by the convention, or null when it does not parse. */
export function readTs(path: string, text: string, runs: readonly Runs[] | null): Read | null {
  const parsed = parseSync(path, text, { lang: tsLang(path), sourceType: 'module' })
  if (parsed.errors.length > 0) return null
  const lineAt = lineTable(text)
  const comments: RawComment[] = parsed.comments.map((c) => ({
    start: c.start,
    end: c.end,
    md: c.type === 'Line' ? lineText([c.value]) : blockText(c.value),
    line: c.type === 'Line',
  }))
  const statements: Statement[] = parsed.program.body.map((stmt) => {
    const { group, name, kind } = classify(stmt)
    return { start: stmt.start, end: stmt.end, group, name, kind, cover: coverer(stmt, lineAt) }
  })
  // A `#!` line is no statement, and would otherwise not be drawn.
  if (text.startsWith('#!')) {
    const end = text.indexOf('\n') < 0 ? text.length : text.indexOf('\n')
    statements.unshift({
      start: 0,
      end,
      group: 'statements',
      name: 'hashbang',
      kind: 'statement',
      cover: () => null,
    })
  }
  return readConvention(path, text, { comments, statements }, runs)
}
