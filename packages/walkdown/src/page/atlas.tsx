import { useState } from 'react'
import type { AtlasEntry, AtlasView } from '../view/model.ts'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { CodeBlock } from './code.tsx'
import { MarkdownView } from './markdown.tsx'
import type { OpenPage } from './row.tsx'
import { Chevron, Evidence, KindWord } from './row.tsx'
import { Rich } from './rich.tsx'

/*
 * An atlas, as the entries-figure round settled it (`.atelier/2026-10/entries-figure/
 * 2026-10-08-final/rail-and-card.tsx`): a rail of the entries' names, under their group
 * headings, beside one full card for the entry picked, in one `rule-strong` frame with a
 * rule between. The two halves share a header row on `raised`, the same `px-4` and the same
 * type, so they read as one figure. The picked name is a lit row: `raised`, with a 2px ink
 * bar inside its left edge.
 *
 * Every card is drawn in one grid cell and all but the picked one hidden, so the card holds
 * the tallest entry's height and picking another swaps only its content: nothing under the
 * figure moves. Where the figure is narrower than `@xl` (a phone), the rail is one scrolling
 * row of mono chips over the same card, the picked one ink-filled.
 *
 * A card is the entry drawn stacked, as the round's phone ledger drew it and the person
 * picked: its kind and address, its name in the serif, its line and evidence, each
 * attribute as a mono label beside its value, then the paragraph of its body, its files,
 * its excerpt and the `Open` link to its page. A leaf has no page, so no link.
 */

const HEAD =
  'flex h-9 items-center justify-between gap-2 border-b border-rule bg-raised px-4 font-mono text-label text-muted uppercase'

/** A label beside its value, as the card's attributes and its files are drawn. */
function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="pt-0.5 font-mono text-label text-muted uppercase [&_code]:normal-case">
        <Rich text={label} />
      </dt>
      <dd className="m-0 min-w-0 text-small [overflow-wrap:anywhere] [&_code]:whitespace-normal">
        {children}
      </dd>
    </>
  )
}

