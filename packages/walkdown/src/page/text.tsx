import type { ReactNode } from 'react'
import { Fragment, useContext, useState } from 'react'
import { parseHunkRef } from '../record/walk.ts'
import type { TextRow } from '../record/texts.ts'
import type { BodyBlock, TextBlock } from '../view/model.ts'
import type { DrawLines, Lit } from '@tiniestfox/kit/ui/annotated'
import { Annotated, coloured, TextRuns } from './code.tsx'
import { hang } from './figure.tsx'
import { PickButtons } from './lens.tsx'
import { Boxed, boxed } from './link.tsx'
import { MarkdownView } from './markdown.tsx'
import type { OpenPage } from './row.tsx'

/*
 * Quoted text, as the evidence-text round settled it
 * (`.atelier/2026-10/evidence-text/2026-10-01-final/`): the excerpt's box and head, mono
 * lines with no numbers, each wrapping under its own start. Given a before and an after it
 * is one diff, tinted and signed as a code block's `diff` is (`annotated-diff.tsx`). With
 * annotations it is laid out as the annotated snippet is, by the same component: the text
 * at the snippet's width on the ground, the claims beside it, a pointed claim lighting its
 * lines on `raised`.
 *
 * A case figure is the flow's lens strip over stacked annotated texts (`.atelier/2026-10/
 * case-figure/2026-10-01-final/lens-strip.tsx`), with no outcome drawn. A sketch is the same
 * annotated text in a dashed box, set to the textbook convention (`.atelier/2026-10/
 * sketch-block/2026-10-01-final/textbook-keywords.tsx`), each claim with its code's links.
 */

const TINT: Readonly<Record<TextRow['kind'], string>> = {
  context: '',
  added: 'bg-added-bg',
  removed: 'bg-removed-bg',
}
const INK: Readonly<Record<TextRow['kind'], string>> = {
  context: 'text-ink',
  added: 'text-added',
  removed: 'text-removed',
}
const SIGN: Readonly<Record<TextRow['kind'], string>> = { context: '', added: '+', removed: '−' }

const SRC_LABEL = { captured: 'As written', derived: 'Derived' } as const

/*
 * The textbook convention, as the sketch round set it: these keywords bold, a name called
 * with arguments italic, `←` muted, and a backticked identifier as inline code. Nothing is
 * coloured but the inline code, so a sketch is never mistaken for highlighted code.
 */
const KEYWORDS = /\b(?:for each|in|if|then|else|repeat|until|while|return|on|raise)\b/
const PSEUDO = new RegExp(`${KEYWORDS.source}|[A-Za-z_][\\w.]*(?=\\()|←`, 'g')
const KEYWORD = new RegExp(`^${KEYWORDS.source}$`)

/** One piece of a sketch's line, by what it matched: `←`, a keyword, or a called name. */
function Piece({ word }: { word: string }) {
  if (word === '←') return <span className="text-muted">{word}</span>
  if (KEYWORD.test(word)) {
    return (
      <b data-keyword className="font-semibold">
        {word}
      </b>
    )
  }
  return <i>{word}</i>
}

