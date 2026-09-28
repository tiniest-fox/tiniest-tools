import type { Header } from '../view/model.ts'
import { MarkdownView } from './markdown.tsx'

/*
 * The top page's header: the same shape on every record, so a reader arriving from the
 * pull request finds what it is, where it was merged and why in one place, and the body
 * under it is free for the one figure that tells the change. Squared and ruled like a
 * drawing's title block, with no tint beyond `raised`: the sand of a `shift` belongs to that
 * figure alone, and the header's before and after are a sentence each, not a figure.
 */

// Links stay ink (DESIGN.md, Coral), marked by the same underline as a link in markdown.
const LINK = 'text-ink underline decoration-rule-strong underline-offset-2 hover:decoration-ink'

/** The strip over the title: the claim's address, then the change's kind, the PR and the commit. */
export function HeaderStrip({ address, header }: { address: string; header: Header | null }) {
  return (
    <div
      data-header-strip
      className="flex max-w-measure flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-rule pb-2 font-mono text-tag text-muted"
    >
      <span>{address}</span>
      {header !== null && (
        <span className="ml-auto flex flex-wrap items-baseline gap-x-3 gap-y-1">
          {header.change !== null && (
            <span data-change className="border border-rule-strong px-1.5 text-ink">
              {header.change}
            </span>
          )}
          <a data-pr href={header.pr.url} className={LINK}>
            {header.pr.label}
          </a>
          {header.commit.url === null ? (
            <span data-commit title={header.commit.sha}>
              {header.commit.short}
            </span>
          ) : (
            <a data-commit href={header.commit.url} title={header.commit.sha} className={LINK}>
              {header.commit.short}
            </a>
          )}
        </span>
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
 * (`.atelier/2026-09/top-header/2026-09-28-final/why-leads.tsx`): why the change was made,
 * alone and largest, because a reader arriving from the pull request wants the reason
 * first; then what was so before it and after it, side by side on `raised`, a sentence each.
 * The pair stacks by the block's own width, not the window's, since the outline takes a
 * share of a desk. `raised` and not the sand of a `shift`, which stays that figure's alone.
 */
export function HeaderBlock({ header }: { header: Header }) {
  return (
    <div data-header className="@container mt-6 flex max-w-measure flex-col gap-2">
      <HeaderBox label="Why" text={header.motivation} size="lead" className="bg-ground px-4 py-4" />
      <div className="grid grid-cols-1 gap-2 @xl:grid-cols-2">
        <HeaderBox
          label="Before"
          text={header.before}
          size="body"
          className="bg-raised px-3 py-2.5"
        />
        <HeaderBox
          label="After"
          text={header.after}
          size="body"
          className="bg-raised px-3 py-2.5"
        />
      </div>
    </div>
  )
}
