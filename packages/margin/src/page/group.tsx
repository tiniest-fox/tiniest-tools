import { useState } from 'react'
import { fileTree } from '@tiniestfox/kit/file-tree'
import { FileRow, FileTree } from '@tiniestfox/kit/ui/files'
import type { Group, Piece } from '../record/model.ts'
import { PieceCode } from './code.tsx'
import { concernsIn, draftsIn, elsewhere, named } from './pieces.ts'
import { Inline, Prose } from './prose.tsx'
import { useReview } from './state.tsx'

/*
 * One group, as the chosen study draws it: its number, title and text, then its files in a
 * directory tree under the number, each row a file with what the diff did to it, its reason,
 * where else the file is, and its counts. A file opens into a frame holding its code; the
 * files carrying a concern are open at rest. Other is the same page with no reasons, holding
 * every changed line no group names.
 */

const STATUS = {
  added: { status: 'added', title: 'New file' },
  modified: { status: 'modified', title: 'Changed' },
  deleted: { status: 'deleted', title: 'Deleted' },
} as const

/** A tally on a group or a file: its concerns, amber, and its drafts. */
export function Tallies({ group, pieces }: { group: Group; pieces: readonly Piece[] }) {
  const r = useReview()
  const c = concernsIn(group, pieces)
  const d = draftsIn(r.drafts, pieces)
  return (
    <>
      {c > 0 && (
        <span className="mg-chip mg-chip-concern" title={`${c} concern${c === 1 ? '' : 's'}`}>
          ⚑ {c}
        </span>
      )}
      {d > 0 && (
        <span className="mg-chip mg-chip-draft" title={`${d} draft${d === 1 ? '' : 's'}`}>
          ✎ {d}
        </span>
      )}
    </>
  )
}

function SplitChip({ group, piece }: { group: Group; piece: Piece }) {
  const r = useReview()
  const others = elsewhere(r.review, group, piece.path)
  if (others.length === 0) return null
  if (group.other)
    return <span className="mg-chip mg-chip-split">rest of a file in {others.join(', ')}</span>
  const holders = r.review.groups.filter((g) => g.pieces.some((p) => p.path === piece.path))
  const part = holders.findIndex((g) => g.id === group.id) + 1
  return (
    <span className="mg-chip mg-chip-split" title="This file is split across groups">
      part {part} of {holders.length} · also in {others.join(', ')}
    </span>
  )
}

function Files({ group, numberOf }: { group: Group; numberOf: (id: string) => string }) {
  const paths = group.pieces.map((p) => p.path)
  const [open, setOpen] = useState<readonly string[]>(() =>
    group.pieces.filter((p) => concernsIn(group, [p]) > 0).map((p) => p.path),
  )
  const flip = (path: string): void =>
    setOpen((o) => (o.includes(path) ? o.filter((x) => x !== path) : [...o, path]))
  return (
    <div className="mg-tree" data-files>
      <div className="mg-tree-tools">
        <button type="button" className="mg-link" onClick={() => setOpen(paths)}>
          Open all
        </button>
        <button type="button" className="mg-link" onClick={() => setOpen([])}>
          Close all
        </button>
      </div>
      <FileTree
        dir={fileTree(group.pieces)}
        file={(piece, name) => (
          <FileRow
            open={open.includes(piece.path)}
            onToggle={() => flip(piece.path)}
            name={name}
            status={piece.status === 'unchanged' ? null : STATUS[piece.status]}
            about={piece.reason === null ? null : <Inline text={piece.reason} />}
            counts={{ added: piece.added, removed: piece.removed }}
            tags={<SplitChip group={group} piece={piece} />}
            trail={<Tallies group={group} pieces={[piece]} />}
            data={{ file: piece.path }}
          >
            <PieceCode group={group} piece={piece} numberOf={numberOf} />
          </FileRow>
        )}
      />
    </div>
  )
}

export function GroupPage({ group, numberOf }: { group: Group; numberOf: (id: string) => string }) {
  const r = useReview()
  const groups = named(r.review)
  const at = groups.findIndex((g) => g.id === group.id)
  return (
    <article data-group={group.id}>
      {/* The record's introduction, once, before the first group it introduces. */}
      {at === 0 && r.review.text.trim() !== '' && (
        <div className="mg-intro">
          <Prose text={r.review.text} />
        </div>
      )}
      <header className="mg-group-head">
        <span className="mg-group-num mg-serif" data-other={group.other ? '' : undefined}>
          {group.other ? '·' : at + 1}
        </span>
        <h2 className="mg-group-name mg-serif">{group.title}</h2>
        <span className="mg-group-counts">
          <Tallies group={group} pieces={group.pieces} />
          {!group.other && (
            <span className="mg-faint">
              {at + 1} of {groups.length}
            </span>
          )}
        </span>
      </header>
      <div className="mg-group-text">
        {group.other ? (
          <p className="mg-muted">
            Changed lines the record puts in no group, listed so every line of the pull request can
            be reached and commented on.
          </p>
        ) : (
          <Prose text={group.text} />
        )}
      </div>
      <Files key={group.id} group={group} numberOf={numberOf} />
    </article>
  )
}
