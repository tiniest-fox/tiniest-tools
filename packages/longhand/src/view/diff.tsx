// # The change
//
// A file's change as a document, as the diff round chose
// (`.atelier/2026-10/doc-view/2026-10-22-final/diff-v4.tsx`): only what changed, in file
// order, each under its region heading (once per run) and its section heading with the
// prose under both. Code reads as an ordinary diff, tinted, two number columns, no strike,
// with unchanged runs more than two lines from a change folded. A changed comment reads as
// its new text with each changed chunk marked in place and the old words on hover: a green
// dotted underline for words added, orange for words replaced, a red dot for words removed.

import { Fragment } from 'react'
import type { Change, DocDiff, Piece, Prose, ProseBlock, Text } from '../read/model.ts'
import { CodeBlock } from './code.tsx'
import { fold, unfolded } from './layout.ts'
import { baseName, Page } from './document.tsx'
import { inline, Md } from './markdown.tsx'

/** Lines of context kept either side of a change before the rest folds. */
const KEEP = 2

/** One changed chunk of a comment, marked in place with the old words in its tooltip. */
function Chunk({ p }: { p: Exclude<Piece, { k: 'same' }> }) {
  if (p.k === 'del')
    return (
      <span className="lh-ch" data-k="del" tabIndex={0}>
        <span className="lh-ch-dot" aria-label="words removed" />
        <span className="lh-ch-tip" role="tooltip">
          <span className="lh-ch-label">removed</span>
          <span className="lh-ch-was">{inline(p.was)}</span>
        </span>
      </span>
    )
  // The space after the last word is outside the mark, so the underline stops at the word.
  const s = p.s.trimEnd()
  return (
    <>
      <span className="lh-ch" data-k={p.k} tabIndex={0}>
        {inline(s)}
        <span className="lh-ch-tip" role="tooltip">
          <span className="lh-ch-label">{p.k === 'add' ? 'added' : 'was'}</span>
          {p.k === 'swap' ? <span className="lh-ch-was">{inline(p.was)}</span> : null}
        </span>
      </span>
      {p.s.length > s.length ? ' ' : null}
    </>
  )
}

/** The new text, each change marked in place. */
function Chunks({ pieces }: { pieces: readonly Piece[] }) {
  return (
    <>
      {pieces.map((p, i) =>
        p.k === 'same' ? <Fragment key={i}>{inline(p.s)}</Fragment> : <Chunk key={i} p={p} />,
      )}
    </>
  )
}

/** A heading's words: marked where they changed. */
const HeadText = ({ t }: { t: Text }) =>
  t.pieces === null ? <>{inline(t.now)}</> : <Chunks pieces={t.pieces} />

/**
 * A fence, heading or table compared whole: drawn as written, its change marked around it
 * rather than word by word, since a word diff inside code says nothing a reader can use.
 */
function WholeBlock({ md, change }: { md: string; change: 'add' | 'swap' }) {
  return (
    <div className="lh-ch-block" data-k={change} tabIndex={0}>
      <Md md={md} />
      <span className="lh-ch-tip" role="tooltip">
        <span className="lh-ch-label">{change === 'add' ? 'added' : 'changed'}</span>
      </span>
    </div>
  )
}

/** One block of a changed comment, in the element it is written as. */
function BlockView({ b }: { b: ProseBlock }) {
  if (b.k === 'para')
    return (
      <p>
        <Chunks pieces={b.pieces} />
      </p>
    )
  if (b.k === 'quote')
    return (
      <blockquote>
        <Chunks pieces={b.pieces} />
      </blockquote>
    )
  if (b.k === 'list') {
    const items = b.items.map((it, i) => (
      <li key={i}>
        <Chunks pieces={it} />
      </li>
    ))
    return b.ordered ? <ol>{items}</ol> : <ul>{items}</ul>
  }
  return b.change === 'same' ? <Md md={b.md} /> : <WholeBlock md={b.md} change={b.change} />
}

/** Prose under a heading: block by block, marked where it changed; as written where not. */
function ProseText({ t }: { t: Prose }) {
  if (t.blocks !== null)
    return (
      <div className="lh-prose">
        {t.blocks.map((b, i) => (
          <BlockView key={i} b={b} />
        ))}
      </div>
    )
  if (t.now.trim() === '') return null
  return (
    <div className="lh-prose">
      <Md md={t.now} />
    </div>
  )
}

/** One change in a file: a region, prose, a section, or code. */
function ChangeView({ c }: { c: Change }) {
  switch (c.t) {
    case 'region':
      return (
        <>
          <h2 className="lh-h2" id={c.id}>
            <HeadText t={c.head} />
          </h2>
          <ProseText t={c.intro} />
        </>
      )
    case 'prose':
      return <ProseText t={c.md} />
    case 'code':
      return <CodeBlock drawn={fold(c.rows, KEEP)} notes={[]} diff />
    case 'section':
      return (
        <div className="lh-change" id={c.id}>
          <h3 className="lh-h3" data-plain={c.head.now === c.name ? '' : undefined}>
            <HeadText t={c.head} />
            {c.head.now === c.name ? null : <span className="lh-name">{c.name}</span>}
            {c.status === 'changed' ? null : (
              <span className="lh-badge" data-status={c.status}>
                {c.status}
              </span>
            )}
          </h3>
          <ProseText t={c.doc} />
          {/* A section whose prose alone changed draws no code, as the round drew it. */}
          {!c.rows.some((r) => r.tone !== null) ? null : (
            <CodeBlock
              drawn={c.status === 'changed' ? fold(c.rows, KEEP) : unfolded(c.rows)}
              notes={c.notes}
              diff
            />
          )}
        </div>
      )
    default:
      return null
  }
}

/** How much changed, in a line under the title. */
function summaryOf(changes: readonly Change[]): string {
  const sections = changes.filter((c) => c.t === 'section')
  const count = (s: string) => sections.filter((c) => c.status === s).length
  const changed = count('changed')
  const parts = [
    changed > 0 ? `${changed} ${changed === 1 ? 'section' : 'sections'} changed` : null,
    count('new') > 0 ? `${count('new')} new` : null,
    count('removed') > 0 ? `${count('removed')} removed` : null,
  ]
  const said = parts.filter((p) => p !== null)
  return said.length === 0 ? 'No section changed.' : said.join(', ')
}

/**
 * A file's change: by the convention, or as the whole file's line diff. `path` false leaves
 * the file's path out of the line above the title, for a host that names the file itself; what
 * the change is against stays, since only the page says it.
 */
export function DiffView({
  diff,
  base,
  path = true,
}: {
  diff: DocDiff
  base?: string
  path?: boolean
}) {
  const changes = diff.changes
  const against = base === undefined ? null : `against ${base}`
  const line = path ? [diff.path, against].filter((s) => s !== null).join(' · ') : against
  return (
    <Page>
      {line === null ? null : <div className="lh-file">{line}</div>}
      <h1 className="lh-title">
        {diff.title === null ? baseName(diff.path) : <HeadText t={diff.title} />}
      </h1>
      {changes === null ? (
        <CodeBlock drawn={fold(diff.rows, KEEP)} notes={[]} diff />
      ) : changes.length === 0 ? (
        <div className="lh-summary">No change.</div>
      ) : (
        <>
          <div className="lh-summary">{summaryOf(changes)}</div>
          {changes.map((c, i) => (
            <ChangeView key={i} c={c} />
          ))}
        </>
      )}
    </Page>
  )
}
