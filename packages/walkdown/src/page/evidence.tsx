import { useState } from 'react'
import type { Note } from '../record/schema.ts'
import { parseHunkRef } from '../record/walk.ts'
import type { FileChange, FoldedHunk, HunkLine } from '../view/model.ts'
import { Icon } from './glyphs.tsx'
import { MarkdownView } from './markdown.tsx'
import { HUE, Label, Rich, TINT } from './rich.tsx'

/*
 * What a claim page carries after its body and rows: `NOTES · n` as tinted boxes, then
 * `FILES · n` folded. Both are the popout round's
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

/** `NOTES · n` as tinted boxes, when the claim has notes. */
export function Notes({ notes, here }: { notes: readonly Note[]; here: string }) {
  if (notes.length === 0) return null
  return (
    <section data-notes className="mt-8">
      <Label>Notes · {notes.length}</Label>
      <div className="flex flex-col gap-3">
        {notes.map((n) => (
          <NoteView key={n.id} note={n} here={here} />
        ))}
      </div>
    </section>
  )
}

/** `FILES · n`, each folded, when the claim has code. */
export function Files({ files }: { files: readonly FileChange[] }) {
  if (files.length === 0) return null
  return (
    <section data-files className="mt-8">
      <Label>Files · {files.length}</Label>
      <div className="flex flex-col gap-2">
        {files.map((f) => (
          <FileView key={f.path} file={f} />
        ))}
      </div>
    </section>
  )
}
