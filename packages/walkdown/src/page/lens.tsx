import { useState } from 'react'
import type { FlowView, LensView, PayloadView, Stage } from '../view/model.ts'
import { stageTag, stageWhere } from '../view/model.ts'
import type { JsonLine, PayloadDiff } from '../view/payload.ts'
import { foldedText, foldLines } from '../view/payload.ts'
import { Icon } from './glyphs.tsx'
import { MarkdownView } from './markdown.tsx'
import { Rich } from './rich.tsx'

/*
 * A flow's lenses and payloads, as the flow-paths round picked them (`.atelier/2026-09/
 * flow-paths/2026-09-26-final/payload-panel-v3.tsx`, where they are still called paths).
 * A lens is picked from a strip of buttons over the flow; its steps and hops stay in ink
 * and the rest fade. `START` sits at its first step and `END` after each step it leaves
 * by, and a `{ }` mark on each step a payload passes opens that payload in a side sheet:
 * the value the step lets go, what it does, and the data diffed against what it received.
 * Rail, Split and Fan each place these their own way; the parts are here.
 */

/** Which of a payload's stages the sheet shows: one by its index, or the input. */
export type SheetAt = number | 'in'

/** A lens as a flow draws it: which one, and the payload stage open, if any. */
export interface Lensing {
  readonly lens: LensView
  /** Whether the lenses were written, so the rest of the flow fades under one. */
  readonly named: boolean
  readonly at: SheetAt | null
  readonly open: (at: SheetAt | null) => void
}

/** How far a step or hop outside the picked lens fades, as the round settled it. */
export const FADED = 0.3
/** How far the explanation under an open sheet dims. */
export const DIMMED = 0.45

export const litIn = (l: Lensing, id: string): boolean => !l.named || l.lens.steps.includes(id)

/** The first stage of the lens's payload at this step, which its mark opens. */
export function stageAt(l: Lensing, id: string): number | null {
  const k = l.lens.payload?.stages.findIndex((st) => st.step === id) ?? -1
  return k < 0 ? null : k
}

/** Whether the stage open is at this step: any pass of it. */
export function openAt(l: Lensing, id: string): boolean {
  const at = l.at
  return typeof at === 'number' && l.lens.payload?.stages[at]?.step === id
}

/**
 * The hop the open stage's payload leaves by, drawn coral: from its step to the next
 * stage's. `in` for the input, whose way in is the stub into `START`.
 */
