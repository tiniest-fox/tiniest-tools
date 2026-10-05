import { useEffect, useRef, useState } from 'react'
import type { WalkOption, WalkStep, WalkView } from '../view/model.ts'
import { exampleOn, narrowedBy, walkStep, walkTo } from '../view/model.ts'
import { useWidth } from '@tiniestfox/kit/ui/annotated'
import { CodeBlock } from './code.tsx'
import { MarkdownView } from './markdown.tsx'
import { useHeight } from './lens.tsx'
import { Label, Rich } from './rich.tsx'
import type { OpenPage } from './row.tsx'
import { TypedTable } from './typed.tsx'

/*
 * A walkthrough, as the decision-figure round picked it (`.atelier/2026-09/decision-figure/
 * 2026-09-30-final/one-step-v2.tsx`): a figure of its own, one step at a time. A trail of the
 * steps walked is pinned over it and is the only way back; a line over the step names the
 * last pick and changes it. The step draws its heading, its claim's line and body, its key
 * lines, and its options as large cards — label, rule, what it means, where it leads. An
 * outcome draws its example instead, and a way to walk again. Beside the step the typed table
 * is pinned: each cell its range or type until a pick pins it, what the step reads and writes
 * tinted. The table changes when the reader moves, never on scroll. On a phone it stacks: the
 * table under the step, the cards one under another, the trail wrapping.
 */

/** Under this width the step and the table stack, as the flow's map does (`flow.tsx`). */
const PHONE = 640

/** A step as the trail and the options name it: a claim's id, or a label's words. */
const nameOf = (s: WalkStep | undefined, id: string): string => s?.label?.text ?? id

export function WalkBlock({
  walk,
  current,
  arrival,
  onOpen,
}: {
  walk: WalkView
  current: string | null
  arrival: number
  onOpen: OpenPage
}) {
  const box = useRef<HTMLElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const w = useWidth(box)
  const barHeight = useHeight(bar)
  const first = walk.steps.at(0)?.id
  const start = first === undefined ? [] : [first]
  /*
   * The walk as far as the reader has taken it. A link that lands on one of its steps walks
   * there by the first way that reaches it, on every arrival: set while rendering, as the
   * flow sets its lens, so the step is there when the page scrolls to it.
   */
  const landed = (): string[] => (current === null ? null : walkTo(walk, current)) ?? start
  const [path, setPath] = useState(landed)
  const [arrived, setArrived] = useState(arrival)
  if (arrived !== arrival) {
    setArrived(arrival)
    if (current !== null && walkTo(walk, current) !== null) setPath(landed())
  }
  // Bring the step's top under the trail after a pick, and only when it has scrolled above it.
  const moved = useRef(false)
  useEffect(() => {
    if (!moved.current) return
    moved.current = false
    const top = box.current?.querySelector('[data-walk-body]')?.getBoundingClientRect().top
    const under = bar.current?.getBoundingClientRect().height ?? 0
    if (top !== undefined && top < under) window.scrollBy({ top: top - under })
  }, [path])
  const go = (next: string[]) => {
    moved.current = true
    setPath(next)
  }
  const here = path.at(-1) ?? ''
  const step = walkStep(walk, here)
  const phone = w > 0 && w < PHONE
  const backTo = (id: string) => go(path.slice(0, path.indexOf(id) + 1))

  return (
    <section ref={box} data-walk className="border border-rule-strong">
      <div
        ref={bar}
        className="sticky top-0 z-10 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-rule bg-ground px-5 py-2.5"
      >
        <span className="font-mono text-label text-muted uppercase">Walkthrough</span>
        <Trail walk={walk} path={path} onBack={backTo} />
      </div>
      {w > 0 && step !== undefined && (
        <div
          data-walk-body
          className={`grid gap-10 p-5 ${phone ? 'grid-cols-1' : 'grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'}`}
        >
          <div data-walk-step={here}>
            <LastPick walk={walk} path={path} onBack={backTo} />
            <StepText walk={walk} step={step} path={path} onOpen={onOpen} />
            {step.options.length > 0 ? (
              <Options
                walk={walk}
                step={step}
                phone={phone}
                onChoose={(o) => go([...path, o.to])}
              />
            ) : (
              <button
                type="button"
                data-walk-again
                onClick={() => go(start)}
                className="mt-6 cursor-pointer font-mono text-tag text-muted underline hover:text-ink"
              >
                walk again from the start
              </button>
            )}
          </div>
          {walk.table !== null && (
            <div
              className={phone ? '' : 'sticky self-start'}
              style={phone ? undefined : { top: barHeight + 20 }}
            >
              <TypedTable
                table={walk.table}
                at={nameOf(step, here)}
                pinned={narrowedBy(walk, path)}
                reads={new Set(step.reads)}
                writes={new Set(step.writes)}
              />
            </div>
          )}
        </div>
      )}
    </section>
  )
}

