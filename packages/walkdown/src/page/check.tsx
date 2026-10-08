import type { ReactNode } from 'react'
import { useState } from 'react'
import { Icon } from '@tiniestfox/kit/ui/icons'
import type { Diagnostic } from '@tiniestfox/kit/report'
import type { Live } from '../record/live.ts'

/*
 * The check strip, as the check-banner round settled it
 * (`.atelier/2026-10/check-banner/2026-10-08-final/check-strip.tsx`): what `walkdown serve`
 * draws while the record fails `check`, or passes it with warnings. A strip fixed to the
 * bottom of the claim column, never over the outline, headed `CHECK · n ERRORS`, over one
 * ruled row per diagnostic in `check`'s own columns. The page under it draws unchanged: no
 * dimming, no "last good version" label. Past a third of the window the rows scroll inside
 * the strip, and its head folds it to that one line.
 */

const LEVEL_ORDER: readonly Diagnostic['level'][] = ['error', 'warning', 'note']

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

/** `14:03:07`, in the reader's own clock. */
const clock = (at: number): string => new Date(at).toLocaleTimeString('en-GB', { hour12: false })

function Row({ d }: { d: Diagnostic }) {
  const level = (
    <span className={d.level === 'error' ? 'text-removed' : 'text-muted'}>{d.level}</span>
  )
  return (
    <div
      data-diagnostic
      className="col-span-3 border-t border-rule py-1.5 font-mono text-tag sm:grid sm:grid-cols-subgrid"
    >
      {/* Desk: check's three columns. A diagnostic with no file runs its message across two. */}
      <div className="hidden sm:col-span-3 sm:grid sm:grid-cols-subgrid">
        {level}
        {d.where === null ? (
          <span className="col-span-2 text-ink">{d.message}</span>
        ) : (
          <>
            <span className="whitespace-nowrap text-muted">{d.where}</span>
            <span className="text-ink">{d.message}</span>
          </>
        )}
      </div>
      {/* Phone: the level and the file share a line; the message wraps under them. */}
      <div className="sm:hidden">
        <div className="flex gap-3">
          {level}
          {d.where !== null && <span className="min-w-0 break-all text-muted">{d.where}</span>}
        </div>
        <div className="mt-0.5 break-words text-ink">{d.message}</div>
      </div>
    </div>
  )
}

/**
 * The strip for one rebuild, or nothing for a passing record with no warnings. `everGood`
 * is whether any version has passed, which a failing head says when none has.
 */
export function CheckStrip({ live, everGood }: { live: Live; everGood: boolean }) {
  // One fold for the failing strip and the warnings strip: a reader who folded it away
  // while fixing errors has said they do not want it open, and the warnings are the same list.
  const [folded, setFolded] = useState(false)
  const rows = LEVEL_ORDER.flatMap((l) => live.diagnostics.filter((d) => d.level === l))
  const errors = rows.filter((d) => d.level === 'error').length
  const warnings = rows.filter((d) => d.level === 'warning').length
  if (live.ok && warnings === 0) return null

  const failing = !live.ok
  const count = failing ? plural(errors, 'error') : plural(warnings, 'warning')
  const status = !failing
    ? `passing · ${clock(live.at)}`
    : `failing since ${clock(live.at)}${everGood ? '' : ' · no good version yet'}`

  return (
    <section
      data-check-strip={failing ? 'failing' : 'warnings'}
      aria-label="Check"
      className={`sticky bottom-0 z-10 border-t border-l-2 border-rule-strong bg-ground ${failing ? 'border-l-removed' : 'border-l-rule-strong'}`}
    >
      <button
        type="button"
        aria-expanded={!folded}
        onClick={() => setFolded(!folded)}
        className="grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 px-4 py-2 text-left sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:px-5"
      >
        <span
          className={`font-mono text-label uppercase ${failing ? 'text-removed' : 'text-muted'}`}
        >
          Check · {count}
        </span>
        {/* On a phone the status takes its own line under the label rather than being cut. */}
        <span className="col-span-2 row-start-2 font-mono text-tag text-muted sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:truncate">
          {status}
        </span>
        <span
          className={`shrink-0 self-center text-muted sm:col-start-3 sm:row-start-1 ${folded ? '' : 'rotate-180'}`}
        >
          <Icon name="dropdown" />
        </span>
      </button>
      {!folded && (
        <div className="max-h-[33vh] overflow-y-auto px-4 pb-1 sm:grid sm:grid-cols-[56px_max-content_minmax(0,1fr)] sm:content-start sm:gap-x-4 sm:px-5">
          {rows.map((d, i) => (
            <Row key={i} d={d} />
          ))}
        </div>
      )}
    </section>
  )
}

/** The claim column of a record no version of which has passed yet, with the strip under it. */
export function NeverPassed({ strip }: { strip: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-ground text-ink antialiased">
      <main className="flex-1 px-4 pt-16 sm:px-10">
        <p className="max-w-measure text-small text-muted">
          No version of this record has passed <span className="font-mono">walkdown check</span>{' '}
          yet. The page draws on the first save that does.
        </p>
      </main>
      {strip}
    </div>
  )
}
