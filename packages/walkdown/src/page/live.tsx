import type { ReactNode } from 'react'
import { useEffect, useMemo, useState } from 'react'
import type { Embedded } from '../record/embed.ts'
import { LIVE_EVENTS, type Live, readLive } from '../record/live.ts'
import { buildView } from '../view/model.ts'
import { CheckStrip, NeverPassed } from './check.tsx'
import { SyntaxRuns, TextRuns } from './code.tsx'
import { FenceColour } from './markdown.tsx'
import { WalkdownPage } from './page.tsx'

/*
 * The page as a built page draws it, and as `walkdown serve` draws it: the same tree, so the
 * live mode swaps in a new record by drawing it again into the root that is already there.
 * React keeps the page's state where the tree has not changed, so the reader stays on the
 * claim page they had open, at the same scroll, with what they had unfolded still open.
 */

/** A record's page, with what `serve` puts under its claim column, if anything. */
export function EmbeddedPage({ embedded, footer }: { embedded: Embedded; footer?: ReactNode }) {
  const view = useMemo(
    () => buildView(embedded.record, embedded.hunks, embedded.payloads, embedded.files, embedded),
    [embedded],
  )
  return (
    <SyntaxRuns value={embedded.syntax ?? {}}>
      <TextRuns value={embedded.texts ?? {}}>
        <FenceColour value={embedded.fences ?? {}}>
          <WalkdownPage view={view} footer={footer} />
        </FenceColour>
      </TextRuns>
    </SyntaxRuns>
  )
}

/**
 * A served page: the last good record it was handed, then whatever the server says after
 * each rebuild. A failing rebuild leaves the last good record drawn, with the check strip
 * over it. When the server stops, the page keeps what it last drew, and the browser's
 * `EventSource` reconnects on its own once a server is back on the address.
 */
export function LivePage({ initial }: { initial: Embedded | null }) {
  const [good, setGood] = useState(initial)
  const [live, setLive] = useState<Live | null>(null)
  useEffect(() => {
    // Beside the page, wherever it is mounted: `/events` for a record served at `/`, and
    // `/<path>/events` for one an index serves under its path.
    const events = new EventSource(`.${LIVE_EVENTS}`)
    events.addEventListener('message', (e: MessageEvent<string>) => {
      const next = readLive(JSON.parse(e.data))
      if (next === null) return
      if (next.ok) {
        setGood(next.embedded)
        document.title = next.embedded.record.title
      }
      setLive(next)
    })
    return () => events.close()
  }, [])
  const strip = live === null ? null : <CheckStrip live={live} everGood={good !== null} />
  return good === null ? (
    <NeverPassed strip={strip} />
  ) : (
    <EmbeddedPage embedded={good} footer={strip} />
  )
}
