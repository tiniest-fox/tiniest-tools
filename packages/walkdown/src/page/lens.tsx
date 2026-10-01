import type { ReactNode, RefObject } from 'react'
import { useEffect, useState } from 'react'
import type { FlowView, LensView, PayloadView, Stage, StageTable, Step } from '../view/model.ts'
import { stageWhere } from '../view/model.ts'
import type { JsonLine, PayloadDiff } from '../view/payload.ts'
import { foldedText, foldLines } from '../view/payload.ts'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { MarkdownView } from './markdown.tsx'
import { Rich } from './rich.tsx'
import { TableGrid } from './typed.tsx'

/*
 * A flow's lenses and payloads, as the lens-scroll round picked them (`.atelier/2026-09/
 * lens-scroll/2026-09-28-final/keep-scrolling-v3.tsx`). A lens is picked from a strip of
 * buttons pinned over the flow. Its steps and hops stay in ink on the map and the rest
 * fade; in the column the steps it leaves out are not drawn at all. Its payload is read by
 * scrolling: `START` and the input head the column, each lit step's stage sits under its
 * row before its code, and `END` and the outcome close it. A payload that goes round a loop
 * reads on as one list, a step it reaches again a back-line (`second-run` round). Rail, Split
 * and Fan each place these; the parts are here.
 */

/** A lens as a flow draws it, and whether the lenses were written, so the rest fades. */
export interface Lensing {
  readonly lens: LensView
  readonly named: boolean
}

/** How far a step or hop outside the picked lens fades on the map, as the round settled it. */
export const FADED = 0.3

export const litIn = (l: Lensing, id: string): boolean => !l.named || l.lens.steps.includes(id)

/** The steps a lens's column draws: all of them with no lens written, else the lit ones. */
export const shownSteps = (flow: FlowView, l: Lensing): readonly Step[] =>
  l.named ? flow.steps.filter((s) => l.lens.steps.includes(s.id)) : flow.steps

/** How tall an element is, kept current: the pinned bar's height, which what pins under it clears. */
export function useHeight(ref: RefObject<HTMLElement | null>): number {
  const [h, setH] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (el === null) return undefined
    const ro = new ResizeObserver(() => setH(el.offsetHeight))
    ro.observe(el)
    setH(el.offsetHeight)
    return () => ro.disconnect()
  }, [ref])
  return h
}

/**
 * The bar over a flow: its heading and lens strip, and on a phone Split's stop bar. It is
 * pinned while the flow scrolls under it when it has a lens to pick or a stop bar to
 * follow, and otherwise sits in place, as a flow's heading does.
 */
export function FlowBar({
  bar,
  pinned,
  children,
}: {
  bar: RefObject<HTMLDivElement | null>
  pinned: boolean
  children: ReactNode
}) {
  return (
    <div
      ref={bar}
      data-flow-bar
      className={
        pinned ? 'sticky top-0 z-20 -mx-4 mb-4 border-b border-rule bg-ground px-4 py-3' : 'mb-4'
      }
    >
      {children}
    </div>
  )
}

/**
 * One bordered mono button per name, the picked one ink-filled: the lens strip, which a
 * cases figure picks its examples with too, so the page has one way to pick one of several.
 */
export function PickButtons({
  names,
  picked,
  onPick,
}: {
  names: readonly string[]
  picked: number
  onPick: (i: number) => void
}) {
  return names.map((name, i) => (
    <button
      key={name}
      type="button"
      aria-pressed={i === picked}
      onClick={() => onPick(i)}
      className={`cursor-pointer border px-2 py-1 font-mono text-tag ${i === picked ? 'border-ink bg-ink text-ground [&_code]:bg-transparent [&_code]:text-ground' : 'border-rule-strong text-ink hover:bg-raised'}`}
    >
      <Rich text={name} />
    </button>
  ))
}

/** The lens strip over a flow: one bordered button per lens, the picked one ink-filled. */
export function LensPicker({
  flow,
  picked,
  onPick,
}: {
  flow: FlowView
  picked: number
  onPick: (i: number) => void
}) {
  if (!flow.named) return null
  return (
    <div data-lenses className="flex flex-wrap gap-1.5">
      <PickButtons names={flow.lenses.map((l) => l.name ?? '')} picked={picked} onPick={onPick} />
    </div>
  )
}

/** `START` or `END`: small, bordered and mono, where a lens begins and where it ends. */
export function EndTag({ word }: { word: 'START' | 'END' }) {
  return (
    <span
      data-lens-end={word}
      className="inline-flex h-5 shrink-0 items-center border border-ink bg-ground px-1.5 font-mono text-[10px] leading-none tracking-wide text-ink"
    >
      {word}
    </span>
  )
}

// Looked up, not compared in a class string: the theme test reads every word in one as a class.
const TINTS: Readonly<Record<JsonLine['mark'], string>> = {
  same: '',
  add: 'bg-added-bg text-added',
  del: 'bg-removed-bg text-removed',
}
const SIGNS: Readonly<Record<JsonLine['mark'], string>> = { same: '', add: '+', del: '−' }

/**
 * A stage's data. Only what changed, with the rest folded to `⋯ n unchanged lines`; there
 * is no switch to the whole payload. A step that changed nothing says so in one line and
 * draws no JSON, and a payload with nothing to diff against, the input or one that changed
 * shape, is drawn whole.
 */
