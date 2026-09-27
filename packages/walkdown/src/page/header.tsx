import type { Header } from '../view/model.ts'
import { MarkdownView } from './markdown.tsx'

/*
 * The top page's header: the same shape on every record, so a reader arriving from the
 * pull request finds what it is, where it was merged and why in one place, and the body
 * under it is free for the one figure that tells the change. Squared and ruled like a
 * drawing's title block, with no tint: the sand of a `shift` belongs to that figure alone,
 * and the header's before and after are a sentence each, not a figure.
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

function HeaderRow({
  label,
  text,
  size,
}: {
  label: string
  text: string
  size: 'sentence' | 'small'
}) {
  return (
    <div data-header-row={label.toLowerCase()} className="contents">
      <dt className="border-t border-rule pt-3 pb-2.5 font-mono text-label text-muted uppercase">
        {label}
      </dt>
      <dd className="m-0 min-w-0 border-t border-rule pt-2.5 pb-2.5">
        <MarkdownView text={text} size={size} />
      </dd>
    </div>
  )
}

/**
 * Under the title and line: why the change was made, then what was so before it and after
 * it, a sentence each and drawn small, so they read as a summary rather than as the figure.
 */
export function HeaderRows({ header }: { header: Header }) {
  return (
    <dl
      data-header
      className="m-0 mt-6 grid max-w-measure grid-cols-[3.75rem_1fr] border-b border-rule sm:grid-cols-[5rem_1fr]"
    >
      <HeaderRow label="Why" text={header.motivation} size="sentence" />
      <HeaderRow label="Before" text={header.before} size="small" />
      <HeaderRow label="After" text={header.after} size="small" />
    </dl>
  )
}