export function hotHop(l: Lensing): { from: string; to: string } | 'in' | null {
  const p = l.lens.payload
  if (p === null || l.at === null) return null
  if (l.at === 'in') return 'in'
  const here = p.stages.at(l.at)
  const next = l.at + 1 < p.stages.length ? p.stages.at(l.at + 1) : undefined
  return here === undefined || next === undefined ? null : { from: here.step, to: next.step }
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
    <div data-lenses className="mb-4 flex flex-wrap gap-1.5">
      {flow.lenses.map((l, i) => (
        <button
          key={l.name}
          type="button"
          aria-pressed={i === picked}
          onClick={() => onPick(i)}
          className={`cursor-pointer border px-2 py-1 font-mono text-tag ${i === picked ? 'border-ink bg-ink text-ground [&_code]:bg-transparent [&_code]:text-ground' : 'border-rule-strong text-ink hover:bg-raised'}`}
        >
          <Rich text={l.name ?? ''} />
        </button>
      ))}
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

/** The `{ }` mark that opens a payload's stage, coral while that stage is open. */
export function PayloadMark({
  on,
  where,
  onClick,
}: {
  on: boolean
  where: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      data-payload-mark
      aria-label={`Payload ${where}`}
      title={`Payload ${where}`}
      aria-pressed={on}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      className={`inline-flex h-5 w-6 shrink-0 cursor-pointer items-center justify-center border border-ink whitespace-nowrap ${on ? 'bg-coral text-on-coral' : 'bg-ground text-ink hover:bg-raised'}`}
    >
      <Icon name="payload" size={12} />
    </button>
  )
}

/** A step's mark, if the lens's payload passes it. */
export function StepMark({ lensing, id }: { lensing: Lensing; id: string }) {
  const k = stageAt(lensing, id)
  const st = k === null ? undefined : lensing.lens.payload?.stages[k]
  if (k === null || st === undefined) return null
  return (
    <PayloadMark
      on={openAt(lensing, id)}
      where={stageWhere(st)}
      onClick={() => lensing.open(openAt(lensing, id) ? null : k)}
    />
  )
}

/** The input's mark, beside `START`, if the payload has an input. */
export function InputMark({ lensing }: { lensing: Lensing }) {
  if (lensing.lens.payload?.input == null) return null
  return (
    <PayloadMark
      on={lensing.at === 'in'}
      where="in"
      onClick={() => lensing.open(lensing.at === 'in' ? null : 'in')}
    />
  )
}

/** Every stage the sheet can show, in the order prev and next walk them. */
const stops = (p: PayloadView): SheetAt[] => [
  ...(p.input === null ? [] : ['in' as const]),
  ...p.stages.map((_, k) => k),
]

const whereOf = (p: PayloadView, at: SheetAt): string =>
  at === 'in' ? 'in' : stageWhere(p.stages.at(at) ?? EMPTY)

const EMPTY: Stage = {
  step: '',
  n: null,
  pass: 1,
  does: null,
  value: null,
  diff: { kind: 'none' },
  from: 'in',
}

function NavIcon({
  label,
  to,
  onGo,
  icon,
}: {
  label: string
  to: SheetAt | undefined
  onGo: (at: SheetAt) => void
  icon: 'prev' | 'next'
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={to === undefined}
      onClick={() => to !== undefined && onGo(to)}
      className="flex h-9 w-9 cursor-pointer items-center justify-center text-ink hover:bg-raised disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent"
    >
      <Icon name={icon} />
    </button>
  )
}

// Looked up, not compared in a class string: the theme test reads every word in one as a class.
const TINTS: Readonly<Record<JsonLine['mark'], string>> = {
  same: '',
  add: 'bg-added-bg text-added',
  del: 'bg-removed-bg text-removed',
}
const SIGNS: Readonly<Record<JsonLine['mark'], string>> = { same: '', add: '+', del: '−' }

/** The payload's lines, added and removed in the diff's tints; `fold` gives the Changes view. */
function JsonLines({ lines, fold }: { lines: readonly JsonLine[]; fold: boolean }) {
  const shown = fold ? foldLines(lines) : lines
  return (
    <div
      data-payload-lines
      className="overflow-x-auto border border-rule bg-ground py-1 font-mono text-[12px] leading-[1.55]"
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
 * A stage's data: a step that changed nothing says so, and a payload with nothing to diff
 * against is drawn whole. Otherwise the Changes view folds what did not change, and the
 * Whole payload view shows all of it with the changes marked.
 */
function Data({ diff }: { diff: PayloadDiff }) {
  const [whole, setWhole] = useState(false)
  if (diff.kind === 'none') return null
  const count =
    diff.kind === 'changed' ? `+${diff.added} −${diff.removed}` : `${diff.lines.length} lines`
  return (
    <>
      <div className="mt-3 mb-2 flex flex-wrap items-center gap-3">
        {diff.kind === 'unchanged' && (
          <span className="border border-rule-strong bg-raised px-2 py-1 font-mono text-tag">
            payload unchanged by this step
          </span>
        )}
        {diff.kind === 'changed' && (
          <div className="flex border border-ink font-mono text-tag">
            {[false, true].map((w) => (
              <button
                key={String(w)}
                type="button"
                aria-pressed={whole === w}
                onClick={() => setWhole(w)}
                className={`cursor-pointer px-2.5 py-1 ${whole === w ? 'bg-ink text-ground' : 'hover:bg-raised'}`}
              >
                {w ? 'Whole payload' : 'Changes'}
              </button>
            ))}
          </div>
        )}
        <span className="font-mono text-tag text-muted">{count}</span>
      </div>
      <JsonLines lines={diff.lines} fold={diff.kind === 'changed' && !whole} />
    </>
  )
}

/** `in → 1 → 2 → out`: every stage, the open one inked, each a way to it. */
function RouteStrip({
  payload,
  at,
  onGo,
}: {
  payload: PayloadView
  at: SheetAt
  onGo: (at: SheetAt) => void
}) {
  const all = [...stops(payload), ...(payload.outcome === null ? [] : ['out' as const])]
  return (
    <div data-route className="mb-3 flex flex-wrap items-center gap-1 font-mono text-tag">
      {all.map((s, i) => (
        <span key={String(s)} className="flex items-center gap-1">
          {i > 0 && <span className="text-muted">→</span>}
          <button
            type="button"
            disabled={s === 'out'}
            onClick={() => s !== 'out' && onGo(s)}
            className={`border px-1.5 py-0.5 ${s === at ? 'border-ink bg-ink text-ground' : 'cursor-pointer border-rule-strong hover:bg-raised disabled:cursor-default disabled:hover:bg-transparent'}`}
          >
            {s === 'in' || s === 'out' ? s : stageTag(payload.stages.at(s) ?? EMPTY)}
          </button>
        </span>
      ))}
    </div>
  )
}

/** The cells at the sheet's foot: the stages either side, or `OUT` and the outcome after the last. */
function NeighbourCells({
  payload,
  prev,
  next,
  onGo,
}: {
  payload: PayloadView
  prev: SheetAt | undefined
  next: SheetAt | undefined
  onGo: (at: SheetAt) => void
}) {
  const cell = 'flex cursor-pointer items-center gap-2 border border-rule px-3 py-2 hover:bg-raised'
  return (
    <div className="mt-6 grid grid-cols-2 gap-3">
      {prev === undefined ? (
        <div />
      ) : (
        <button type="button" onClick={() => onGo(prev)} className={`${cell} text-left`}>
          <Icon name="prev" />
          <span className="font-mono text-tag">{whereOf(payload, prev)}</span>
        </button>
      )}
      {next !== undefined ? (
        <button
          type="button"
          onClick={() => onGo(next)}
          className={`${cell} justify-end text-right`}
        >
          <span className="font-mono text-tag">{whereOf(payload, next)}</span>
          <Icon name="next" />
        </button>
      ) : payload.outcome !== null ? (
        <div
          data-outcome
          className="flex items-center justify-end gap-2 border-2 border-ink bg-raised px-3 py-2 text-right"
        >
          <span className="font-mono text-tag text-muted uppercase">out</span>
          <MarkdownView text={payload.outcome} size="small" />
        </div>
      ) : (
        <div />
      )}
    </div>
  )
}

/**
 * The sheet a payload opens in: its header with prev, next and close, the route strip,
 * the value the step lets go and what it does, the data, and cells for the neighbouring
 * stages, the last of which is `OUT` and the outcome. It scrolls, so a payload's size is
 * not bounded.
 */
export function PayloadSheet({
  payload,
  at,
  onGo,
  onClose,
  phone,
}: {
  payload: PayloadView
  at: SheetAt
  onGo: (at: SheetAt) => void
  onClose: () => void
  phone: boolean
}) {
  const all = stops(payload)
  const k = all.indexOf(at)
  const prev = k > 0 ? all.at(k - 1) : undefined
  const next = k + 1 < all.length ? all.at(k + 1) : undefined
  const stage = at === 'in' ? null : (payload.stages.at(at) ?? null)
  const value = at === 'in' ? (payload.input?.value ?? null) : (stage?.value ?? null)
  const none = { kind: 'none' as const }
  const diff = at === 'in' ? (payload.input?.diff ?? none) : (stage?.diff ?? none)
  return (
    <div
      data-payload-sheet
      role="dialog"
      aria-label={`Payload ${whereOf(payload, at)}`}
      className={`flex h-full flex-col bg-ground shadow-drawer ${phone ? 'border-t border-ink' : 'border border-rule-strong'}`}
    >
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-rule pl-4">
        <span className="truncate font-mono text-tag text-muted">
          payload · {whereOf(payload, at)}
        </span>
        <div className="ml-auto flex items-center">
          <NavIcon label="Previous stage" to={prev} onGo={onGo} icon="prev" />
          <NavIcon label="Next stage" to={next} onGo={onGo} icon="next" />
          <button
            type="button"
            aria-label="Close the payload"
            title="Close the payload"
            onClick={onClose}
            className="flex h-9 w-9 cursor-pointer items-center justify-center text-ink hover:bg-raised"
          >
            <Icon name="close" />
          </button>
        </div>
      </header>
      {/* Keyed by stage, so each opens at its top and on its Changes view. */}
      <div key={String(at)} className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-6">
        <RouteStrip payload={payload} at={at} onGo={onGo} />
        {value !== null && (
          <div className="font-mono text-meta font-medium">
            <Rich text={value} />
          </div>
        )}
        {stage?.does != null && (
          <div className="mt-1.5 text-muted">
            <MarkdownView text={stage.does} size="small" />
          </div>
        )}
        <Data diff={diff} />
        <NeighbourCells payload={payload} prev={prev} next={next} onGo={onGo} />
      </div>
    </div>
  )
}
