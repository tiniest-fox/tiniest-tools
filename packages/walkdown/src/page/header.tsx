import type { ReactNode } from 'react'
import type { CommitLink, Header } from '../view/model.ts'
import { Boxed, boxed, UNDERLINED } from './link.tsx'
import { MarkdownView } from './markdown.tsx'

/*
 * The top page's header: the same shape on every record, so a reader arriving from a pull
 * request or a link finds what it is, which commits it is about and why in one place, and the body
 * under it is free for the one figure that tells the change. Squared and ruled like a
 * drawing's title block, with no tint beyond `raised`: the sand of a `shift` belongs to that
 * figure alone, and the header's before and after are a sentence each, not a figure.
 */

/**
 * The strip over the title: the claim's address, which on the top page is the record's
 * slug. The commits and pull requests it once carried are the facts row's
 * (`.atelier/2026-10/header-anchor/2026-10-01-final/title-block-row.tsx`).
 */
export function HeaderStrip({ address }: { address: string }) {
  return (
    <div
      data-header-strip
      className="flex max-w-measure flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-rule pb-2 font-mono text-tag text-muted"
    >
      <span>{address}</span>
    </div>
  )
}

function Commit({ commit }: { commit: CommitLink }) {
  return commit.url === null ? (
    <span data-commit title={commit.sha}>
      {commit.short}
    </span>
  ) : (
    <a data-commit href={commit.url} title={commit.sha} className={UNDERLINED}>
      {commit.short}
    </a>
  )
}

/** One cell of the facts row: a muted mono label over its value in mono ink. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      data-fact={label.toLowerCase()}
      className="flex min-w-32 flex-1 basis-0 flex-col gap-1 bg-ground px-3 py-2"
    >
      <span className="font-mono text-label text-muted uppercase">{label}</span>
      <span className="flex flex-wrap gap-x-2 font-mono text-tag text-ink">{children}</span>
    </div>
  )
}

/**
 * The facts row, as the header-anchor round settled it: ruled cells of equal width — a diff
 * or a snapshot, the kind of change, the commits, the pull requests — a cell with nothing in
 * it left out rather than drawn empty. Ruled by the row's own colour showing through a
 * pixel's gap, so the rules stay single where a narrow row wraps its cells onto two lines;
 * how it should read at a phone's width was not drawn, and this is the least it can do.
 */
function Facts({ header }: { header: Header }) {
  return (
    <div data-facts className="flex flex-wrap gap-px border border-rule bg-rule">
      <Fact label="Kind">{header.kind}</Fact>
      {header.change !== null && <Fact label="Change">{header.change}</Fact>}
      <Fact label={header.base === null ? 'Commit' : 'Commits'}>
        <span>
          {header.base !== null && (
            <>
              <Commit commit={header.base} />
              <span className="text-muted">..</span>
            </>
          )}
          <Commit commit={header.head} />
        </span>
      </Fact>
      {header.prs.length > 0 && (
        <Fact label="Pull requests">
          {/* Block links, as a list of links is: they stack where the cell is narrow. */}
          <span className="flex flex-wrap gap-2">
            {header.prs.map((pr) => (
              <a key={pr.url} data-pr href={pr.url} className={boxed(true)}>
                <Boxed icon="pull" kind={null} block>
                  {pr.label}
                </Boxed>
              </a>
            ))}
          </span>
        </Fact>
      )}
    </div>
  )
}

/**
 * One box of the block, labelled in muted mono over its text. A hairline drawn inward, as
 * an outline rather than a border, so a box's size is its text and padding alone and two
 * boxes side by side line up whatever their edges.
 */
function HeaderBox({
  label,
  text,
  size,
  className,
}: {
  label: string
  text: string
  size: 'lead' | 'body'
  className: string
}) {
  return (
    <div
      data-header-box={label.toLowerCase()}
      className={`flex min-w-0 flex-col gap-1.5 outline -outline-offset-1 outline-rule ${className}`}
    >
      <span className="font-mono text-label text-muted uppercase">{label}</span>
      <MarkdownView text={text} size={size} />
    </div>
  )
}

/**
 * Under the title and line, as the header round settled it
 * (`.atelier/2026-09/top-header/2026-09-28-final/why-leads.tsx`), headed by the facts row
 * (`.atelier/2026-10/header-anchor/2026-10-01-final/title-block-row.tsx`): why the change
 * was made, alone and largest, because a reader arriving from the pull request wants the
 * reason first; then what was so before it and after it, side by side on `raised`, a
 * sentence each. A snapshot changed nothing, so its why stands alone at full width. The
 * pair stacks by the block's own width, not the window's, since the outline takes a share
 * of a desk. `raised` and not the sand of a `shift`, which stays that figure's alone.
 */
export function HeaderBlock({ header }: { header: Header }) {
  const { before, after } = header
  return (
    <div data-header className="@container mt-6 flex max-w-measure flex-col gap-2">
      <Facts header={header} />
      <HeaderBox label="Why" text={header.motivation} size="lead" className="bg-ground px-4 py-4" />
      {before !== null && after !== null && (
        <div className="grid grid-cols-1 gap-2 @xl:grid-cols-2">
          <HeaderBox label="Before" text={before} size="body" className="bg-raised px-3 py-2.5" />
          <HeaderBox label="After" text={after} size="body" className="bg-raised px-3 py-2.5" />
        </div>
      )}
    </div>
  )
}
