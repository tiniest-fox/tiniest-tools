import { useMemo, useState } from 'react'
import { Annotated, type DrawLines } from '@tiniestfox/kit/ui/annotated'
import { Coloured } from '@tiniestfox/kit/ui/code'
import { DiffLines, type DiffRow } from '@tiniestfox/kit/ui/diff-lines'
import { AskBox, AskMark, isAsking } from './ask.tsx'
import type { Draft, GapRow, Group, LineRow, Piece } from '../record/model.ts'
import { draftKey, type PageDraft } from './drafts.ts'
import { anchorOf, notesOf, type PieceNote } from './pieces.ts'
import { Inline } from './prose.tsx'
import { useReview } from './state.tsx'

/*
 * One piece of a file as the review draws it, the chosen study's compact notes
 * (`.atelier/2026-10/pr-review-page/2026-10-22-final/group-rail-v2.tsx`): the diff's lines,
 * new-side numbers only, as wide as the frame allows with only the text scrolling sideways;
 * the agent's notes in a column on the right, each tied to its lines by a bar and held level
 * with its first line, the code opening a gap where earlier notes would push one down. A
 * concern inside a note's range hangs under that note and thickens its bar at the line; one
 * outside every note is a row of its own, amber, and its line carries a dot in the gutter.
 * A + in the gutter opens a draft under any line, and a ? beside it a question; a published
 * page, which is read-only, draws neither.
 */

type Anchor = Pick<Draft, 'path' | 'line' | 'side'>

const KIND = { '+': 'added', '-': 'removed', ' ': 'context' } as const

function Editor({ anchor, outside }: { anchor: Anchor; outside: boolean }) {
  const r = useReview()
  const key = draftKey(anchor)
  const [body, setBody] = useState(r.drafts.find((d) => draftKey(d) === key)?.body ?? '')
  const where = anchor.side === 'LEFT' ? `removed line ${anchor.line}` : `line ${anchor.line}`
  return (
    <div className="mg-comment" data-editor>
      <div className="mg-comment-head">
        <Avatar /> Comment on {where}
      </div>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Leave a comment"
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the reviewer just asked to write here
        autoFocus
      />
      {outside && (
        <div className="mg-comment-out">
          Outside the diff. GitHub takes no line comment here, so this goes into the summary with a
          link to {anchor.path}:{anchor.line}.
        </div>
      )}
      <div className="mg-comment-actions">
        <button type="button" className="mg-btn mg-btn-quiet" onClick={() => r.edit(null)}>
          Cancel
        </button>
        <button
          type="button"
          className="mg-btn mg-btn-primary"
          disabled={body.trim() === ''}
          onClick={() => r.save({ ...anchor, body, outside })}
        >
          Save draft
        </button>
      </div>
    </div>
  )
}

/** The reviewer's initials, from their GitHub login. */
function Avatar() {
  const { review } = useReview()
  return <span className="mg-avatar">{review.viewer.slice(0, 2).toUpperCase()}</span>
}

function DraftCard({ draft }: { draft: PageDraft }) {
  const r = useReview()
  return (
    <div className="mg-comment" data-draft>
      <div className="mg-comment-head">
        <Avatar />
        <b>{r.review.viewer}</b>
        <span className="mg-chip mg-chip-draft">draft</span>
        <span className="mg-comment-tools">
          <button type="button" className="mg-link" onClick={() => r.edit(draftKey(draft))}>
            Edit
          </button>
          <button type="button" className="mg-link" onClick={() => r.remove(draftKey(draft))}>
            Delete
          </button>
        </span>
      </div>
      <div className="mg-comment-body">{draft.body}</div>
      {draft.outside && (
        <div className="mg-comment-out">
          Outside the diff: goes into the summary as a link to {draft.path}:{draft.line}.
        </div>
      )}
    </div>
  )
}

