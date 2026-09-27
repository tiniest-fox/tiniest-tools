import type { ReactNode } from 'react'
import type { FlowView, Step } from '../view/model.ts'
import { StepCodeBlocks } from './code.tsx'
import { LabelStep } from './label.tsx'
import type { Lensing } from './lens.tsx'
import { DIMMED, EndTag, FADED, InputMark, litIn, StepMark } from './lens.tsx'
import { hoverOf, Rich, tintOf } from './rich.tsx'
import type { OpenPage } from './row.tsx'
import { Chevron, ClaimRow, Shown, useLeaf } from './row.tsx'

/*
 * A fan: one value and everything that reads it, as the fan round picked it
 * (`.atelier/2026-09/fan-out/2026-09-25-final/pinned-fan.tsx`). The flow's start is
 * boxed on the left and pinned while its readers scroll past; each reader is the page's
 * own claim row in a hairline box, 8px apart, off one stem. The readers are unnumbered
 * and in the order written. A `breaking` reader is one the value damages, and the edge
 * into it takes the breaking hue; every other edge is `rule-strong`.
 *
 * `@xl` is the fan's own width, not the window's: a drawer on a desk is a phone to it
 * when it is narrow enough. Under it the start gives way to a one-line bar pinned over
 * the readers, as Split's stop bar is, which opens or shows what the box would.
 *
 * A fan takes lenses as any flow does: a lens names readers, the start is lit under every
 * one, and the readers it leaves out dim with their edges. There is no `START`, since the
 * pinned start is already where everything leaves from; `END` sits at the stem's foot.
 * The start's `{ }` mark opens the payload's input, and a lit reader's what it does.
 */

/** Where an edge meets a box: level with the address line, as Rail's squares sit. */
const EDGE = '21px'

/** The start or a reader: its claim row, or its label, then its code. */
function StepBody({
  step,
  current,
  onOpen,
}: {
  step: Step
  current: string | null
  onOpen: OpenPage
}) {
  const body =
    step.row !== null ? (
      <ClaimRow
        row={step.row}
        current={step.row.opens !== null && step.row.opens === current}
        onOpen={onOpen}
        rule={false}
      />
    ) : step.label === null ? null : (
      <LabelStep label={step.label} current={current} onOpen={onOpen} className="px-3 py-3" />
    )
  if (step.code === null) return body
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex">{body}</div>
      <div className="px-3 pb-3">
        <StepCodeBlocks code={step.code} />
      </div>
    </div>
  )
}

