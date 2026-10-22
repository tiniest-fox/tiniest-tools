import type { ReactNode } from 'react'
import type { FileDir } from '@tiniestfox/kit/file-tree'
import { fileTree } from '@tiniestfox/kit/file-tree'
import type { ChangedFile, FilesView, TermView } from '../view/model.ts'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { MarkdownView } from './markdown.tsx'
import { CODE } from './rich.tsx'
import { Unmarked } from './terms.tsx'

/*
 * The two pages the outline lists under the claim tree, after a rule, as the orientation
 * round drew them (`.atelier/2026-09/orientation/2026-09-28-final/claim-tree.tsx`): the
 * glossary, every term with the claims that use it, and the files, every file the commit
 * changed as `tree` draws it, each tagged with the claims that show it. Neither has a
 * figure, so `walkdown audit` walks neither.
 */

const TITLE = 'font-serif text-title-phone font-medium sm:text-title'

// An identifier reads as code: `manual_edit`, `CRLF`, `stageWhere`. A phrase does not.
const isIdentifier = (term: string): boolean => !/\s/.test(term) && /[_.A-Z]/.test(term)

/** Each term: its word, its aliases, its definition, and the claims whose prose uses it. */
export function GlossaryPage({
  terms,
  focus,
  onOpen,
}: {
  terms: readonly TermView[]
  /** The entry a mark sent the reader to, lit. */
  focus: number | null
  onOpen: (claim: string) => void
}) {
  return (
    <div data-glossary className="max-w-measure">
      <h2 className={TITLE}>Glossary</h2>
      <p className="mt-2 text-sentence text-muted">
        The {terms.length === 1 ? 'term' : `${terms.length} terms`} this change is read in. Each is
        dotted where the record uses it.
      </p>
      <dl className="mt-6 border-b border-rule">
        {terms.map((t, i) => (
          <div
            key={i}
            data-entry={i}
            aria-current={focus === i ? 'true' : undefined}
            className={`grid grid-cols-1 gap-x-6 gap-y-1 border-t border-rule px-3 py-3 md:grid-cols-[180px_1fr] ${focus === i ? 'bg-raised shadow-[inset_2px_0_0_var(--color-ink)]' : ''}`}
          >
            <dt>
              <div className="font-semibold">
                {isIdentifier(t.term) ? <code className={CODE}>{t.term}</code> : t.term}
              </div>
              {t.aliases.length > 0 && (
                <div className="mt-0.5 font-mono text-tag text-muted">
                  also {t.aliases.join(', ')}
                </div>
              )}
            </dt>
            <dd>
              {/* Unmarked: a definition marking its own term would link to itself. */}
              <Unmarked>
                <MarkdownView text={t.definition} size="sentence" />
              </Unmarked>
              <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-1 font-mono text-tag text-muted">
                <span>used in</span>
                {t.usedIn.map((l) => (
                  <button
                    key={l.page}
                    type="button"
                    title={l.title}
                    onClick={() => onOpen(l.page)}
                    className="cursor-pointer text-ink underline decoration-rule-strong underline-offset-2"
                  >
                    {l.page}
                  </button>
                ))}
              </div>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

const INDENT = 20
const LINE = '1px solid var(--color-rule-strong)'
// Room above a directory's line and a file's: a directory's sets its files apart.
const GAP = { dir: 12, file: 4 } as const
// Where the elbow meets the name: half a 22px line under the gap.
const midOf = (gap: number): number => gap + 11

/**
 * One level of the drawn tree: for each ancestor a guide column, a line where that
 * ancestor has siblings still to come, then this row's own elbow, down from above, across
 * to the name, and on down when a sibling follows. Borders rather than box-drawing
 * characters, so the lines join across rows of any height.
 */
function Guides({ trail, last, mid }: { trail: readonly boolean[]; last: boolean; mid: number }) {
  return (
    <>
      {trail.map((more, i) => (
        <span key={i} className="relative shrink-0 self-stretch" style={{ width: INDENT }}>
          {more && <span className="absolute inset-y-0" style={{ left: 5, borderLeft: LINE }} />}
        </span>
      ))}
      <span className="relative shrink-0 self-stretch" style={{ width: INDENT }}>
        <span className="absolute top-0" style={{ left: 5, height: mid, borderLeft: LINE }} />
        <span
          className="absolute"
          style={{ left: 5, top: mid, width: INDENT - 9, borderTop: LINE }}
        />
        {!last && (
          <span className="absolute bottom-0" style={{ left: 5, top: mid, borderLeft: LINE }} />
        )}
      </span>
    </>
  )
}

/** A file's claims, right-aligned as boxed tags, each opening its claim. */
function Tags({ file, onOpen }: { file: ChangedFile; onOpen: (claim: string) => void }) {
  return (
    <div
      className="flex flex-wrap justify-end gap-x-2 gap-y-1 py-0.5 pl-6 font-mono text-tag"
      style={{ paddingTop: GAP.file + 2 }}
    >
      {file.claims.map((c) => (
        <button
          key={c}
          type="button"
          data-file-claim={c}
          onClick={() => onOpen(c)}
          className="cursor-pointer border border-rule-strong px-1 leading-[1.5] text-ink hover:bg-raised"
        >
          {c}
        </button>
      ))}
    </div>
  )
}

/** Every row of the tree, depth first, each a pair of grid cells: the name, then its tags. */
function treeRows(root: FileDir<ChangedFile>, onOpen: (claim: string) => void): ReactNode[] {
  const rows: ReactNode[] = []
  const walk = (d: FileDir<ChangedFile>, trail: readonly boolean[]): void => {
    const kids = [
      ...d.dirs.map((dir) => ({ dir, file: null })),
      ...d.files.map((file) => ({ dir: null, file })),
    ]
    kids.forEach((k, i) => {
      const last = i === kids.length - 1
      if (k.dir !== null) {
        rows.push(
          <div key={rows.length} className="contents">
            <div className="flex">
              <Guides trail={trail} last={last} mid={midOf(GAP.dir)} />
              <span className="py-0.5 text-muted" style={{ paddingTop: GAP.dir + 2 }}>
                {k.dir.name}/
              </span>
            </div>
            <div />
          </div>,
        )
        walk(k.dir, [...trail, !last])
      } else {
        rows.push(
          <div key={rows.length} data-file={k.file.file.path} className="contents">
            <div className="flex">
              <Guides trail={trail} last={last} mid={midOf(GAP.file)} />
              <span
                className="min-w-0 py-0.5 font-medium text-ink"
                style={{ paddingTop: GAP.file + 2 }}
              >
                {k.file.name}
              </span>
            </div>
            <Tags file={k.file.file} onOpen={onOpen} />
          </div>,
        )
      }
    })
  }
  walk(root, [])
  return rows
}

/** Every file the commit changed, as a drawn tree under a house, tagged with its claims. */
export function FilesPage({
  files,
  onOpen,
}: {
  files: FilesView
  onOpen: (claim: string) => void
}) {
  return (
    <div data-files className="max-w-measure">
      <h2 className={TITLE}>Files</h2>
      <p className="mt-2 text-sentence text-muted">
        {files.complete
          ? 'Every file the change touches, with the claims that show it.'
          : 'The files the record’s code names, with the claims that show them.'}
      </p>
      <div className="mt-6 grid grid-cols-[auto_1fr] overflow-x-auto font-mono text-meta leading-[1.6]">
        <div className="flex w-[11px] justify-center pt-px text-muted" title="the repository">
          <Icon name="home" size={12} />
        </div>
        <div />
        {treeRows(fileTree(files.files), onOpen)}
      </div>
    </div>
  )
}
