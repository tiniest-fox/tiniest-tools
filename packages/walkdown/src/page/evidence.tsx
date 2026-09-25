import { useState } from 'react'
import type { Block, Note } from '../record/schema.ts'
import { parseHunkRef } from '../record/walk.ts'
import type { FileChange, FoldedHunk, HunkLine } from '../view/model.ts'
import { FigureView } from './figure.tsx'
import { Icon } from './glyphs.tsx'
import { MarkdownView } from './markdown.tsx'
import { HUE, Label, Rich, TINT } from './rich.tsx'

/*
 * What an element carries under its head, wherever it is drawn — in a drawer, or opened
 * out in place by a stage with no children: its detail blocks, then `NOTES · n` as tinted
 * boxes, then `FILES · n` folded. The notes and files are the popout round's
 * (`.atelier/2026-09/popout/2026-09-24-final/`), which the drawer round kept.
 */

/**
 * A note: its kind's icon and word, where else it sits, a title, and the author's markdown.
 * A hairline box on its kind's tint, with no coloured edge.
 */
function NoteView({ note, here }: { note: Note; here: string }) {
  const also = note.on.filter((id) => id !== here)
  // A kind's word stays ink; info's is muted.
  const word = note.kind === 'info' ? 'text-muted' : 'text-ink'
  return (
    <article data-note={note.id} className={`border border-rule ${TINT[note.kind]} px-4 py-3`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className={HUE[note.kind]}>
          <Icon name={note.kind} />
        </span>
        <span className={`font-mono text-label uppercase ${word}`}>{note.kind}</span>
        {also.length > 0 && (
          <span className="font-mono text-tag text-muted">also on {also.join(', ')}</span>
        )}
      </div>
      <h4 className="mt-1 leading-[1.4] font-semibold">
        <Rich text={note.title} />
      </h4>
      <div className="mt-2">
        <MarkdownView text={note.body} size="small" />
      </div>
    </article>
  )
}

const ROW: Readonly<Record<HunkLine['kind'], string>> = {
  context: '',
  added: 'bg-added-bg',
  removed: 'bg-removed-bg',
}
const INK: Readonly<Record<HunkLine['kind'], string>> = {
  context: 'text-ink',
  added: 'text-added',
  removed: 'text-removed',
}
const MARK: Readonly<Record<HunkLine['kind'], string>> = { context: '', added: '+', removed: '−' }

/** `path#2:1-16` keeps lines 1 to 16 of its hunk; a whole hunk says nothing. */
function sliceOf(ref: string): string | null {
  const slice = parseHunkRef(ref).slice
  return slice === null ? null : `lines ${slice.from}–${slice.to} of this hunk`
}

/** One hunk: its header on `raised`, then its lines numbered old and new, never wrapped. */
function HunkView({ hunk }: { hunk: FoldedHunk }) {
  if (hunk.state !== 'read') {
    return (
      <div className="bg-raised px-3 py-1 font-mono text-meta text-muted">
        {hunk.ref}
        {hunk.state === 'missing' && ` — ${hunk.reason}`}
      </div>
    )
  }
  const at = /^(@@[^@]*@@)(.*)$/.exec(hunk.header)
  const context = at?.[2]?.trim() ?? ''
  const slice = sliceOf(hunk.ref)
  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-2 bg-raised px-3 py-1 font-mono text-meta text-muted">
        <span>{at?.[1] ?? hunk.header}</span>
        {context !== '' && <span className="truncate">{context}</span>}
        {slice !== null && <span className="ml-auto">{slice}</span>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse font-mono text-code">
          <tbody>
            {hunk.lines.map((l, i) => (
              <tr key={i} className={ROW[l.kind]}>
                <td className="w-[1%] px-1.5 text-right align-top text-muted select-none">
                  {l.old ?? ''}
                </td>
                <td className="w-[1%] px-1.5 text-right align-top text-muted select-none">
                  {l.new ?? ''}
                </td>
                <td className={`w-[1%] pl-1.5 align-top select-none ${INK[l.kind]}`}>
                  {MARK[l.kind]}
                </td>
                <td className={`pr-3 pl-1 align-top whitespace-pre ${INK[l.kind]}`}>
                  {l.text === '' ? ' ' : l.text}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** A file, folded: a row that opens on a click to its hunks. */
function FileView({ file }: { file: FileChange }) {
  const [open, setOpen] = useState(false)
  const slash = file.path.lastIndexOf('/')
  const counts = file.counts
  return (
    <section data-file={file.path} className="border border-rule">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left hover:bg-raised"
      >
        <span className="text-muted">
          <Icon name="page" size={13} />
        </span>
        <span className="min-w-0 flex-1 font-mono text-meta break-all">
          <span className="text-muted">{file.path.slice(0, slash + 1)}</span>
          <span className="font-medium text-ink">{file.path.slice(slash + 1)}</span>
        </span>
        {counts !== undefined && (
          <span className="font-mono text-meta whitespace-nowrap">
            {counts.added > 0 && <span className="text-added">+{counts.added}</span>}
            {counts.added > 0 && counts.removed > 0 && ' '}
            {counts.removed > 0 && <span className="text-removed">−{counts.removed}</span>}
          </span>
        )}
        {file.hunks.length > 1 && (
          <span className="font-mono text-meta text-muted">{file.hunks.length} hunks</span>
        )}
        <span className={`text-muted ${open ? '-rotate-90' : 'rotate-90'}`}>
          <Icon name="chevron" size={12} />
        </span>
      </button>
      {open && (
        <div className="flex flex-col gap-2 border-t border-rule pb-1">
          {file.hunks.map((h, i) => (
            <HunkView key={i} hunk={h} />
          ))}
        </div>
      )}
    </section>
  )
}

/** A table block: mono headings, cells in markdown, on hairline rules. */
function TableView({ block }: { block: Extract<Block, { type: 'table' }> }) {
  return (
    <figure className="m-0">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-small">
          <thead>
            <tr>
              {block.columns.map((c, i) => (
                <th
                  key={i}
                  className="border-b border-rule-strong px-2 py-1.5 text-left align-bottom font-mono text-label font-medium text-muted uppercase"
                >
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, r) => (
              <tr key={r} className="border-b border-rule">
                {row.map((cell, i) => (
                  <td key={i} className="px-2 py-1.5 align-top">
                    <MarkdownView text={cell} size="small" />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {block.caption !== undefined && (
        <figcaption className="mt-1.5 text-small text-muted">{block.caption}</figcaption>
      )}
    </figure>
  )
}

/**
 * A detail block. `prose` is markdown, an `excerpt` is the record's text as written, and a
 * `before-after` is drawn as a figure. A `hunks` block is not drawn yet: its hunks are not
 * resolved by the view model, so it lists its refs rather than drawing as something else.
 */
function BlockView({ block }: { block: Block }) {
  if (block.type === 'table') return <TableView block={block} />
  if (block.type === 'image') {
    return (
      <figure className="m-0">
        <img src={block.src} alt={block.alt} className="max-w-full border border-rule" />
        {block.caption !== undefined && (
          <figcaption className="mt-1.5 text-small text-muted">{block.caption}</figcaption>
        )}
      </figure>
    )
  }
  if (block.type === 'prose') return <MarkdownView text={block.text} size="body" />
  if (block.type === 'before-after') {
    return (
      <FigureView
        figure={{
          sides: [
            { label: 'before', ...block.before },
            { label: 'after', ...block.after },
          ],
        }}
      />
    )
  }
  if (block.type === 'excerpt') {
    return (
      <figure className="border border-rule">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-rule px-3 py-1.5">
          <span className="font-mono text-label text-muted uppercase">
            {block.src === 'derived' ? 'Derived' : 'As written'}
          </span>
          <span className="font-mono text-where text-muted">{block.where}</span>
        </div>
        <pre className="max-h-72 overflow-auto bg-raised px-3 py-2.5 font-mono text-code whitespace-pre-wrap">
          {block.text}
        </pre>
        {block.how !== undefined && (
          <figcaption className="border-t border-rule px-3 py-1.5 text-small text-muted">
            {block.how}
          </figcaption>
        )}
      </figure>
    )
  }
  return (
    <div className="border border-dashed border-rule px-3 py-2 font-mono text-meta text-muted">
      hunks, not drawn yet: {block.refs.join(', ')}
    </div>
  )
}

/** An element's own detail, notes and files, each only when it has some. */
export function Carried({
  id,
  blocks,
  notes,
  files,
}: {
  id: string
  blocks: readonly Block[]
  notes: readonly Note[]
  files: readonly FileChange[]
}) {
  return (
    <>
      {blocks.length > 0 && (
        <div className="mt-5 flex flex-col gap-4">
          {blocks.map((b, i) => (
            <BlockView key={i} block={b} />
          ))}
        </div>
      )}
      {notes.length > 0 && (
        <section data-notes className="mt-5">
          <Label>Notes · {notes.length}</Label>
          <div className="flex flex-col gap-3">
            {notes.map((n) => (
              <NoteView key={n.id} note={n} here={id} />
            ))}
          </div>
        </section>
      )}
      {files.length > 0 && (
        <section data-files className="mt-5">
          <Label>Files · {files.length}</Label>
          <div className="flex flex-col gap-2">
            {files.map((f) => (
              <FileView key={f.path} file={f} />
            ))}
          </div>
        </section>
      )}
    </>
  )
}