function Reader({
  step,
  first,
  last,
  lensing,
  current,
  onOpen,
}: {
  step: Step
  first: boolean
  last: boolean
  lensing: Lensing
  current: string | null
  onOpen: OpenPage
}) {
  const lit = litIn(lensing, step.id)
  const hot = lit && step.row?.kind === 'breaking'
  // Under a lens written, a lit reader's edge is ink; with none, only a breaking one's shows.
  const edge = hot ? 'bg-breaking' : lensing.named && lit ? 'bg-ink' : 'bg-rule-strong'
  // The stem runs from the first reader's edge to the last's, unbroken between, so the
  // pinned start's edge lands on it wherever the start is pinned.
  const stem =
    first && last
      ? { top: EDGE, height: 0 }
      : first
        ? { top: EDGE, bottom: 0 }
        : last
          ? { top: 0, height: EDGE }
          : { top: 0, bottom: 0 }
  return (
    // The 8px between boxes sits inside the box's column, not on this row, so the stem's
    // column spans it and the stem runs unbroken from one reader to the next.
    <div className="flex items-stretch" data-step={step.id}>
      <div className="relative w-5 shrink-0">
        <span className="absolute left-0 w-px bg-rule-strong" style={stem} />
        <span className={`absolute right-0 left-0 h-px ${edge}`} style={{ top: EDGE }} />
      </div>
      <div className={`flex min-w-0 flex-1 ${last ? '' : 'pb-2'}`}>
        <div
          className="relative flex min-w-0 flex-1 border border-rule"
          style={lit ? undefined : { opacity: FADED }}
        >
          <StepBody step={step} current={current} onOpen={onOpen} />
          <div className="absolute -top-2.5 right-8 z-10">
            <StepMark lensing={lensing} id={step.id} />
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * The start on a phone: its words or its title on one line, truncated, doing what the
 * pinned box does at desk width. A start that opens a drawer is a button with the pinned
 * round's chevron; a leaf's shows its markdown under the bar, which scrolls with the
 * readers rather than pinning a block of text over them. The bar carries no `data-row`
 * or `data-opens`: at desk width it is hidden, and `walkdown audit` clicks the box.
 */
function Bar({
  start,
  lensing,
  current,
  onOpen,
}: {
  start: Step
  lensing: Lensing
  current: string | null
  onOpen: OpenPage
}) {
  const leaf = useLeaf()
  const row = start.row
  const opens = row?.opens ?? start.label?.opens ?? null
  const shows = row?.shows ?? null
  const text =
    row === null ? (
      <code className="min-w-0 flex-1 truncate font-mono text-code text-ink">
        {start.label?.text}
      </code>
    ) : (
      <span className="min-w-0 flex-1 truncate text-small font-semibold">
        <Rich text={row.title} />
      </span>
    )
  const kind = row?.kind ?? null
  const on = opens !== null && opens === current
  // As `ClaimRow` is split: the outer element owns the ground (a typed start's tint, or
  // ground), the button only the hover and open tint. On one element, the stylesheet's
  // order would pick between `bg-ground` and the deeper tint, and ground wins.
  const ground = kind === null ? 'bg-ground' : tintOf(kind)
  const inner = 'flex w-full items-center gap-2 px-4 py-2'
  return (
    <>
      <div
        data-fan-bar
        className={`sticky top-0 z-10 -mx-4 flex items-center border-b border-rule @xl:hidden ${ground}`}
      >
        {opens === null && shows === null ? (
          <div className={inner}>{text}</div>
        ) : (
          <button
            type="button"
            aria-current={on ? 'true' : undefined}
            aria-expanded={opens === null ? leaf.shown : undefined}
            onClick={() => (opens === null ? leaf.toggle() : onOpen(opens))}
            className={`${inner} cursor-pointer text-left ${hoverOf(kind, on)}`}
          >
            {text}
            <Chevron leaf={opens !== null ? null : leaf.shown ? 'open' : 'shut'} />
          </button>
        )}
        {lensing.lens.payload?.input != null && (
          <span className="shrink-0 pr-4">
            <InputMark lensing={lensing} />
          </span>
        )}
      </div>
      {leaf.shown && shows !== null && (
        <div
          data-fan-shown
          className={`-mx-4 border-b border-rule px-4 pt-2 @xl:hidden ${tintOf(kind)}`}
        >
          <Shown text={shows} />
        </div>
      )}
    </>
  )
}

export function Fan({
  flow,
  current,
  onOpen,
  lensing,
  sheet,
}: {
  flow: FlowView
  current: string | null
  onOpen: OpenPage
  lensing: Lensing
  sheet: ReactNode
}) {
  const start = flow.steps.at(0)
  if (start === undefined) return null
  const readers = flow.steps.slice(1)
  return (
    <div className="relative @container">
      <div data-fan style={{ opacity: lensing.at === null ? 1 : DIMMED }}>
        <Bar start={start} lensing={lensing} current={current} onOpen={onOpen} />
        <div className="flex">
          <div className="hidden w-56 shrink-0 @xl:block">
            {/* The start's edge leaves level with the first reader's, so unscrolled the two
                meet in one straight line; pinned, it lands on the stem further down. */}
            <div className="sticky top-4 flex items-start" data-step={start.id}>
              <div className="relative flex min-w-0 flex-1 border border-rule">
                <div className="absolute -top-2.5 right-2 z-10">
                  <InputMark lensing={lensing} />
                </div>
                {start.row === null && start.label !== null ? (
                  <LabelStep
                    label={start.label}
                    current={current}
                    onOpen={onOpen}
                    className="px-3 py-2.5"
                  />
                ) : (
                  <StepBody step={start} current={current} onOpen={onOpen} />
                )}
              </div>
              <span className="mt-[21px] h-px w-5 shrink-0 bg-rule-strong" />
            </div>
          </div>
          <div className="min-w-0 flex-1 pt-2 @xl:pt-0">
            {readers.map((s, i) => (
              <Reader
                key={s.id}
                step={s}
                first={i === 0}
                last={i === readers.length - 1}
                lensing={lensing}
                current={current}
                onOpen={onOpen}
              />
            ))}
            {/* The fan's one END, at the foot of its stem. */}
            <div className="mt-2 flex">
              <EndTag word="END" />
            </div>
          </div>
        </div>
      </div>
      {sheet}
    </div>
  )
}