/** A note's row beside the code, with any concern its range holds hung under it. */
function NoteRow({ note }: { note: PieceNote }) {
  const r = useReview()
  if (note.concern) {
    return (
      <div className="mg-note" data-concern>
        {/* The label is the row's first line, so it is what sits level with the code's. */}
        <span className="mg-concern-label" data-title>
          Concern
        </span>
        <span className="mg-note-text">
          <Inline text={note.text} />
        </span>
        {r.published === null && (
          <button
            type="button"
            className="mg-link mg-act"
            onClick={() => r.edit(draftKey(note.anchor))}
          >
            Comment on this
          </button>
        )}
      </div>
    )
  }
  return (
    <div className="mg-note">
      <span data-title>
        <Inline text={note.text} />
      </span>
      {note.attached.map((c) => (
        <div key={c.row} className="mg-attached">
          <span className="mg-concern-label">Concern · {c.label}</span>
          <span className="mg-note-text">
            <Inline text={c.text} />
          </span>
          {r.published === null && (
            <button
              type="button"
              className="mg-link mg-act"
              onClick={() => r.edit(draftKey(c.anchor))}
            >
              Comment on this
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

/** A skipped run's words: how many lines, and which group shows any change in them. */
function gapLabel(row: GapRow, numberOf: (id: string) => string): string {
  const lines =
    row.from === null || row.to === null
      ? 'removed lines'
      : row.from === row.to
        ? `line ${row.from}`
        : `lines ${row.from}–${row.to}`
  if (row.changedIn.length === 0) return `${lines} unchanged`
  const where = row.changedIn.map(numberOf)
  const others = where.filter((w) => w !== 'Other')
  const groups = others.length === 0 ? '' : `group ${others.join(', ')}`
  const parts = [groups, where.includes('Other') ? 'Other' : ''].filter((p) => p !== '')
  return `${lines} · changes here are in ${parts.join(' and ')}`
}

/** A line as a question names it. */
const lineWhere = (anchor: Anchor) =>
  ({
    kind: 'line',
    path: anchor.path,
    side: anchor.side,
    from: anchor.line,
    to: anchor.line,
  }) as const

/** What opens under a line: its editor or its draft, and a question below either. */
function Under({
  anchor,
  outside,
  draft,
  where,
}: {
  anchor: Anchor
  outside: boolean
  draft: PageDraft | undefined
  where: ReturnType<typeof lineWhere>
}) {
  const r = useReview()
  const written =
    r.editing === draftKey(anchor) ? (
      <Editor anchor={anchor} outside={outside} />
    ) : draft !== undefined ? (
      <DraftCard draft={draft} />
    ) : null
  // A question opens under the line's draft rather than in its place: the draft is still there.
  const asked = isAsking(r.asking, where) ? <AskBox where={where} wide={false} /> : null
  return (
    <>
      {written}
      {asked}
    </>
  )
}

export function PieceCode({
  group,
  piece,
  numberOf,
}: {
  group: Group
  piece: Piece
  numberOf: (id: string) => string
}) {
  const r = useReview()
  const notes = useMemo(() => notesOf(group, piece), [group, piece])
  // Lone concerns' lines carry a dot; an attached one is a mark on its note's bar instead.
  const dots = useMemo(() => new Set(notes.filter((n) => n.concern).map((n) => n.from)), [notes])
  const digits = Math.max(
    2,
    ...piece.rows.map((x) => (x.kind === 'line' && x.new !== null ? String(x.new).length : 0)),
  )
  const drafts = new Map(r.drafts.map((d) => [draftKey(d), d]))

  const lineRow = (row: LineRow, i: number, p: Parameters<DrawLines>[0]): DiffRow => {
    const anchor = anchorOf(piece.path, row)
    const key = draftKey(anchor)
    const lit = p.lit !== null && i >= p.lit.from && i <= p.lit.to
    const where = lineWhere(anchor)
    const draft = drafts.get(key)
    // The kit draws a box for any `under` given, so a line with nothing open gives none.
    const opened = r.editing === key || draft !== undefined || isAsking(r.asking, where)
    const under = opened ? (
      <Under anchor={anchor} outside={!row.inDiff} draft={draft} where={where} />
    ) : undefined
    return {
      kind: KIND[row.sign],
      key: i,
      at: i,
      num: row.new,
      tint: true,
      sign: true,
      text: row.text === '' ? ' ' : <Coloured text={row.text} runs={row.runs} />,
      lit,
      faded: p.lit !== null && !lit ? p.dim : undefined,
      gap: p.gaps?.get(i),
      mark: (
        <>
          {dots.has(i) && <span className="mg-dot" aria-label="Concern on this line" />}
          {r.published === null && (
            <button
              type="button"
              className="mg-plus"
              aria-label={`Comment on ${anchor.side === 'LEFT' ? 'removed line' : 'line'} ${anchor.line}`}
              onClick={() => r.edit(key)}
            >
              +
            </button>
          )}
          <AskMark where={where} />
        </>
      ),
      under,
    }
  }

  const draw: DrawLines = (p) => (
    <DiffLines
      pinned
      fillGaps
      digits={digits}
      rows={piece.rows.map((row, i) =>
        row.kind === 'gap'
          ? {
              kind: 'elided',
              key: `gap${i}`,
              mark: '⋯',
              label: gapLabel(row, numberOf),
              ruled: true,
            }
          : lineRow(row, i, p),
      )}
    />
  )

  if (notes.length === 0)
    return <div className="mg-code">{draw({ lit: null, dim: 1, gaps: undefined })}</div>
  return (
    <div className="mg-code">
      <Annotated guide="bar" notes={notes} draw={draw} row={(n) => <NoteRow note={n} />} />
    </div>
  )
}