/** The steps walked, each a button back to it but an outcome, which ends the trail. */
function Trail({
  walk,
  path,
  onBack,
}: {
  walk: WalkView
  path: readonly string[]
  onBack: (id: string) => void
}) {
  const here = path.at(-1)
  return (
    <nav data-trail className="flex flex-wrap items-center gap-x-1.5 gap-y-1 font-mono text-tag">
      {path.map((id, i) => {
        const s = walkStep(walk, id)
        return (
          <span key={`${i}-${id}`} className="flex items-center gap-1.5">
            {i > 0 && <span className="text-muted">→</span>}
            {s?.options.length === 0 ? (
              <span className="font-semibold">{nameOf(s, id)}</span>
            ) : (
              <button
                type="button"
                data-trail-step={id}
                onClick={() => onBack(id)}
                aria-current={id === here ? 'step' : undefined}
                className={`cursor-pointer border px-1.5 py-0.5 hover:bg-raised ${id === here ? 'border-ink' : 'border-rule'}`}
              >
                {nameOf(s, id)}
              </button>
            )}
          </span>
        )
      })}
    </nav>
  )
}

/** The last fork passed and the pick made there, the pick a chip back to its question. */
function LastPick({
  walk,
  path,
  onBack,
}: {
  walk: WalkView
  path: readonly string[]
  onBack: (id: string) => void
}) {
  let at = -1
  for (const [i, id] of path.slice(0, -1).entries()) {
    if ((walkStep(walk, id)?.options.length ?? 0) > 1) at = i
  }
  const fork = at < 0 ? undefined : path.at(at)
  const pick = walkStep(walk, fork ?? '')?.options.find((o) => o.to === path.at(at + 1))
  if (fork === undefined || pick === undefined) return null
  return (
    <div
      data-last-pick
      className="mb-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 font-mono text-tag text-muted"
    >
      <span>after</span>
      <span className="text-ink">{nameOf(walkStep(walk, fork), fork)}</span>
      <span>→</span>
      <button
        type="button"
        onClick={() => onBack(fork)}
        title="change this pick"
        className="cursor-pointer bg-ink px-1.5 text-ground hover:bg-coral-hover"
      >
        {pick.label ?? pick.to}
      </button>
      {pick.rule !== null && <span className="font-sans text-small">{pick.rule}</span>}
    </div>
  )
}