function Data({ diff }: { diff: PayloadDiff }) {
  if (diff.kind === 'none') return null
  if (diff.kind === 'unchanged') {
    return (
      <div data-payload-unchanged className="mt-1.5 font-mono text-tag text-muted">
        payload unchanged by this step
      </div>
    )
  }
  const shown = diff.kind === 'changed' ? foldLines(diff.lines) : diff.lines
  return (
    <div
      data-payload-lines
      className="mt-2 overflow-x-auto border border-rule bg-ground py-1 font-mono text-[12px] leading-[1.55]"
    >
      {shown.map((l, i) =>
        'skipped' in l ? (
          <div key={i} className="bg-raised px-3 py-0.5 text-muted">
            {foldedText(l)}
          </div>
        ) : (
          <div key={i} className={`flex whitespace-pre ${TINTS[l.mark]}`}>
            <span className="w-5 shrink-0 text-center text-muted select-none">{SIGNS[l.mark]}</span>
            <span className="pr-3">{l.text}</span>
          </div>
        ),
      )}
    </div>
  )
}

/**
 * A stage written as a table, on the ground as the JSON is: a row per candidate, and each
 * cell the step changed tinted as an added line is.
 */
function StageGrid({ table }: { table: StageTable }) {
  return (
    <div data-stage-table className="mt-2 bg-ground font-mono text-meta">
      <TableGrid
        heading={table.heading}
        columns={table.columns.map((c) => ({ name: c.name, head: c.name, flush: c.numeric }))}
        rows={table.rows.map((r) => ({
          name: r.name,
          cells: r.cells.map((c, i) => ({
            key: `${r.name}.${table.columns[i]?.name ?? ''}`,
            tint: c.changed ? 'bg-added-bg' : '',
            text: <span className={c.changed ? 'text-added' : 'text-ink'}>{c.text}</span>,
          })),
        }))}
      />
    </div>
  )
}

/** The light raised box a stage or the input is drawn in, headed `{ } payload · …`. */
function StageBox({
  where,
  value,
  does,
  diff,
  table = null,
}: {
  where: string
  value: string | null
  does: string | null
  diff: PayloadDiff
  table?: StageTable | null
}) {
  return (
    <div data-stage className="border border-rule bg-raised px-3 py-2.5">
      <div className="flex items-center gap-1.5 font-mono text-tag text-muted">
        <Icon name="payload" size={12} />
        <span>payload · {where}</span>
      </div>
      {value !== null && (
        <div className="mt-1 font-mono text-meta font-medium">
          <Rich text={value} />
        </div>
      )}
      {does !== null && (
        <div className="mt-1 text-muted">
          <MarkdownView text={does} size="small" />
        </div>
      )}
      <Data diff={diff} />
      {table !== null && <StageGrid table={table} />}
    </div>
  )
}

/** One stage under its step's row: where it is, the value it lets go, what the step does, the data. */
export function StageBlock({ stage }: { stage: Stage }) {
  return (
    <StageBox
      where={stageWhere(stage)}
      value={stage.value}
      does={stage.does}
      diff={stage.diff}
      table={stage.table}
    />
  )
}

/**
 * The head of a lens's column: `START`, with the payload's input under it. A fan has no
 * `START`, since its pinned start is where everything leaves from, so only the input.
 */
export function LensHead({ lens, start }: { lens: LensView; start: boolean }) {
  const input = lens.payload?.input ?? null
  if (!start && input === null) return null
  return (
    <div data-lens-head className="flex flex-col gap-2">
      {start && (
        <div className="flex">
          <EndTag word="START" />
        </div>
      )}
      {input !== null && <StageBox where="in" value={input.value} does={null} diff={input.diff} />}
    </div>
  )
}

/** `OUT` and the payload's outcome, where its route ends. */
function Outcome({ payload }: { payload: PayloadView }) {
  if (payload.outcome === null) return null
  return (
    <div data-outcome className="flex items-start gap-3 border-2 border-ink bg-raised px-3 py-2.5">
      <span className="pt-0.5 font-mono text-tag text-muted uppercase">out</span>
      <div className="min-w-0">
        <MarkdownView text={payload.outcome} size="small" />
      </div>
    </div>
  )
}

/**
 * The foot of a lens's column: `END` when the lens ends, since one that only loops back
 * has none, then `OUT` and the outcome.
 */
export function LensFoot({ lens, end }: { lens: LensView; end: boolean }) {
  const payload = lens.payload
  if (!end && payload?.outcome == null) return null
  return (
    <div data-lens-foot className="flex flex-col gap-2">
      {end && (
        <div className="flex">
          <EndTag word="END" />
        </div>
      )}
      {payload !== null && <Outcome payload={payload} />}
    </div>
  )
}

/**
 * A step a later run reaches again: one muted line, its number and title or its label, then
 * `↑`, which scrolls back to the step. The arrow alone says where it goes: no pass is named.
 * Its code is not drawn again.
 */
export function BackRef({ step, onGo }: { step: Step; onGo: (id: string) => void }) {
  return (
    <button
      type="button"
      data-back-ref={step.id}
      onClick={() => onGo(step.id)}
      className="flex w-full min-w-0 cursor-pointer items-baseline gap-2 py-1 text-left hover:bg-raised"
    >
      <span className="shrink-0 font-mono text-tag text-muted">
        {step.n === null ? '·' : `Step ${step.n}`}
      </span>
      <span className="min-w-0 truncate text-sentence text-muted">
        {step.row !== null ? (
          <Rich text={step.row.title} />
        ) : (
          <code className="font-mono text-code text-ink">{step.label?.text ?? step.id}</code>
        )}
      </span>
      <span className="ml-auto shrink-0 font-mono text-tag text-muted">↑</span>
    </button>
  )
}
