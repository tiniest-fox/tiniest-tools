import type { ReactNode } from 'react'
import { useContext, useEffect, useState } from 'react'
import { Icon } from '@tiniestfox/kit/ui/icons'
import type {
  FileDir,
  GuideConcept,
  GuideFile,
  GuideIdea,
  GuideRow,
  GuideView,
  HunkLine,
} from '../view/model.ts'
import {
  fileFoot,
  guideWords,
  ideasByKind,
  opensFrame,
  STATUS_WORD,
  totalsWords,
} from '../view/model.ts'
import { Body } from './body.tsx'
import { SyntaxRuns } from './code.tsx'
import { Files } from './evidence.tsx'
import { MarkdownView } from './markdown.tsx'
import { HUE, Rich } from './rich.tsx'
import type { OpenPage } from './row.tsx'
import { ClaimRow } from './row.tsx'
import { coloured } from './syntax.tsx'

/*
 * The guide, as five rounds settled it (`.atelier/2026-10/change-guide-*`, the last picks
 * in `change-guide-header`, `change-guide-page-row` and `change-guide-whole-file`): under
 * the top page's flow, the claims about the whole change, then two tabs. The first holds the
 * concepts, each a numbered header that sticks over its claims and a directory tree of its
 * files; the second lists every claim by kind.
 *
 * At rest it shows no code and no long prose. A claim or a file opens in place: its own row
 * becomes the head of a frame that grows under it, and a click on that row closes it again.
 * One thing is open at a time, across claims and files, so the page never grows by more than
 * what the reader asked for. A claim that cannot open in place (`GuideRow.opened`) is drawn
 * as the row every other page draws, and leaves for its page.
 */

/** What is open: a claim by its id or a file by its path, told apart by the prefix. */
type Open = `claim:${string}` | `file:${string}`

type Tab = 'tree' | 'ideas'

/**
 * What opens under a row, growing from nothing to its height and back, so it reads as the
 * row's own. It stays mounted until it has closed, or there would be nothing to shrink.
 */
function Grow({ open, children }: { open: boolean; children: ReactNode }) {
  const [mounted, setMounted] = useState(open)
  const [tall, setTall] = useState(false)
  useEffect(() => {
    if (open) {
      setMounted(true)
      // Two frames: one to lay it out at no height, one to start the transition from there.
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setTall(true)))
      return () => cancelAnimationFrame(id)
    }
    setTall(false)
    const id = setTimeout(() => setMounted(false), 220)
    return () => clearTimeout(id)
  }, [open])
  if (!mounted) return null
  return (
    <div
      className="grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none"
      style={{ gridTemplateRows: tall ? '1fr' : '0fr' }}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}

/**
 * Keeps a row where it is in the window while what was open above it closes: with one thing
 * open at a time, the row just clicked would otherwise ride up the page, off screen if what
 * closed was tall.
 */
