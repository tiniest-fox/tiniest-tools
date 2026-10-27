// # The document
//
// A file as a document, as the chosen view draws it
// (`.atelier/2026-10/doc-view/2026-10-22-final/convention-code-v4.tsx`): the title above the
// imports, each region a serif heading with its intro, each section headed by its doc
// comment's first sentence with the name in mono beside it, then the rest of the doc as
// prose, then the code with its notes in the margin.
//
// The page is laid out against the view's own width rather than the window's, so a host may
// put it in a column beside a file tree and the code's ground still runs to the view's edge.

import type { ReactNode } from 'react'
import type { Doc, Line, Part, Row } from '../read/model.ts'
import { CodeBlock } from './code.tsx'
import { unfolded } from './layout.ts'
import { FenceContext, inline, Md } from './markdown.tsx'

/** The page every view draws in: the width, measure and margin the person settled. */
export function Page({ children }: { children: ReactNode }) {
  return (
    <div className="lh">
      <div className="lh-page">
        <div className="lh-inner">{children}</div>
      </div>
    </div>
  )
}

/** A document's lines as a code block's rows, with nothing changed. */
const rowsOf = (lines: readonly Line[]): Row[] =>
  lines.map((l) => ({ n: l.n, was: null, tone: null, text: l.text, runs: l.runs }))

/** The file's name, the last part of its path. */
export const baseName = (path: string): string => path.split('/').at(-1) ?? path

/** One part of a convention document: a region, prose, a section, or code. */
export function PartView({ p }: { p: Part }) {
  switch (p.t) {
    case 'region':
      return (
        <>
          <h2 className="lh-h2" id={p.id}>
            {inline(p.text)}
          </h2>
          {p.intro === '' ? null : (
            <div className="lh-prose">
              <Md md={p.intro} />
            </div>
          )}
        </>
      )
    case 'prose':
      return (
        <div className="lh-prose">
          <Md md={p.md} />
        </div>
      )
    case 'section':
      return (
        <>
          <h3 className="lh-h3" id={p.id} data-plain={p.head === null ? '' : undefined}>
            {p.head === null ? p.name : inline(p.head)}
            {p.head === null ? null : <span className="lh-name">{p.name}</span>}
          </h3>
          {p.doc === '' ? null : (
            <div className="lh-prose">
              <Md md={p.doc} />
            </div>
          )}
          <CodeBlock drawn={unfolded(rowsOf(p.code.lines))} notes={p.code.notes} />
        </>
      )
    case 'code':
      return <CodeBlock drawn={unfolded(rowsOf(p.code.lines))} notes={p.code.notes} />
    default:
      return null
  }
}

/**
 * A file as a document: by the convention, as a markdown page, or as numbered code. `path`
 * false leaves out the path line above the title, for a host that names the file itself, as
 * longhand's own browser does in its jump box.
 */
export function DocView({ doc, path = true }: { doc: Doc; path?: boolean }) {
  return (
    <Page>
      {path ? <div className="lh-file">{doc.path}</div> : null}
      {doc.kind === 'code' ? (
        <>
          <h1 className="lh-title">{baseName(doc.path)}</h1>
          <CodeBlock drawn={unfolded(rowsOf(doc.lines))} notes={[]} />
        </>
      ) : (
        <FenceContext value={doc.fences}>
          {doc.kind === 'markdown' ? (
            <div className="lh-prose lh-md">
              <Md md={doc.md} />
            </div>
          ) : (
            <>
              <h1 className="lh-title">{inline(doc.title ?? baseName(doc.path))}</h1>
              {doc.parts.map((p, i) => (
                <PartView key={p.t === 'region' || p.t === 'section' ? p.id : i} p={p} />
              ))}
            </>
          )}
        </FenceContext>
      )}
    </Page>
  )
}