/** The step's heading, its claim's body, its key lines, and at an outcome its example. */
function StepText({
  walk,
  step,
  path,
  onOpen,
}: {
  walk: WalkView
  step: WalkStep
  path: readonly string[]
  onOpen: OpenPage
}) {
  const example = exampleOn(walk, path)
  return (
    <>
      <StepHead walk={walk} step={step} onOpen={onOpen} />
      {step.body.length > 0 && (
        <div data-walk-notes className="mt-4 flex flex-col gap-2">
          {step.body.map((text, i) => (
            <MarkdownView key={i} text={text} size="sentence" />
          ))}
        </div>
      )}
      {step.code.length > 0 && (
        <div data-step-code className="mt-4 flex flex-col gap-2">
          {step.code.map((h, i) => (
            <CodeBlock key={i} hunk={h} />
          ))}
        </div>
      )}
      {example !== null && (
        <div data-example className="mt-5 border border-rule bg-raised px-4 py-3">
          <div className="font-mono text-tag text-muted">for example</div>
          <div className="text-sentence">“{example.input}”</div>
          {example.values !== null && (
            <div className="font-mono text-meta text-muted">{example.values}</div>
          )}
          {example.outcome !== null && (
            <div className="mt-1">
              <MarkdownView text={example.outcome} size="sentence" />
            </div>
          )}
        </div>
      )}
    </>
  )
}

/** The step's heading: a claim's address, title and line; a question's words; an outcome's. */
function StepHead({ walk, step, onOpen }: { walk: WalkView; step: WalkStep; onOpen: OpenPage }) {
  const opens = step.row?.opens ?? step.label?.opens ?? null
  const outcome = step.options.length === 0
  const tag =
    step.row !== null
      ? `${outcome ? 'outcome' : `step ${step.n} of ${walk.numbered}`} · ${step.id}`
      : outcome
        ? 'outcome'
        : `question${step.label?.claim == null ? '' : ` · ${step.label.claim}`}`
  const line = step.line
  return (
    <div>
      <div className="font-mono text-tag text-muted">{tag}</div>
      {step.row !== null ? (
        <h3 className="font-serif text-title-phone font-medium sm:text-title">
          <Rich text={step.row.title} marks />
        </h3>
      ) : (
        <h3
          className={
            outcome
              ? 'font-mono text-title-phone font-semibold sm:text-title'
              : 'font-serif text-title-phone font-medium sm:text-title'
          }
        >
          {step.label?.text}
        </h3>
      )}
      {step.label?.where != null && (
        <div className="font-mono text-where text-muted">{step.label.where}</div>
      )}
      {line !== null && (
        <div className="mt-1">
          <MarkdownView text={line} size="lead" />
        </div>
      )}
      {opens !== null && (
        <button
          type="button"
          onClick={() => onOpen(opens)}
          className="mt-1 cursor-pointer font-mono text-tag text-muted hover:text-ink hover:underline"
        >
          open {opens} ›
        </button>
      )}
    </div>
  )
}

/** The ways on, as cards: three across on a desk, stacked on a phone. */
function Options({
  walk,
  step,
  phone,
  onChoose,
}: {
  walk: WalkView
  step: WalkStep
  phone: boolean
  onChoose: (o: WalkOption) => void
}) {
  const n = step.options.length
  const cols = phone || n === 1 ? 'grid-cols-1' : n === 2 ? 'grid-cols-2' : 'grid-cols-3'
  return (
    <div data-options className="mt-6">
      <Label>{n > 1 ? 'Which way?' : 'Next'}</Label>
      <div className={`grid gap-3 ${cols}`}>
        {step.options.map((o) => (
          <button
            key={o.to}
            type="button"
            data-option={o.to}
            onClick={() => onChoose(o)}
            className="flex cursor-pointer flex-col items-start gap-1.5 border border-ink px-4 py-3 text-left hover:bg-raised"
          >
            <span className="font-mono text-body font-semibold">
              {n > 1 ? (o.label ?? o.to) : 'continue'}
            </span>
            {o.rule !== null && (
              <span className="rounded-[3px] bg-code-tint px-1.5 font-mono text-meta text-code-ink">
                {o.rule}
              </span>
            )}
            {o.means !== null && <MarkdownView text={o.means} size="sentence" />}
            <span className="mt-auto pt-1 font-mono text-tag text-muted">
              → {nameOf(walkStep(walk, o.to), o.to)}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