function Pseudo({ text }: { text: string }) {
  return text.split(/(`[^`]+`)/).map((part, i) => {
    if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={i} className="bg-code-tint px-0.5 text-code-ink">
          {part.slice(1, -1)}
        </code>
      )
    }
    const out: ReactNode[] = []
    let last = 0
    for (const m of part.matchAll(PSEUDO)) {
      if (m.index > last) out.push(part.slice(last, m.index))
      out.push(<Piece key={m.index} word={m[0]} />)
      last = m.index + m[0].length
    }
    if (last < part.length) out.push(part.slice(last))
    return <Fragment key={i}>{out}</Fragment>
  })
}

/** How many lines a diff adds and removes, which its head counts as the code block's switch does. */
function Counts({ rows }: { rows: readonly TextRow[] }) {
  const added = rows.filter((r) => r.kind === 'added').length
  const removed = rows.filter((r) => r.kind === 'removed').length
  return (
    <span className="ml-auto shrink-0 font-mono text-tag">
      <span className="text-added">+{added}</span> <span className="text-removed">−{removed}</span>
    </span>
  )
}

/**
 * A text's box: its head, then its lines. `lit` lights a range on `raised` and fades the
 * rest by `dim`; `gaps` opens room before a line so a claim beside it sits level. A sketch
 * is framed dashed in muted, the page's only dashed edge, and set to the textbook convention.
 */
function TextBox({
  block,
  label,
  sketch = false,
  annotated,
  lit = null,
  dim = 1,
  gaps,
}: {
  block: TextBlock
  label: string
  sketch?: boolean
  annotated: boolean
  lit?: Lit | null
  dim?: number
  gaps?: ReadonlyMap<number, number> | undefined
}) {
  const runs = useContext(TextRuns)
  const { rows, diff } = block.text
  const runsOf = (r: TextRow): readonly number[] | undefined =>
    r.kind === 'removed'
      ? runs[block.text.before ?? '']?.[r.before ?? -1]
      : runs[block.text.after]?.[r.after ?? -1]
  const on = (n: number) => lit !== null && n >= lit.from && n <= lit.to
  return (
    <div
      data-text={sketch ? 'sketch' : diff ? 'diff' : 'text'}
      className={`min-w-0 bg-ground ${sketch ? 'border-[1.5px] border-dashed border-muted' : 'border border-rule-strong'}`}
    >
      <div className="flex items-baseline gap-2 border-b border-rule px-3 py-1.5">
        <span className="shrink-0 font-mono text-label text-muted uppercase">{label}</span>
        <span className="min-w-0 truncate font-mono text-where text-muted">{block.where}</span>
        {diff && <Counts rows={rows} />}
      </div>
      {/* An annotated text cannot scroll: its claims sit level with its lines. */}
      <div
        className={`py-2 font-mono text-code ${annotated || sketch ? 'bg-ground' : 'max-h-72 overflow-auto bg-raised'}`}
      >
        {rows.map((r, i) => {
          const n = i + 1
          const gap = gaps?.get(n) ?? 0
          return (
            <Fragment key={i}>
              {gap > 0 && <div data-gap style={{ height: gap }} />}
              <div
                data-line={n}
                data-kind={r.kind}
                className={`flex ${on(n) ? 'bg-raised' : TINT[r.kind]}`}
                style={lit !== null && !on(n) ? { opacity: dim } : undefined}
              >
                {diff && (
                  <span className={`w-4 shrink-0 text-center select-none ${INK[r.kind]}`}>
                    {SIGN[r.kind]}
                  </span>
                )}
                <span
                  className="min-h-[1lh] min-w-0 pr-2.5 break-words whitespace-pre-wrap text-ink [overflow-wrap:anywhere]"
                  style={hang(r.text, diff ? '0rem' : '0.75rem')}
                >
                  {r.text === '' ? (
                    ' '
                  ) : sketch ? (
                    <Pseudo text={r.text} />
                  ) : (
                    coloured(r.text, runsOf(r), 0)
                  )}
                </span>
              </div>
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}

/** A text with its claims beside it, or alone when it has none. */
function TextView({
  block,
  label,
  sketch = false,
  current,
  onOpen,
  under,
}: {
  block: TextBlock
  label: string
  sketch?: boolean
  current: string | null
  onOpen: OpenPage
  under?: (i: number) => ReactNode
}) {
  if (block.annotations.length === 0) {
    return <TextBox block={block} label={label} sketch={sketch} annotated={false} />
  }
  const draw: DrawLines = ({ lit, dim, gaps }) => (
    <TextBox
      block={block}
      label={label}
      sketch={sketch}
      annotated
      lit={lit}
      dim={dim}
      gaps={gaps}
    />
  )
  return (
    <Annotated
      draw={draw}
      annotations={block.annotations}
      current={current}
      onOpen={onOpen}
      under={under}
    />
  )
}

function Caption({ text }: { text: string | null }) {
  if (text === null) return null
  return (
    <div className="mt-1.5 max-w-measure text-muted">
      <MarkdownView text={text} size="small" />
    </div>
  )
}

/** An excerpt with a language, annotations, or a before and an after. */
export function ExcerptView({
  b,
  current,
  onOpen,
}: {
  b: Extract<BodyBlock, { kind: 'excerpt' }>
  current: string | null
  onOpen: OpenPage
}) {
  return (
    <div>
      <TextView
        block={b.block}
        label={SRC_LABEL[b.block.src ?? 'captured']}
        current={current}
        onOpen={onOpen}
      />
      <Caption text={b.how} />
    </div>
  )
}

/**
 * Named cases, one at a time: `EXAMPLE · n cases` and the strip of buttons, pinned while the
 * case scrolls under it, then the picked case's texts stacked, each with its claims beside it.
 */
export function CasesView({
  b,
  current,
  onOpen,
}: {
  b: Extract<BodyBlock, { kind: 'cases' }>
  current: string | null
  onOpen: OpenPage
}) {
  // A link to a claim beside one of the cases opens that case.
  const holding = b.cases.findIndex((c) =>
    c.blocks.some((t) => t.annotations.some((a) => a.row.id === current)),
  )
  const [picked, setPicked] = useState(Math.max(holding, 0))
  const shown = b.cases.find((_, i) => i === picked)
  return (
    <figure className="m-0 flex flex-col gap-3">
      <div
        data-cases
        className="sticky top-0 z-10 flex flex-wrap items-center gap-1.5 border-b border-rule bg-ground py-2"
      >
        <span className="mr-2 font-mono text-label text-muted uppercase">
          Example · {b.cases.length} cases
        </span>
        <PickButtons names={b.cases.map((c) => c.name)} picked={picked} onPick={setPicked} />
      </div>
      <div data-case={shown?.name} className="flex flex-col gap-4">
        {shown?.blocks.map((t, i) => (
          <TextView
            key={`${picked}.${i}`}
            block={t}
            label={SRC_LABEL[t.src ?? 'captured']}
            current={current}
            onOpen={onOpen}
          />
        ))}
      </div>
      <Caption text={b.how} />
    </figure>
  )
}

/**
 * A source reference as a block link, as a list of links is: the file's base name and lines
 * in mono ink, its directory dropped and in the tooltip.
 */
function CodeLink({ raw, onOpen, page }: { raw: string; onOpen: OpenPage; page: string | null }) {
  const ref = parseHunkRef(raw)
  const base = ref.file.slice(ref.file.lastIndexOf('/') + 1)
  const rest = raw.slice(ref.file.length)
  return (
    <button
      type="button"
      title={raw}
      disabled={page === null}
      onClick={() => page !== null && onOpen(page)}
      className={`${boxed(true)} font-mono text-tag`}
    >
      <Boxed icon="code" kind={null} block live={page !== null}>
        {base}
        {rest.replace('-', '–')}
      </Boxed>
    </button>
  )
}

/**
 * The record's pseudo-code: the dashed text, and beside each group of lines its claim, with
 * the real code it stands for as links under it, each opening the claim's page, where that
 * code is.
 */
export function SketchView({
  b,
  current,
  onOpen,
}: {
  b: Extract<BodyBlock, { kind: 'sketch' }>
  current: string | null
  onOpen: OpenPage
}) {
  return (
    <TextView
      block={b.block}
      label="Sketch"
      sketch
      current={current}
      onOpen={onOpen}
      under={(i) => {
        const refs = b.links[i] ?? []
        if (refs.length === 0) return null
        const page = b.block.annotations[i]?.row.opens ?? null
        return (
          <div data-links className="flex flex-col items-start gap-2 pb-2 pl-3">
            {refs.map((raw) => (
              <CodeLink key={raw} raw={raw} onOpen={onOpen} page={page} />
            ))}
          </div>
        )
      }}
    />
  )
}