function holdInPlace(key: Open): void {
  const el = document.querySelector(`[data-hold="${CSS.escape(key)}"]`)
  if (el === null) return
  const y = el.getBoundingClientRect().top
  const until = performance.now() + 320
  const step = () => {
    const moved = el.getBoundingClientRect().top - y
    if (moved !== 0) window.scrollBy(0, moved)
    if (performance.now() < until) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

/** A claim's kind as its bare row marks it: the kind's icon in its hue, a plain claim's muted. */
function KindMark({ row }: { row: GuideRow['row'] }) {
  return (
    <span
      title={row.kind ?? 'idea'}
      className={`flex h-5 shrink-0 items-center ${row.kind === null ? 'text-muted' : HUE[row.kind]}`}
    >
      <Icon name={row.kind ?? 'plain'} size={14} />
    </span>
  )
}

/** The chevron that leads a row which opens in place: right at rest, down while open. */
function Turn({ open, size = 12 }: { open: boolean; size?: number }) {
  return (
    <span
      className={`block text-muted transition-transform duration-200 group-hover:text-ink motion-reduce:transition-none ${open ? 'rotate-90' : ''}`}
    >
      <Icon name="chevron" size={size} />
    </span>
  )
}

/** At the right of an open row: the same click closes it, and this says so. */
function Close({ open }: { open: boolean }) {
  return (
    <span
      data-collapse
      className={`flex h-5 w-3 shrink-0 items-center text-muted group-hover:text-ink ${open ? '' : 'invisible'}`}
    >
      <Icon name="close" size={12} />
    </span>
  )
}

/** The frame a row grows when it opens: a hairline box whose head is the row itself. */
const frame = (open: boolean): string =>
  `min-w-0 border transition-[margin] duration-200 motion-reduce:transition-none ${open ? 'my-2 border-rule-strong bg-ground' : 'my-0 border-transparent'}`

const head = (open: boolean): string =>
  `group flex min-h-11 w-full cursor-pointer items-start gap-2 border-b px-2 py-2 text-left lg:min-h-0 lg:py-1.5 ${open ? 'border-rule bg-raised' : 'border-transparent hover:bg-raised'}`

/** What every row of the guide is handed: what is open, and the ways to change it. */
interface Reading {
  readonly open: Open | null
  readonly toggle: (key: Open) => void
  /** The claim a link landed on, lit inside its frame. */
  readonly lit: string | null
  readonly arrival: number
  readonly onOpen: OpenPage
}

/**
 * A claim as the guide lists it. One that opens its page is the row every page draws, the
 * one row at rest with a sentence and a thumbnail, which the page-row round picked knowing
 * that. One that opens in place is its kind and its title, and what it holds in a word.
 */
function IdeaRow({ g, r, tag }: { g: GuideRow; r: Reading; tag?: ReactNode }) {
  const { row } = g
  if (g.opened === null) {
    return (
      <div data-guide-row={row.id} data-page-row className="my-1 min-w-0 border-b border-rule">
        <ClaimRow row={row} current={false} onOpen={r.onOpen} />
        {tag !== undefined && <div className="-mt-1 pb-2 pl-3">{tag}</div>}
      </div>
    )
  }
  const key: Open = `claim:${row.id}`
  const open = r.open === key
  const text = (
    <span className="min-w-0 flex-1">
      <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="text-small text-ink">
          <Rich text={row.title} marks />
        </span>
        {g.opened.figure !== null && (
          <span
            data-figure-tag
            className="border border-rule-strong px-1 font-mono text-tag whitespace-nowrap text-muted"
          >
            {g.opened.figure}
          </span>
        )}
        {tag}
      </span>
    </span>
  )
  // A title that says all there is opens nothing, so it is text with no chevron.
  if (!opensFrame(g)) {
    return (
      <div data-guide-row={row.id} data-at={row.id} className="min-w-0 border border-transparent">
        <div className="flex items-start gap-2 px-2 py-2 lg:py-1.5">
          <span className="h-5 w-3 shrink-0" />
          <KindMark row={row} />
          {text}
        </div>
      </div>
    )
  }
  return (
    <div
      data-guide-row={row.id}
      data-at={row.id}
      data-open={open}
      data-hold={key}
      className={frame(open)}
    >
      {/* A tag is a link, so the row is a div that acts as a button, not a button holding one. */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={open}
        data-guide-opens="claim"
        onClick={() => r.toggle(key)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
          e.preventDefault()
          r.toggle(key)
        }}
        className={head(open)}
      >
        <span className="flex h-5 w-3 shrink-0 items-center justify-center">
          <Turn open={open} />
        </span>
        <KindMark row={row} />
        {text}
        <Close open={open} />
      </div>
      <Grow open={open}>
        <div data-frame className="px-2 pt-2 pb-4">
          {row.line !== null && (
            <div className="max-w-measure pl-[42px] text-muted">
              <MarkdownView text={row.line} size="small" />
            </div>
          )}
          <div className="px-1 sm:px-2">
            <Body body={g.opened.body} current={r.lit} arrival={r.arrival} onOpen={r.onOpen} />
            <div className="max-w-measure">
              <Files files={g.opened.files} />
            </div>
          </div>
        </div>
      </Grow>
    </div>
  )
}

function IdeaList({
  rows,
  r,
  label,
  tag,
}: {
  rows: readonly GuideRow[]
  r: Reading
  label?: string
  tag?: (g: GuideRow) => ReactNode
}) {
  if (rows.length === 0) return null
  return (
    <div data-ideas>
      {label !== undefined && (
        <div className="pb-1 font-mono text-label text-ink uppercase">{label}</div>
      )}
      {rows.map((g) => (
        <IdeaRow key={g.row.id} g={g} r={r} tag={tag?.(g)} />
      ))}
    </div>
  )
}

const FILL = { added: 'bg-added', modified: 'bg-series-amber', deleted: 'bg-removed' } as const
const GLYPH = { added: '+', modified: '•', deleted: '−' } as const

/** What the diff did to a file, before its name: by colour and by shape, so neither carries it alone. */
function StatusMark({ status }: { status: keyof typeof FILL }) {
  return (
    <span
      data-status={status}
      title={STATUS_WORD[status]}
      className={`flex size-3.5 shrink-0 items-center justify-center self-center font-mono text-tag leading-none font-medium text-ground ${FILL[status]}`}
    >
      {GLYPH[status]}
    </span>
  )
}

/** `+12 −3`, in the diff's colours; a side with nothing is left out. */
function Counts({ counts }: { counts: { readonly added: number; readonly removed: number } }) {
  return (
    <span className="font-mono text-tag whitespace-nowrap">
      {counts.added > 0 && <span className="text-added">+{counts.added}</span>}
      {counts.added > 0 && counts.removed > 0 && ' '}
      {counts.removed > 0 && <span className="text-removed">−{counts.removed}</span>}
    </span>
  )
}

const GROUND: Readonly<Record<HunkLine['kind'], string>> = {
  context: '',
  added: 'bg-added-bg',
  removed: 'bg-removed-bg',
}
const INK: Readonly<Record<HunkLine['kind'], string>> = {
  context: 'text-muted',
  added: 'text-added',
  removed: 'text-removed',
}
const SIGN: Readonly<Record<HunkLine['kind'], string>> = { context: '', added: '+', removed: '−' }

/**
 * An opened file: its chosen runs in the file's order, a row saying how many lines were left
 * out wherever some were, and a foot saying how much of the file that is. A change's lines
 * are the diff, signed and tinted; a snapshot's are plain code, since nothing changed. It
 * never wraps: it scrolls across in its own box.
 */
function FileCode({ file, diff }: { file: GuideFile; diff: boolean }) {
  const syntax = useContext(SyntaxRuns)
  const parts = file.parts ?? []
  const digits = Math.max(
    1,
    ...parts.flatMap((p) => p.lines.map((l) => String(l.new ?? l.old ?? 0).length)),
  )
  const num = { width: `calc(${digits}ch + 1rem)` }
  const foot = fileFoot(file, diff)
  return (
    <div data-figure="file" data-code={file.path} className="min-w-0 pb-3">
      <div className="border border-rule bg-code-tint">
        {file.parts === null ? (
          <div className="px-3 py-1 font-mono text-meta text-muted">
            {file.refs.length === 0 ? file.path : file.refs.join(', ')}
          </div>
        ) : (
          <div className="overflow-x-auto py-1">
            <div className="w-max min-w-full font-mono text-code text-code-ink">
              {parts.map((part, i) => (
                <div key={i}>
                  {part.gap !== null && (
                    <div
                      data-elided
                      className="my-1 flex border-y border-rule bg-ground text-muted select-none"
                    >
                      <span className="shrink-0 pr-2 text-right" style={num}>
                        ⋯
                      </span>
                      <span className="w-4 shrink-0" />
                      <span className="pr-4 text-where whitespace-pre">
                        {part.gap.toLocaleString('en-US')} {part.gap === 1 ? 'line' : 'lines'}
                      </span>
                    </div>
                  )}
                  {part.lines.map((l) => (
                    <div key={l.at} data-kind={l.kind} className={`flex ${GROUND[l.kind]}`}>
                      <span className="shrink-0 pr-2 text-right text-muted select-none" style={num}>
                        {l.new ?? l.old}
                      </span>
                      <span className={`w-4 shrink-0 select-none ${INK[l.kind]}`}>
                        {SIGN[l.kind]}
                      </span>
                      <span className="pr-4 whitespace-pre">
                        {l.text === '' ? ' ' : coloured(l.text, syntax[part.hunk]?.[l.at - 1], 0)}
                      </span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      {foot !== null && (
        <p data-foot className="mt-1.5 font-mono text-tag text-muted">
          {foot}
        </p>
      )}
    </div>
  )
}

/**
 * A file's row: a chevron, what the diff did to it, its name, and its sentence under it,
 * with the lines it gained and lost at the right. A snapshot's row is its name and its
 * sentence and nothing else: no status, since nothing changed, and nothing at its right.
 */
function FileRow({
  file,
  name,
  diff,
  r,
}: {
  file: GuideFile
  name: string
  diff: boolean
  r: Reading
}) {
  const key: Open = `file:${file.path}`
  const open = r.open === key
  return (
    <div data-guide-file={file.path} data-open={open} data-hold={key} className={frame(open)}>
      <button
        type="button"
        aria-expanded={open}
        data-guide-opens="file"
        onClick={() => r.toggle(key)}
        className={`${head(open)} lg:gap-3`}
      >
        <span className="flex h-5 items-center">
          <Turn open={open} size={14} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-baseline gap-2">
            {file.status !== null && <StatusMark status={file.status} />}
            <span className="min-w-0 truncate font-mono text-meta text-ink">{name}</span>
            {file.counts !== null && (
              <span className="ml-auto shrink-0 lg:hidden">
                <Counts counts={file.counts} />
              </span>
            )}
          </span>
          <span className="mt-0.5 block max-w-measure text-small text-muted">
            <Rich text={file.says} marks />
          </span>
        </span>
        {file.counts !== null && (
          <span className="hidden w-20 shrink-0 text-right lg:block">
            <Counts counts={file.counts} />
          </span>
        )}
        <Close open={open} />
      </button>
      <Grow open={open}>
        {/* A file opened whole is held to two thirds of the window and scrolls inside its
            frame, so the rows after it stay in reach; chosen lines run to their own height. */}
        <div
          data-frame
          data-whole={file.whole}
          className={`px-2 pt-2 ${file.whole ? 'max-h-[66vh] overflow-y-auto overscroll-contain' : ''}`}
        >
          <FileCode file={file} diff={diff} />
        </div>
      </Grow>
    </div>
  )
}

/** A concept's files as a tree: a directory is a row, never a control. */
function Tree({ dir, diff, r }: { dir: FileDir<GuideFile>; diff: boolean; r: Reading }) {
  return (
    <>
      {dir.dirs.map((d) => (
        <div key={d.name} data-guide-dir>
          <div className="flex min-h-8 items-center gap-2 font-mono text-meta text-muted lg:min-h-0 lg:py-1">
            <Icon name="folder" size={12} />
            {d.name}/
          </div>
          <div className="ml-[6px] border-l border-rule pl-3 lg:pl-4">
            <Tree dir={d} diff={diff} r={r} />
          </div>
        </div>
      ))}
      {dir.files.map((f) => (
        <FileRow key={f.file.path} file={f.file} name={f.name} diff={diff} r={r} />
      ))}
    </>
  )
}

const two = (n: number): string => String(n).padStart(2, '0')
const files = (n: number): string => `${n.toLocaleString('en-US')} ${n === 1 ? 'file' : 'files'}`

/**
 * One concept: its header, which sticks under the window's top while its section is read
 * and folds it, then its claims and its files hanging off a hairline from the header's
 * chevron. `data-at` is its address, which a flow step, the outline and a tag scroll to.
 */
function Concept({
  c,
  diff,
  shut,
  onFold,
  r,
}: {
  c: GuideConcept
  diff: boolean
  shut: boolean
  onFold: () => void
  r: Reading
}) {
  return (
    <section data-concept={c.id} data-at={c.id} className="scroll-mt-2 border-t border-rule-strong">
      <div className="sticky top-0 z-10 border-b border-rule bg-ground">
        <button
          type="button"
          aria-expanded={!shut}
          data-concept-header
          onClick={onFold}
          className="group flex min-h-11 w-full cursor-pointer items-start gap-2 pt-2.5 pb-1 text-left hover:bg-raised lg:gap-3"
        >
          <span className="flex h-8 items-center">
            <Turn open={!shut} size={16} />
          </span>
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
            <span className="font-mono text-meta text-coral-text">{two(c.n)}</span>
            <span className="font-serif text-title-phone text-ink">
              <Rich text={c.title} marks />
            </span>
            {c.step !== null && (
              <span
                data-flow-tag
                className="border border-rule-strong px-1 font-mono text-tag text-muted"
              >
                flow {c.step}
              </span>
            )}
            <span className="ml-auto flex shrink-0 items-baseline gap-3 font-mono text-tag text-muted">
              <span className="whitespace-nowrap">{files(c.files.length)}</span>
              {c.counts !== null && (
                <span className="lg:w-20 lg:text-right">
                  <Counts counts={c.counts} />
                </span>
              )}
            </span>
          </span>
        </button>
        {c.line !== null && (
          <div className="max-w-measure pb-2.5 pl-6 text-muted lg:pl-7">
            <MarkdownView text={c.line} size="small" />
          </div>
        )}
      </div>
      {!shut && c.rows.length > 0 && (
        <div data-concept-ideas className="mt-2 ml-[7px] pl-3 lg:pl-5">
          <IdeaList rows={c.rows} r={r} />
        </div>
      )}
      {!shut && (
        <div className="mt-2 mb-4 ml-[7px] border-l border-rule pl-3 lg:pl-5">
          <Tree dir={c.tree} diff={diff} r={r} />
        </div>
      )}
    </section>
  )
}

/** The guide's weight at the right of its tabs, a change's lines in the diff's colours. */
function Totals({ guide }: { guide: GuideView }) {
  const t = guide.totals
  return (
    <span data-totals className="font-mono text-tag whitespace-nowrap text-muted">
      {t.kind === 'change' && t.added !== null && t.removed !== null ? (
        <>
          {files(t.files)} · <span className="text-added">+{t.added.toLocaleString('en-US')}</span>{' '}
          <span className="text-removed">−{t.removed.toLocaleString('en-US')}</span>
        </>
      ) : (
        totalsWords(t)
      )}
    </span>
  )
}

/** Over a change's tree: how many of its files are new, changed and deleted, each with its mark. */
function Tally({ tally }: { tally: NonNullable<GuideView['tally']> }) {
  return (
    <div
      data-tally
      className="flex flex-wrap items-center gap-x-5 gap-y-1 pb-2.5 font-mono text-tag text-muted"
    >
      {(['added', 'modified', 'deleted'] as const).map((status) => (
        <span key={status} className="flex items-center gap-1.5">
          <StatusMark status={status} />
          {tally[status]} {STATUS_WORD[status]}
        </span>
      ))}
    </div>
  )
}

/** Where a claim is listed, on its row in the ideas tab: a link down to its concept. */
function Where({ idea, whole, onOpen }: { idea: GuideIdea; whole: string; onOpen: () => void }) {
  if (idea.concept === null) {
    return (
      <span className="font-mono text-tag whitespace-nowrap text-muted">{whole.toLowerCase()}</span>
    )
  }
  return (
    <button
      type="button"
      data-idea-concept={idea.concept}
      onClick={(e) => {
        // The row under it opens the claim; the tag only goes to where the claim is listed.
        e.stopPropagation()
        onOpen()
      }}
      className="cursor-pointer font-mono text-tag whitespace-nowrap text-coral-text underline-offset-2 hover:underline"
    >
      concept {two(idea.concept)} ↓
    </button>
  )
}

/** The other tab: every claim of the record by kind, each tagged with where the guide lists it. */
function IdeasTab({ guide, r }: { guide: GuideView; r: Reading }) {
  const words = guideWords(guide)
  return (
    <div data-guide-ideas>
      {ideasByKind(guide).map((group) => (
        <div key={group.heading} className="border-t border-rule py-3 first:border-t-0">
          <IdeaList
            rows={group.ideas}
            r={r}
            label={group.heading}
            tag={(g) => {
              const idea = group.ideas.find((i) => i.row.id === g.row.id)
              const concept = guide.concepts.find((c) => c.n === idea?.concept)
              return idea === undefined ? null : (
                <Where
                  idea={idea}
                  whole={words.whole}
                  onOpen={() => concept !== undefined && r.onOpen(concept.id)}
                />
              )
            }}
          />
        </div>
      ))}
    </div>
  )
}

/** The claim in the tree whose frame holds an address: itself, or a claim its frame draws. */
function holderOf(guide: GuideView, id: string): { row: GuideRow; concept: string | null } | null {
  const places = [
    ...guide.whole.map((row) => ({ row, concept: null })),
    ...guide.concepts.flatMap((c) => c.rows.map((row) => ({ row, concept: c.id }))),
  ]
  return (
    places.find(
      (p) => p.row.opened !== null && (p.row.row.id === id || p.row.inside.includes(id)),
    ) ?? null
  )
}

/**
 * `lit` is the address a link landed on, which the page scrolls to: a concept, whose section
 * is unfolded, or a claim the guide opens in place, whose frame is opened. `arrival` counts
 * the reader's arrivals, since two can name the same address.
 */
export function GuideFigure({
  guide,
  lit,
  arrival,
  onOpen,
}: {
  guide: GuideView
  lit: string | null
  arrival: number
  onOpen: OpenPage
}) {
  const [tab, setTab] = useState<Tab>('tree')
  const [open, setOpen] = useState<Open | null>(null)
  const [shut, setShut] = useState<ReadonlySet<string>>(new Set())
  const [seen, setSeen] = useState(-1)
  // Set while rendering, not in an effect: the page scrolls to the address as soon as it is
  // drawn, and what it scrolls to has to be on the page by then.
  if (lit !== null && seen !== arrival) {
    setSeen(arrival)
    const holder = holderOf(guide, lit)
    const concept = guide.concepts.some((c) => c.id === lit) ? lit : (holder?.concept ?? null)
    if (concept !== null || holder !== null) setTab('tree')
    if (concept !== null && shut.has(concept))
      setShut(new Set([...shut].filter((id) => id !== concept)))
    if (holder !== null) setOpen(`claim:${holder.row.row.id}`)
  }
  const words = guideWords(guide)
  const r: Reading = {
    open,
    toggle: (key) => {
      holdInPlace(key)
      setOpen(open === key ? null : key)
    },
    lit,
    arrival,
    onOpen,
  }
  const fold = (id: string): void => {
    const next = new Set(shut)
    if (!next.delete(id)) next.add(id)
    setShut(next)
  }
  const tabs: readonly (readonly [Tab, string])[] = [
    ['tree', `${words.tab} · ${files(guide.listed)}`],
    ['ideas', `Ideas · ${guide.ideas.length}`],
  ]
  return (
    <section data-guide className="mt-8">
      {guide.whole.length > 0 && (
        <div data-guide-whole className="border-t border-rule-strong pt-3">
          <IdeaList rows={guide.whole} r={r} label={words.whole} />
        </div>
      )}
      <div role="tablist" className="mt-8 flex flex-wrap gap-x-6 border-b border-rule-strong">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            data-guide-tab={key}
            aria-selected={tab === key}
            onClick={() => {
              setTab(key)
              setOpen(null)
            }}
            className={`-mb-px min-h-11 cursor-pointer border-b-2 font-mono text-label uppercase ${tab === key ? 'border-coral text-ink' : 'border-transparent text-muted hover:text-ink'}`}
          >
            {label}
          </button>
        ))}
        <span className="ml-auto self-center py-1">
          <Totals guide={guide} />
        </span>
      </div>
      <div className="mt-4">
        {tab === 'tree' ? (
          <div data-guide-tree className="border-b border-rule-strong">
            {guide.tally !== null && <Tally tally={guide.tally} />}
            {guide.concepts.map((c) => (
              <Concept
                key={c.id}
                c={c}
                diff={guide.diff}
                shut={shut.has(c.id)}
                onFold={() => fold(c.id)}
                r={r}
              />
            ))}
          </div>
        ) : (
          <IdeasTab guide={guide} r={r} />
        )}
      </div>
    </section>
  )
}
