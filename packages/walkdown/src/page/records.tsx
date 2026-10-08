import { Icon } from '@tiniestfox/kit/ui/icons'
import type { Listed, Listing } from '../record/listing.ts'

/*
 * The index `walkdown serve` draws over a folder of records, as the index round settled it
 * (`.atelier/2026-10/walkdown-index/2026-10-08-final/ledger.tsx`): a table of contents, one
 * row per record under its date folder, newest first. A row is the record's title, its path
 * muted after it, and when it fails `check`, FAILING with the error count; the whole row is
 * the link to its page. A failing row gets no bar or tint, and a passing one leaves the mark
 * column empty, so the paths line up down the page.
 *
 * On a phone a row is two lines: the path and the mark over the title, which wraps to two.
 */

/** Records in their date groups, in the order the listing holds them. */
function grouped(records: readonly Listed[]): { group: string | null; records: Listed[] }[] {
  const out: { group: string | null; records: Listed[] }[] = []
  for (const r of records) {
    const last = out.at(-1)
    if (last !== undefined && last.group === r.group) last.records.push(r)
    else out.push({ group: r.group, records: [r] })
  }
  return out
}

/** The brand square, the tool, the folder served and the tally, the failing count in red. */
function Masthead({ listing }: { listing: Listing }) {
  const { folder, records } = listing
  const failing = records.filter((r) => r.failing).length
  return (
    <header className="border-b border-rule">
      <div className="mx-auto flex max-w-wide flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-4 sm:px-8">
        <span className="flex items-center gap-2 font-mono text-label text-ink uppercase">
          <span className="inline-block size-2.5 bg-coral" />
          walkdown
        </span>
        <span className="font-mono text-tag text-muted">{folder}/</span>
        <span className="ml-auto font-mono text-tag text-muted">
          {records.length} {records.length === 1 ? 'record' : 'records'}
          {failing > 0 && (
            <>
              {' · '}
              <span className="text-removed">{failing} failing</span>
            </>
          )}
        </span>
      </div>
    </header>
  )
}

/** FAILING and the count, in check's red: the error mark the check strip uses. */
function FailMark({ errors }: { errors: number }) {
  return (
    <span className="inline-flex items-baseline gap-2 font-mono whitespace-nowrap">
      <span className="text-label text-removed uppercase">Failing</span>
      <span className="text-tag text-muted">
        {errors} {errors === 1 ? 'error' : 'errors'}
      </span>
    </span>
  )
}

function Row({ record }: { record: Listed }) {
  const { path, title, failing, errors } = record
  const where = <span className="font-mono text-tag whitespace-nowrap text-muted">{path}</span>
  return (
    // Relative, and with the slash the server would otherwise redirect to.
    <a
      href={`${encodeURI(path)}/`}
      className="group flex items-baseline gap-4 border-b border-rule py-2.5 text-ink no-underline hover:bg-raised"
    >
      <span className="hidden min-w-0 flex-1 items-baseline gap-4 sm:flex">
        <span className="min-w-0 truncate text-small">{title}</span>
        <span className="ml-auto shrink-0">{where}</span>
      </span>
      <span className="min-w-0 flex-1 sm:hidden">
        <span className="flex items-baseline gap-3">
          <span className="min-w-0 truncate">{where}</span>
          {failing && (
            <span className="ml-auto">
              <FailMark errors={errors} />
            </span>
          )}
        </span>
        <span className="mt-1 line-clamp-2 text-small">{title}</span>
      </span>
      <span className="hidden w-36 shrink-0 text-right sm:inline">
        {failing && <FailMark errors={errors} />}
      </span>
      <span className="shrink-0 self-center text-muted group-hover:text-ink">
        <Icon name="chevron" />
      </span>
    </a>
  )
}

export function RecordsPage({ listing }: { listing: Listing }) {
  const groups = grouped(listing.records)
  return (
    <div className="min-h-screen bg-ground font-sans text-ink">
      <Masthead listing={listing} />
      <main className="mx-auto max-w-wide px-5 pt-6 pb-16 sm:px-8">
        {groups.length === 0 && (
          <p className="text-small text-muted">
            No records here yet. A record is a folder holding index.md.
          </p>
        )}
        {groups.map(({ group, records }) => (
          <section key={group ?? 'undated'} className="mb-8">
            <div className="border-b border-rule-strong pb-2 font-mono text-label text-muted uppercase">
              {group ?? 'Undated'}
            </div>
            {records.map((r) => (
              <Row key={r.path} record={r} />
            ))}
          </section>
        ))}
      </main>
    </div>
  )
}