function Card({ e, onOpen }: { e: AtlasEntry; onOpen: OpenPage }) {
  const r = e.row
  const opens = r.opens
  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 py-4">
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-x-2 font-mono text-tag text-muted">
            {r.kind !== null && (
              <>
                <KindWord kind={r.kind} />
                <span>·</span>
              </>
            )}
            <span>{r.id}</span>
          </div>
          <div data-title className="font-serif text-lead font-medium">
            <Rich text={r.title} marks />
          </div>
          {r.line !== null && (
            <div className="text-muted">
              <MarkdownView text={r.line} size="small" />
            </div>
          )}
          <Evidence row={r} className="mt-0.5" />
        </div>
        {e.values.length > 0 && (
          <dl className="m-0 grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-1">
            {e.values.map((v) => (
              <Fact key={v.name} label={v.name}>
                {v.value === null ? <span className="text-muted">—</span> : <Rich text={v.value} />}
              </Fact>
            ))}
          </dl>
        )}
      </div>
      {(e.about !== null || e.files.length > 0 || e.excerpt !== null || opens !== null) && (
        <div className="flex flex-col gap-3">
          {e.about !== null && <MarkdownView text={e.about} size="small" />}
          {e.files.length > 0 && (
            <dl className="m-0 grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3">
              <Fact label={e.files.length === 1 ? 'Code' : `Code · ${e.files.length}`}>
                <span className="flex flex-col">
                  {e.files.map((f) => (
                    <span key={f}>
                      <Rich text={`\`${f}\``} />
                    </span>
                  ))}
                </span>
              </Fact>
            </dl>
          )}
          {e.excerpt !== null && <CodeBlock hunk={e.excerpt} />}
          {opens !== null && (
            <button
              type="button"
              data-opens={opens}
              onClick={() => onOpen(opens)}
              className="flex cursor-pointer items-center justify-between gap-2 border border-rule-strong px-3 py-2 text-left text-small font-semibold hover:bg-raised"
            >
              <span className="min-w-0">
                Open{' '}
                <span className="font-mono text-tag font-normal break-all text-muted">{opens}</span>
              </span>
              <span className="shrink-0 text-muted">
                <Chevron leaf={null} size={16} />
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** The entries under their headings, in the order written; one run with none when ungrouped. */
function runsOf(entries: readonly AtlasEntry[]): { group: string | null; entries: AtlasEntry[] }[] {
  const runs: { group: string | null; entries: AtlasEntry[] }[] = []
  for (const e of entries) {
    const last = runs.at(-1)
    if (last !== undefined && last.group === e.group) last.entries.push(e)
    else runs.push({ group: e.group, entries: [e] })
  }
  return runs
}

/** A name in the rail: `raised` with an ink bar inside its left edge while it is picked. */
const lit = (on: boolean): string =>
  on
    ? 'bg-raised font-semibold text-ink shadow-[inset_2px_0_0_var(--color-ink)]'
    : 'text-ink hover:bg-raised'

/** The rail: names under their group headings on a desk, a row of chips on a phone. */
function Rail({ a, e, pick }: { a: AtlasView; e: AtlasEntry; pick: (i: number) => void }) {
  return (
    <nav
      data-atlas-rail
      aria-label="entries"
      className="flex min-w-0 flex-col border-b border-rule @xl:border-r @xl:border-b-0"
    >
      <div className={`${HEAD} hidden @xl:flex`}>
        <span>Entries</span>
        <span className="normal-case">{a.entries.length}</span>
      </div>
      <div className="hidden flex-col py-1 @xl:flex">
        {runsOf(a.entries).map((run, k) => (
          <div key={k} className="flex flex-col">
            {run.group !== null && (
              <div className="px-4 pt-3 pb-1 font-mono text-label text-muted uppercase [&_code]:normal-case">
                <Rich text={run.group} />
              </div>
            )}
            {run.entries.map((x) => (
              <button
                key={x.row.id}
                type="button"
                data-entry={x.row.id}
                aria-current={x === e ? 'true' : undefined}
                onClick={() => pick(a.entries.indexOf(x))}
                className={`cursor-pointer px-4 py-1.5 text-left text-small [overflow-wrap:anywhere] ${lit(x === e)}`}
              >
                <Rich text={x.row.title} />
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="flex gap-1.5 overflow-x-auto px-3 py-2.5 @xl:hidden">
        {a.entries.map((x, i) => (
          <button
            key={x.row.id}
            type="button"
            data-chip={x.row.id}
            aria-current={x === e ? 'true' : undefined}
            onClick={() => pick(i)}
            className={`shrink-0 cursor-pointer border px-2.5 py-1.5 font-mono text-tag whitespace-nowrap ${x === e ? 'border-ink bg-ink text-ground' : 'border-rule-strong bg-ground text-ink'}`}
          >
            {x.row.title.replaceAll('`', '')}
          </button>
        ))}
      </div>
    </nav>
  )
}

const STEP =
  'inline-flex size-6 cursor-pointer items-center justify-center text-muted hover:text-ink'

/** The card's header: the picked entry's group, then `‹ n / N ›`. */
function CardHead({
  e,
  at,
  n,
  step,
}: {
  e: AtlasEntry
  at: number
  n: number
  step: (d: number) => void
}) {
  return (
    <div className={HEAD}>
      <span className="min-w-0 truncate [&_code]:normal-case">
        {e.group !== null && <Rich text={e.group} />}
      </span>
      <span className="flex shrink-0 items-center gap-1 normal-case">
        <button type="button" onClick={() => step(-1)} aria-label="previous entry" className={STEP}>
          <Icon name="prev" size={14} />
        </button>
        <span>
          {at + 1} / {n}
        </span>
        <button type="button" onClick={() => step(1)} aria-label="next entry" className={STEP}>
          <Icon name="next" size={14} />
        </button>
      </span>
    </div>
  )
}

/**
 * `current` is the claim a link landed on: a leaf entry, whose id opens this page, is picked
 * so the reader lands on its card. Otherwise the first entry is.
 */
export function AtlasFigure({
  a,
  current,
  onOpen,
}: {
  a: AtlasView
  current: string | null
  onOpen: OpenPage
}) {
  const landed = a.entries.findIndex((e) => e.row.id === current)
  const [picked, setPicked] = useState(Math.max(0, landed))
  const [seen, setSeen] = useState(current)
  // A new arrival on this page picks its entry; the reader's own picks stand until then.
  if (current !== seen) {
    setSeen(current)
    if (landed >= 0) setPicked(landed)
  }
  const n = a.entries.length
  const at = Math.min(picked, n - 1)
  const e = a.entries.at(at)
  // An atlas none of whose entries names a supporting claim has nothing to draw.
  if (e === undefined) return null
  const step = (d: number) => setPicked((at + d + n) % n)
  return (
    <div className="@container">
      <figure className="m-0 flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 font-mono text-label text-muted uppercase">
          <span className="text-ink">Atlas</span>
          <span>· {n} entries</span>
          {a.heading !== null && (
            <span className="normal-case">
              <Rich text={a.heading} />
            </span>
          )}
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] border border-rule-strong @xl:grid-cols-[12rem_minmax(0,1fr)]">
          <Rail a={a} e={e} pick={setPicked} />
          <section data-atlas-card={e.row.id} className="flex min-w-0 flex-col">
            <CardHead e={e} at={at} n={n} step={step} />
            <div className="grid grid-cols-[minmax(0,1fr)]">
              {a.entries.map((x) => (
                <div
                  key={x.row.id}
                  className={`[grid-area:1/1] min-w-0 ${x === e ? '' : 'invisible'}`}
                  aria-hidden={x === e ? undefined : 'true'}
                  inert={x !== e}
                >
                  <Card e={x} onOpen={onOpen} />
                </div>
              ))}
            </div>
          </section>
        </div>
      </figure>
    </div>
  )
}
