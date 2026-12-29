import { messageOf } from '@tiniestfox/kit/errors'
import { CaptionBar } from '@tiniestfox/kit/ui/caption'
import { TabStrip, type TabItem } from '@tiniestfox/kit/ui/tabs'
import { useTooltip } from '@tiniestfox/kit/ui/tooltip'
import { useEffect, useState } from 'react'
import type { Run, RunLog, TakeView } from '../experiment/model.ts'
import { getLog } from './api.ts'
import { duration, shortDate, sizeOf } from './lookups.ts'
import { LogSegment } from './parts.tsx'

/*
 * Log, as the Log round settled it, with
 * a tab per run rather than a chip, so it reads like Method's file tabs: a caption saying what
 * ran, then the run's raw output top to bottom, cut into one segment per step, each annotated
 * in a 180px margin. A call step shows its blocks and
 * none of its lines; nothing on the page reveals them.
 */

const ended = (r: Run): boolean => r.finished !== null && r.exit === 0

const exitOf = (r: Run): string =>
  r.finished === null ? 'no finish' : (r.signal ?? `exit ${r.exit ?? '—'}`)

function useLog(take: string, run: number): { log: RunLog | null; error: string | null } {
  const [log, setLog] = useState<RunLog | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setLog(null)
    setError(null)
    getLog(take, run).then(
      (l) => live && setLog(l),
      (e: unknown) => live && setError(messageOf(e)),
    )
    return () => {
      live = false
    }
  }, [take, run])
  return { log, error }
}

export function LogTab({
  experiment,
  take,
  shown,
  onRun,
}: {
  /** The experiment's name, which a path inside it is shortened to start after. */
  experiment: string
  take: TakeView
  /** The run asked for; the latest when `null`. */
  shown: number | null
  onRun: (n: number) => void
}) {
  const { anchor, tooltip } = useTooltip()
  const latest = take.runs.at(-1)
  const run = take.runs.find((r) => r.n === shown) ?? latest
  if (run === undefined) {
    return <div className="sr-tabempty">This take has not run, so it has logged nothing yet.</div>
  }
  return (
    <div className="sr-tabcol">
      <TabStrip
        label="Run"
        className="sr-runtabs"
        selected={String(run.n)}
        onSelect={(id) => onRun(Number(id))}
        items={take.runs.map(
          (r): TabItem => ({
            id: String(r.n),
            mono: true,
            label: (
              <>
                #{r.n}
                <span className="sr-muted"> {shortDate(r.started)}</span>
              </>
            ),
            // The kind, in the outcome's hue: the exit itself is in the tooltip and caption.
            count: r.kind,
            tone: r.finished === null ? 'warn' : ended(r) ? 'ok' : 'bad',
            tip: anchor(String(r.n), {
              title: `run ${r.n}`,
              body: [
                r.cut === null ? `${r.kind} run` : `${r.kind} run on ${r.cut}`,
                r.commit?.slice(0, 7) ?? 'no commit',
                duration(r),
                exitOf(r),
              ].join(' · '),
            }),
          }),
        )}
      />
      {tooltip}
      <CaptionBar
        command={run.command}
        facts={[
          { text: run.cut === null ? run.kind : `${run.kind} · ${run.cut}` },
          { text: run.commit?.slice(0, 7) ?? 'no commit' },
          { text: shortDate(run.started), title: run.started },
          { text: duration(run) },
          { text: exitOf(run), tone: ended(run) ? 'ok' : 'bad' },
        ]}
        note={
          run === latest || latest === undefined
            ? undefined
            : `The exhibits are run ${latest.n}’s, not this run’s.`
        }
      />
      <Segments key={`${take.path}/${run.n}`} experiment={experiment} take={take} run={run} />
    </div>
  )
}

function Segments({ experiment, take, run }: { experiment: string; take: TakeView; run: Run }) {
  const { log, error } = useLog(take.path, run.n)
  if (error !== null)
    return <div className="sr-filenote sr-bad">Could not read the log: {error}</div>
  if (log === null) return <div className="sr-filenote sr-muted">…</div>
  const cut = [
    log.cut.stderr === null ? null : `the first ${sizeOf(log.cut.stderr)} of stderr.log`,
    log.cut.stdout === null ? null : `the first ${sizeOf(log.cut.stdout)} of stdout.log`,
  ].filter((c) => c !== null)
  let no = 0
  return (
    <div className="sr-log">
      {cut.length === 0 ? null : (
        <div className="sr-filenote sr-muted">Not shown: {cut.join(' and ')}.</div>
      )}
      {log.leftOut.length === 0 ? null : (
        <div className="sr-filenote sr-muted">
          Left out of this record when it was archived: {log.leftOut.join(' and ')}.
        </div>
      )}
      {log.segments.length === 0 && log.leftOut.length === 0 ? (
        <div className="sr-filenote sr-muted">This run wrote nothing.</div>
      ) : null}
      {log.segments.map((s) => {
        if (s.step !== null) no += 1
        return <LogSegment key={s.step ?? ''} s={s} no={no} experiment={experiment} />
      })}
    </div>
  )
}
