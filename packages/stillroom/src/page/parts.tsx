import { messageOf } from '@tiniestfox/kit/errors'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { Field, Pill, Tag } from '@tiniestfox/kit/ui/marks'
import { useTooltip, type TipContent } from '@tiniestfox/kit/ui/tooltip'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  SNIPPET_MAX,
  type CallSummary,
  type Cell,
  type GoldCounts,
  type GoldMark,
  type Lens,
  type LogLine,
  type Profile,
  type Profiles,
  type Rows,
  type Segment,
  type Snippet,
  type Spread,
  type SyntaxRun,
} from '../experiment/model.ts'
import { getProfiles, getRows, getSnippet, type Source } from './api.ts'
import { jsonLines } from './json.ts'
import { entriesByKey, entryOf, sizeOf } from './lookups.ts'
import { Prose } from './marks.tsx'

/*
 * The pieces the take tabs are built of, in one module so Exhibits, Method and Log draw a
 * number, a column or a step the same way: the profile pictures (a histogram, a share bar and
 * a column's facts), the data grid Exhibits and Method's tables share, a run's step segment,
 * a call step's blocks, and the note bar a file's `files.yaml` note sits in above it. As the
 * Exhibits, Method and Log rounds settled them. The controls around them —
 * tabs, chips, tooltips — are the kit's. A stage's name as a tag is here too, because the
 * Bench, Board and Results all draw it.
 */

// ── a stage's name ─────────────────────────────────────────────────────────────────

/**
 * A stage's folder name as the kit's tag, in the accent, wherever the page names a stage: its
 * Bench tab and that tab's tip, its Board row and its findings card on Results. It is the name
 * the agent uses for the stage, so the person can follow it, as the stage-name round settled it.
 * A label beside the number and
 * title, never in place of either. The name sits in a span of its own because a flex box cuts
 * no text with `…`, and the tab cuts a long one.
 */
export function StageTag({ id }: { id: string }) {
  return (
    <span className="tf-tag sr-stagetag" title={id}>
      <span className="sr-clip">{id}</span>
    </span>
  )
}

// ── numbers ────────────────────────────────────────────────────────────────────────

export const n = (v: number): string => v.toLocaleString('en-US')
export const num = (v: number): string =>
  Number.isInteger(v) ? n(v) : String(Math.round(v * 100) / 100)
export const pct = (a: number, b: number): string =>
  b === 0 ? '—' : `${Math.round((a / b) * 100)}%`
export const ms = (v: number): string =>
  v < 1000 ? `${Math.round(v)} ms` : `${(v / 1000).toFixed(1)} s`

// ── pictures ───────────────────────────────────────────────────────────────────────

/** A spread as its bins, on a baseline; as wide as its box when `width` is not given. */
export function Hist({
  bins,
  width,
  height = 18,
}: {
  bins: readonly number[]
  width?: number | undefined
  height?: number
}) {
  const w = width ?? 120
  const top = Math.max(1, ...bins)
  const bw = w / Math.max(1, bins.length)
  return (
    <svg
      className="sr-hist"
      viewBox={`0 0 ${w} ${height}`}
      preserveAspectRatio="none"
      width={width ?? '100%'}
      height={height}
      aria-hidden="true"
    >
      <line x1={0} x2={w} y1={height - 0.5} y2={height - 0.5} />
      {bins.map((b, i) => {
        if (b === 0) return null
        const h = Math.max(1, (b / top) * (height - 2))
        return (
          <rect
            key={i}
            x={i * bw + 0.5}
            width={Math.max(0.5, bw - 1)}
            y={height - 1 - h}
            height={h}
          />
        )
      })}
    </svg>
  )
}

export interface Share {
  readonly value: number
  /** A `--tf-color-*` name, without the prefix. */
  readonly hue: string
  readonly title: string
}

/** Parts of a whole side by side in one 8px bar; as wide as its box when `width` is not given. */
export function ShareBar({
  parts,
  width,
  height = 8,
}: {
  parts: readonly Share[]
  width?: number | undefined
  height?: number
}) {
  const total = Math.max(
    1,
    parts.reduce((a, p) => a + p.value, 0),
  )
  return (
    <span className="sr-share" style={{ width: width ?? '100%', height }}>
      {parts.map((p) =>
        p.value === 0 ? null : (
          <span
            key={p.title}
            title={p.title}
            style={{ width: `${(p.value / total) * 100}%`, background: `var(--tf-color-${p.hue})` }}
          />
        ),
      )}
    </span>
  )
}

/** The commonest values' hues, darkest first, then the rest. */
const SEG = ['measured', 'measured-tint', 'measured-wash', 'rule-strong', 'rule']

/**
 * A column every row of which has its own value — an id, a path, a pointer — so its spread
 * says nothing. Stillroom's own `_from` and `_error` count as keys.
 */
export function isKey(p: Profile, total: number): boolean {
  if (p.col === 'id' || p.col.startsWith('_')) return true
  return (p.kind === 'text' || p.kind === 'category') && total > 1 && p.distinct === total - p.empty
}

/** A column of numbers that all sit in 0–1: drawn as a share, not a number. */
export const isShare = (p: Profile | undefined): boolean =>
  p?.kind === 'number' && p.spread.min >= 0 && p.spread.max <= 1 && p.spread.max > 0

/** A column's shape in an 18px picture. */
export function ProfilePic({
  p,
  total,
  width,
}: {
  p: Profile
  total: number
  width?: number | undefined
}) {
  if (isKey(p, total)) return <span className="sr-pic sr-muted">a key</span>
  if (p.kind === 'number') {
    return (
      <span className="sr-pic">
        <Hist bins={p.spread.bins} width={width} />
      </span>
    )
  }
  if (p.kind === 'category') {
    const filled = total - p.empty
    const other = filled - p.top.reduce((a, [, c]) => a + c, 0)
    const parts = [
      ...p.top.map(
        ([v, c], i): Share => ({ value: c, hue: SEG[i] ?? 'rule', title: `${v} · ${n(c)}` }),
      ),
      { value: other, hue: 'sunk', title: `other · ${n(other)}` },
    ]
    return (
      <span className="sr-pic">
        <ShareBar parts={parts} width={width} />
      </span>
    )
  }
  if (p.kind === 'bool') {
    return (
      <span className="sr-pic">
        <ShareBar
          width={width}
          parts={[
            { value: p.yes, hue: 'measured', title: `yes · ${n(p.yes)}` },
            { value: p.no, hue: 'rule-strong', title: `no · ${n(p.no)}` },
          ]}
        />
      </span>
    )
  }
  return <span className="sr-pic sr-muted">{p.kind === 'nested' ? 'nested' : p.kind}</span>
}

/** A column's numbers as label / value lines, for a tooltip. */
export function profileFacts(p: Profile, total: number): [string, string][] {
  const filled = total - p.empty
  const empty: [string, string][] = p.empty > 0 ? [['empty', n(p.empty)]] : []
  if (isKey(p, total)) return [['distinct', n(filled)], ...empty]
  if (p.kind === 'number') {
    return [
      ['range', `${num(p.spread.min)}–${num(p.spread.max)}`],
      ['mean', num(p.spread.mean)],
      ...empty,
    ]
  }
  if (p.kind === 'category') {
    return [
      ...p.top.slice(0, 3).map(([v, c]): [string, string] => [v, pct(c, filled)]),
      ...(p.distinct > 3 ? [['values', n(p.distinct)] satisfies [string, string]] : []),
      ...empty,
    ]
  }
  if (p.kind === 'bool') {
    return [['yes', pct(p.yes, p.yes + p.no)], ['no', pct(p.no, p.yes + p.no)], ...empty]
  }
  if (p.kind === 'text') {
    return [['distinct', n(p.distinct)], ['length', `~${Math.round(p.length)}`], ...empty]
  }
  if (p.kind === 'nested') return [['distinct', n(p.distinct)], ...empty]
  return [['empty', n(p.empty)]]
}

/** A column's facts in one muted line, under its picture. */
export function profileSay(p: Profile, total: number): string {
  const filled = total - p.empty
  const tail = p.empty > 0 && p.kind !== 'empty' ? ` · ${n(p.empty)} empty` : ''
  if (isKey(p, total)) return `${n(filled)} distinct${tail}`
  if (p.kind === 'number') {
    return `${num(p.spread.min)}–${num(p.spread.max)} · mean ${num(p.spread.mean)}${tail}`
  }
  if (p.kind === 'category') {
    const top = p.top
      .slice(0, 2)
      .map(([v, c]) => `${v} ${pct(c, filled)}`)
      .join(' · ')
    return `${top}${p.distinct > 2 ? ` · ${n(p.distinct)} values` : ''}${tail}`
  }
  if (p.kind === 'bool') return `yes ${pct(p.yes, p.yes + p.no)}${tail}`
  if (p.kind === 'text') return `${n(p.distinct)} distinct · ~${Math.round(p.length)} chars${tail}`
  if (p.kind === 'nested') return `${n(p.distinct)} distinct${tail}`
  return 'every row empty'
}

/** Label / value lines, the label muted and the value in mono at the right. */
export function Facts({ facts }: { facts: readonly (readonly [string, string])[] }) {
  return (
    <span className="sr-facts">
      {facts.map(([k, v]) => (
        <span key={k}>
          <span title={k}>{k}</span>
          <span title={v}>{v}</span>
        </span>
      ))}
    </span>
  )
}

/** A 0–1 value as a bar and its two decimals. */
export function Bar({ v, width = 56 }: { v: number; width?: number }) {
  return (
    <span className="sr-bar" title={String(v)}>
      <span style={{ width }}>
        <span style={{ width: `${Math.round(Math.min(1, Math.max(0, v)) * 100)}%` }} />
      </span>
      <span>{v.toFixed(2)}</span>
    </span>
  )
}

// ── a file's note ──────────────────────────────────────────────────────────────────

/**
 * The bar above a file's body: the agent's note on it from `files.yaml`, and whatever controls
 * the tab puts at its end. Method and Exhibits both draw it, so a note reads the same on a
 * script as on a sheet.
 */
export function NoteBar({ note, children }: { note: string | null; children?: ReactNode }) {
  return (
    <div className="sr-notebar">
      <div className="sr-notetext">{note === null ? null : <Prose text={note} />}</div>
      {children}
    </div>
  )
}

// ── the data grid ──────────────────────────────────────────────────────────────────

/** Where a grid's gold labels come from, for its gold column's tip. */
export interface GoldSource {
  /** The take that files the labels, `<stage>/<take>`. */
  readonly from: string
  /** The column the labels are checked against; `null` for the gold set's own table. */
  readonly answer: string | null
  /** The labels were left out of the record this copy came from, so no gold is drawn. */
  readonly leftOut: boolean
}

/** Stands where a file would be drawn, when the record this copy came from went without it. */
export function LeftOut({ name, size }: { name: string; size: number }) {
  return (
    <p className="sr-leftout">
      <Icon name="archive" size={13} />
      <span>
        <b className="sr-mono">{name}</b> was left out of this record when it was archived (
        {sizeOf(size)}). Nothing is broken: only whoever archived it has the file.
      </span>
    </p>
  )
}

/** Over a joined table whose labels were left out: why it has no gold column. */
export function GoldLeftOut({ gold }: { gold: GoldSource | null }) {
  if (gold === null || !gold.leftOut) return null
  return (
    <p className="sr-leftout">
      <Icon name="archive" size={13} />
      <span>
        The gold set in <b className="sr-mono">{gold.from}</b> was left out of this record, so no
        row is marked against it.
      </span>
    </p>
  )
}

/** A row the person opened: its values under their columns, and its gold label. */
export interface OpenedRow {
  readonly line: number
  readonly columns: readonly string[]
  readonly cells: readonly Cell[]
  readonly mark: GoldMark | null
  /** The columns whose values are shares, drawn as bars. */
  readonly shares: readonly string[]
}

/** A cell as a number, when it reads as one: a CSV holds its numbers as text. */
export function numberOf(c: Cell): number | null {
  if (typeof c === 'number') return c
  if (typeof c === 'string' && c.trim() !== '') {
    const v = Number(c)
    return Number.isNaN(v) ? null : v
  }
  return null
}

/** A nested value, which the server sends as its JSON; `undefined` when the cell is not one. */
export function nestedOf(c: Cell): unknown {
  if (typeof c !== 'string') return undefined
  try {
    const v: unknown = JSON.parse(c)
    return typeof v === 'object' && v !== null ? v : undefined
  } catch {
    return undefined
  }
}

/** A long id keeps its file and name and gives up the start of its path: `…/check.ts#check`. */
function IdText({ v }: { v: string }) {
  const at = v.lastIndexOf('/')
  if (at < 0) return <span title={v}>{v}</span>
  return (
    <span className="sr-idtext" title={v}>
      {/* Right to left, so the ellipsis eats the start; the marks keep the slashes in place. */}
      <span>{`‎${v.slice(0, at)}‎`}</span>
      <span>{v.slice(at)}</span>
    </span>
  )
}

function GridCell({ c, p, total }: { c: Cell; p: Profile | undefined; total: number }) {
  if (c === null || c === '') return <span className="sr-muted">—</span>
  if (p?.kind === 'nested') {
    const v = nestedOf(c)
    if (Array.isArray(v)) return <span className="sr-nested">[{v.length}]</span>
    if (typeof v === 'object' && v !== null) {
      return (
        <span className="sr-nested" data-object="" title="open the row to read it">
          {'{…}'} {Object.keys(v).length}
        </span>
      )
    }
  }
  const v = numberOf(c)
  if (v !== null && isShare(p)) return <Bar v={v} />
  if (v !== null && p?.kind === 'number') return <span className="sr-mono">{num(v)}</span>
  if (typeof c === 'boolean' || p?.kind === 'bool') {
    const yes = c === true || c === 'true'
    return <span className={yes ? undefined : 'sr-muted'}>{yes ? '✓' : '·'}</span>
  }
  if (typeof c === 'string' && p !== undefined && isKey(p, total)) return <IdText v={c} />
  return <span title={String(c)}>{String(c)}</span>
}

/** The label, and any further answer the gold set accepts beside it. */
const accepted = (m: GoldMark): string => [m.label, ...m.also].join(' or ')

function GoldCell({ m }: { m: GoldMark | null }) {
  if (m === null) {
    return (
      <span className="sr-muted sr-mono" aria-label="unlabelled">
        ·
      </span>
    )
  }
  const said = m.agrees === null ? '' : m.agrees ? ' · agrees' : ' · disagrees'
  return (
    <span
      className="sr-goldmark"
      title={`${accepted(m)} · ${m.split}${said}${m.reason === null ? '' : ` — ${m.reason}`}`}
    >
      <span data-agrees={m.agrees === null ? undefined : String(m.agrees)}>
        {m.agrees === null ? '' : m.agrees ? '✓' : '✗'}
      </span>
      <span className="sr-muted">
        {m.split === 'holdout' ? 'h' : m.split === 'tune' ? 't' : m.split.slice(0, 1)}
      </span>
      <span className="sr-clip">{m.label}</span>
    </span>
  )
}

const SPLITS = ['tune', 'holdout']

const splitsOf = (g: GoldCounts): string[] => [
  ...SPLITS.filter((s) => s in g.splits),
  ...Object.keys(g.splits).filter((s) => !SPLITS.includes(s)),
]

/** Agrees and disagrees in one bar. */
const agreeParts = (c: { agree: number; disagree: number }): Share[] => [
  { value: c.agree, hue: 'open', title: `${n(c.agree)} agree` },
  { value: c.disagree, hue: 'breaking', title: `${n(c.disagree)} disagree` },
]

/** Gold squeezed into its column's profile cell: one bar per split. */
function MiniGold({ g }: { g: GoldCounts }) {
  const splits = splitsOf(g)
  if (splits.length === 0) return <span className="sr-pic sr-muted">labels</span>
  return (
    <span className="sr-minigold">
      {splits.map((k) => {
        const c = g.splits[k] ?? { agree: 0, disagree: 0 }
        return (
          <span key={k}>
            <span>{k.slice(0, 1)}</span>
            <ShareBar parts={agreeParts(c)} width={34} height={6} />
            <span className="sr-mono">{pct(c.agree, c.agree + c.disagree)}</span>
          </span>
        )
      })}
    </span>
  )
}

/** Everything the gold strip used to say: where the labels come from, each split in full. */
function GoldTip({ g, source, shown }: { g: GoldCounts; source: GoldSource; shown: number }) {
  return (
    <span className="sr-tipbody">
      <span>
        Hand labels from <span className="sr-mono">{source.from}</span>
        {source.answer === null ? (
          '.'
        ) : (
          <>
            , checked against <span className="sr-mono">{source.answer}</span>. ✓ agrees, ✗
            disagrees; t is tune, h is holdout.
          </>
        )}
      </span>
      {splitsOf(g).map((k) => {
        const c = g.splits[k] ?? { agree: 0, disagree: 0 }
        const all = c.agree + c.disagree
        return (
          <span key={k} className="sr-goldsplit">
            <span className="sr-muted">{k}</span>
            <ShareBar parts={agreeParts(c)} />
            <span className="sr-mono">
              {n(c.agree)} / {n(all)} <span className="sr-muted">({pct(c.agree, all)})</span>
            </span>
          </span>
        )
      })}
      <span className="sr-muted">
        {n(g.unlabelled)} of these {n(shown)} rows unlabelled
      </span>
    </span>
  )
}

/** A column's width, from its shape, as the Sheet drew them. */
function widthOf(p: Profile | undefined, total: number): number {
  if (p === undefined) return 150
  if (isShare(p)) return 116
  if (isKey(p, total) && p.kind !== 'number') return 200
  if (p.kind === 'bool') return 72
  if (p.kind === 'category') return 150
  if (p.kind === 'text') return 220
  return 84
}

const LINE_W = 56
const GOLD_W = 96
/** Rows asked for once the last loaded row is this near the bottom. */
const NEAR = 600

/** A source as two strings, so an effect can depend on it: a `Source` is a fresh object each render. */
const partsOfSource = (s: Source): [kind: 'exhibit' | 'input', name: string] =>
  'exhibit' in s ? ['exhibit', s.exhibit] : ['input', s.input]

const sourceOf = (kind: 'exhibit' | 'input', name: string): Source =>
  kind === 'exhibit' ? { exhibit: name } : { input: name }

/** Batches of rows appended as the grid is scrolled, for one table through one lens. */
function useRows(take: string, from: Source, lens: string, columns: readonly string[] | null) {
  const [rows, setRows] = useState<Rows | null>(null)
  const [error, setError] = useState<string | null>(null)
  const loading = useRef(false)
  const [kind, name] = partsOfSource(from)
  // A list a parent makes on every render, so the effect hangs on its text, not its identity.
  const cols = columns === null ? null : columns.join('\0')
  useEffect(() => {
    let live = true
    setRows(null)
    setError(null)
    loading.current = true
    getRows(take, sourceOf(kind, name), lens, 0, {
      columns: cols === null ? null : cols.split('\0'),
    })
      .then(
        (r) => live && setRows(r),
        (e: unknown) => live && setError(messageOf(e)),
      )
      .finally(() => {
        loading.current = false
      })
    return () => {
      live = false
    }
  }, [take, kind, name, lens, cols])
  const more = (): void => {
    if (rows === null || loading.current || rows.rows.length >= rows.matched) return
    loading.current = true
    getRows(take, sourceOf(kind, name), lens, rows.rows.length, { columns })
      .then(
        (r) =>
          setRows({
            ...r,
            rows: [...rows.rows, ...r.rows],
            lines: [...rows.lines, ...r.lines],
            marks: r.marks === null ? null : [...(rows.marks ?? []), ...r.marks],
            offset: 0,
          }),
        (e: unknown) => setError(messageOf(e)),
      )
      .finally(() => {
        loading.current = false
      })
  }
  return { rows, error, more }
}

function useProfiles(take: string, from: Source): Profiles | null {
  const [profiles, setProfiles] = useState<Profiles | null>(null)
  const [kind, name] = partsOfSource(from)
  useEffect(() => {
    let live = true
    setProfiles(null)
    // A table drawn without its profile row is still a table; the row stays empty.
    getProfiles(take, sourceOf(kind, name)).then(
      (p) => live && setProfiles(p),
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [take, kind, name])
  return profiles
}

export interface DataGridProps {
  readonly take: string
  readonly source: Source
  /** The lens the rows are seen through; `null` for every row. */
  readonly lens: Lens | null
  /** A sentence on each column, for its heading's tip and its field when a row is open. */
  readonly describe: Readonly<Record<string, string>>
  /** Where its gold labels come from, when it joins to a gold set. */
  readonly gold: GoldSource | null
  /** The open row's line. */
  readonly opened: number | null
  /** Opens a row; a grid without it opens none. */
  readonly onOpen?: (row: OpenedRow | null) => void
  /**
   * The key column's width as a CSS length, for a grid inside a card, which scales it with the
   * card rather than giving it the Sheet's fixed width; not asked for, the Sheet's.
   */
  readonly keyWidth?: string
  /** The columns shown in place of the lens's, the key column first; not asked for, the lens's. */
  readonly columns?: readonly string[] | null
}

/** Where each column sits: its width, whether it is pinned, and which side it reads from. */
interface Layout {
  readonly cols: readonly string[]
  readonly total: number
  /** In pixels, or a CSS length for a key column that scales with its card. */
  readonly widths: readonly (number | string)[]
  /** The gold column's counts, when the grid draws one. */
  readonly gold: GoldCounts | null
  readonly profileOf: (c: string) => Profile | undefined
  /** A cell's place, from 0 for the line number: its pin and its `left`. */
  readonly at: (i: number) => {
    style: { left: number } | undefined
    'data-pin': string | undefined
  }
  readonly right: (c: string) => boolean
  /** The place of a table column's cells, after the line and the gold column. */
  readonly of: (i: number) => number
}

/** A column's width in pixels; a key column's CSS length counts as none, as nothing sits after it pinned. */
const px = (w: number | string): number => (typeof w === 'number' ? w : 0)

function layoutOf(
  rows: Rows,
  profiles: Profiles | null,
  source: GoldSource | null,
  keyWidth: string | undefined,
): Layout {
  const total = profiles?.total ?? rows.total
  const profileOf = (c: string): Profile | undefined => profiles?.columns.find((p) => p.col === c)
  const cols = rows.columns
  const first = profileOf(cols[0] ?? '')
  const gold = source === null ? null : rows.gold
  const g = gold === null ? 0 : 1
  // The key column pins beside the line, as the id did on the Sheet.
  const pinKey = first !== undefined && isKey(first, total) && first.kind !== 'number'
  const widths = [
    LINE_W,
    ...(gold === null ? [] : [GOLD_W]),
    ...cols.map((c, i): number | string =>
      i === 0 && pinKey && keyWidth !== undefined ? keyWidth : widthOf(profileOf(c), total),
    ),
  ]
  // Only the columns before the key are left of a pinned one, and they are always pixels.
  const lefts = widths.map((_, i) => widths.slice(0, i).reduce((x: number, y) => x + px(y), 0))
  const lastPin = g + (pinKey ? 1 : 0)
  const at = (i: number) => {
    const pinned = i <= lastPin
    return {
      style: pinned ? { left: lefts[i] ?? 0 } : undefined,
      'data-pin': pinned ? (i === lastPin ? 'last' : '') : undefined,
    }
  }
  const right = (c: string): boolean => profileOf(c)?.kind === 'number'
  return { cols, total, widths, gold, profileOf, at, right, of: (i) => i + 1 + g }
}

/** The heading row, and under it each column's profile over every row. */
function GridHead({
  l,
  lens,
  describe,
  goldTip,
  anchor,
}: {
  l: Layout
  lens: Lens | null
  describe: Readonly<Record<string, string>>
  goldTip: TipContent | null
  anchor: ReturnType<typeof useTooltip>['anchor']
}) {
  const sorted = lens?.sort ?? null
  // One tip a column, on its heading and its profile alike: what the agent says it is, then
  // its profile over every row, so neither cell tells half the story.
  const colTip = (c: string): TipContent | null => {
    const p = l.profileOf(c)
    const said = entryOf(describe, c)
    if (p === undefined && said === undefined) return null
    return {
      title: c,
      body: (
        <span className="sr-tipbody">
          {said === undefined ? null : <span>{said}</span>}
          {p !== undefined ? (
            <span className="sr-tipprofile">
              <ProfilePic p={p} total={l.total} width={200} />
              <Facts facts={profileFacts(p, l.total)} />
              <span className="sr-muted">over all {n(l.total)} rows</span>
            </span>
          ) : null}
        </span>
      ),
    }
  }
  const tipped = (key: string, tip: TipContent | null, c?: string) => ({
    ...anchor(key, tip, c !== undefined && l.right(c) ? 'end' : 'start'),
    tabIndex: tip === null ? undefined : 0,
    'data-tip': tip === null ? undefined : '',
    'data-right': c !== undefined && l.right(c) ? '' : undefined,
  })
  return (
    <thead>
      <tr>
        <th className="sr-gridline" {...l.at(0)}>
          #
        </th>
        {l.gold === null ? null : (
          <th {...l.at(1)} {...tipped('h:gold', goldTip)}>
            gold
          </th>
        )}
        {l.cols.map((c, i) => (
          <th
            key={c}
            {...l.at(l.of(i))}
            {...tipped(`h:${c}`, colTip(c), c)}
            data-sorted={sorted?.col === c ? '' : undefined}
          >
            {c}
            {sorted?.col === c ? (sorted.dir === 'desc' ? ' ↓' : ' ↑') : ''}
          </th>
        ))}
      </tr>
      <tr className="sr-profiles">
        <th {...l.at(0)} />
        {l.gold === null ? null : (
          <th {...l.at(1)} {...tipped('p:gold', goldTip)}>
            <MiniGold g={l.gold} />
          </th>
        )}
        {l.cols.map((c, i) => {
          const p = l.profileOf(c)
          return (
            <th key={c} {...l.at(l.of(i))} {...tipped(`p:${c}`, colTip(c), c)}>
              {p === undefined ? null : (
                <span className="sr-profile">
                  <ProfilePic
                    p={p}
                    total={l.total}
                    width={Math.min(96, widthOf(p, l.total) - 20)}
                  />
                  <span className="sr-clip">{profileSay(p, l.total)}</span>
                </span>
              )}
            </th>
          )
        })}
      </tr>
    </thead>
  )
}

function GridBody({
  l,
  rows,
  opened,
  onOpen,
}: {
  l: Layout
  rows: Rows
  opened: number | null
  onOpen: ((row: OpenedRow | null) => void) | undefined
}) {
  const shares = l.cols.filter((c) => isShare(l.profileOf(c)))
  return (
    <tbody>
      {rows.rows.map((r, k) => {
        const line = rows.lines[k] ?? k + 1
        const mark = rows.marks?.[k] ?? null
        const open = (): void =>
          onOpen?.(line === opened ? null : { line, columns: l.cols, cells: r, mark, shares })
        return (
          <tr
            key={line}
            aria-selected={line === opened}
            data-opens={onOpen === undefined ? undefined : ''}
            onClick={onOpen === undefined ? undefined : open}
          >
            <td className="sr-gridline" {...l.at(0)}>
              {line}
            </td>
            {l.gold === null ? null : (
              <td {...l.at(1)}>
                <GoldCell m={mark} />
              </td>
            )}
            {l.cols.map((c, i) => (
              <td key={c} {...l.at(l.of(i))} data-right={l.right(c) ? '' : undefined}>
                <GridCell c={r[i] ?? null} p={l.profileOf(c)} total={l.total} />
              </td>
            ))}
          </tr>
        )
      })}
    </tbody>
  )
}

/**
 * A table as the Sheet drew it: a sticky heading row, a profile row under it describing every
 * row of the file, 32px rows with the line number, the gold column and a key column pinned,
 * and cells drawn by their column's shape. Rows arrive a batch at a time as it scrolls; the
 * grid is its own scroll container, so nothing above it moves.
 */
export function DataGrid({
  take,
  source,
  lens,
  describe,
  gold,
  opened,
  onOpen,
  keyWidth,
  columns = null,
}: DataGridProps) {
  const { rows, error, more } = useRows(take, source, lens?.id ?? '', columns)
  const profiles = useProfiles(take, source)
  const { anchor, tooltip } = useTooltip()
  if (error !== null)
    return <div className="sr-gridnote sr-bad">Could not read the rows: {error}</div>
  if (rows === null) return <div className="sr-gridnote sr-muted">…</div>
  const l = layoutOf(rows, profiles, gold, keyWidth)
  const fixed = l.widths.reduce((a: number, w) => a + px(w), 0)
  const scaled = l.widths.find((w) => typeof w === 'string')
  const goldTip: TipContent | null =
    l.gold === null || gold === null
      ? null
      : { title: 'gold', body: <GoldTip g={l.gold} source={gold} shown={rows.matched} /> }
  return (
    <div
      className="sr-grid"
      onScroll={(e) => {
        const el = e.currentTarget
        if (el.scrollTop + el.clientHeight > el.scrollHeight - NEAR) more()
      }}
    >
      <table style={{ width: scaled === undefined ? fixed : `calc(${fixed}px + ${scaled})` }}>
        <colgroup>
          {l.widths.map((w, i) => (
            <col key={i} style={{ width: w }} />
          ))}
        </colgroup>
        <GridHead l={l} lens={lens} describe={describe} goldTip={goldTip} anchor={anchor} />
        <GridBody l={l} rows={rows} opened={opened} onOpen={onOpen} />
      </table>
      {rows.rows.length === 0 ? (
        <p className="sr-gridnote sr-muted">
          {lens === null ? 'The file holds no rows.' : `No row passes ${lens.name}.`}
        </p>
      ) : null}
      {rows.skipped === 0 ? null : (
        <p className="sr-gridnote sr-warn">
          {n(rows.skipped)} {rows.skipped === 1 ? 'line is' : 'lines are'} not a JSON object, and
          left out.
        </p>
      )}
      {tooltip}
    </div>
  )
}

/** Lines of runs in a code box, each run in its hue. */
export function Coloured({
  lines,
  lang,
}: {
  lines: readonly (readonly SyntaxRun[])[]
  lang: string
}) {
  return (
    <pre className="sr-value" data-lang={lang}>
      {lines.map((line, i) => (
        <span key={i}>
          {line.map((r, j) =>
            r.hue === null ? (
              r.text
            ) : (
              <span key={j} className={`tf-syn-${r.hue}`}>
                {r.text}
              </span>
            ),
          )}
          {'\n'}
        </span>
      ))}
    </pre>
  )
}

/**
 * A long value that is not JSON: in a code box, coloured, when the server reads it as code;
 * as prose otherwise, because a sentence set in a code box reads as code. Drawn as prose until
 * the answer comes, and for good past what the server is asked to colour, so a slow or
 * refused answer never hides the value.
 */
function TextValue({ text }: { text: string }) {
  const [snippet, setSnippet] = useState<Snippet | null>(null)
  useEffect(() => {
    let live = true
    setSnippet(null)
    if (text.length > SNIPPET_MAX) return undefined
    getSnippet(text).then(
      (s) => live && setSnippet(s),
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [text])
  if (snippet === null || snippet.lang === null) return <div className="sr-valuetext">{text}</div>
  return <Coloured lines={snippet.lines} lang={snippet.lang} />
}

/** One value of an opened row, drawn by what it is. */
function Value({ c, share }: { c: Cell; share: boolean }) {
  if (c === null || c === '') return <span className="sr-muted">—</span>
  const nested = nestedOf(c)
  if (Array.isArray(nested) && nested.length === 0) return <span className="sr-muted">none</span>
  if (nested !== undefined) {
    return <Coloured lines={jsonLines(JSON.stringify(nested, null, 2))} lang="json" />
  }
  const v = numberOf(c)
  if (v !== null && share) return <Bar v={v} width={200} />
  if (typeof c === 'boolean') return <span>{c ? 'yes' : 'no'}</span>
  const text = String(c)
  if (text.length > 80 || text.includes('\n')) return <TextValue text={text} />
  return <span className="sr-mono sr-valueline">{typeof c === 'number' ? num(c) : text}</span>
}

/**
 * An opened row as a vertical stack: gold first when the row has a label, then each field
 * with its name, its sentence and its value, a rule before the next, in a panel beside the
 * take tabs until it is closed.
 */
export function RowStack({
  row,
  describe,
  gold,
}: {
  row: OpenedRow
  describe: Readonly<Record<string, string>>
  gold: GoldSource | null
}) {
  const m = row.mark
  return (
    <div className="sr-rowstack">
      {m === null ? null : (
        <Field name={gold?.answer === null || gold === null ? 'gold' : `gold · ${gold.answer}`}>
          <div
            className="sr-goldbox"
            data-agrees={m.agrees === null ? undefined : String(m.agrees)}
          >
            {m.agrees === null ? null : <b>{m.agrees ? '✓ agrees' : '✗ disagrees'}</b>}
            <span className="sr-mono">{accepted(m)}</span>
            <span className="sr-muted">{m.split}</span>
          </div>
          {m.reason === null ? null : <div className="sr-goldreason">{m.reason}</div>}
        </Field>
      )}
      {row.columns.map((c, i) => (
        <Field key={c} name={c} description={entryOf(describe, c)}>
          <Value c={row.cells[i] ?? null} share={row.shares.includes(c)} />
        </Field>
      ))}
    </div>
  )
}

// ── a run's steps ──────────────────────────────────────────────────────────────────

/** An absolute path inside the experiment, as a path from the experiment's folder. */
export function shortPaths(text: string, experiment: string): string {
  const name = experiment.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return text.replaceAll(new RegExp(`(?:file://)?/\\S*?/${name}/`, 'g'), '')
}

function OutcomePill({ s }: { s: Segment }) {
  if (s.outcome === 'ran') return <Pill tone="open">ran</Pill>
  if (s.outcome === 'failed') return <Pill tone="breaking">failed</Pill>
  if (s.outcome === 'not run') return <Pill tone="quiet">not run</Pill>
  if (s.outcome === 'reused') {
    return (
      <Pill tone="measured" title="its table was kept from an earlier run">
        reused{s.made === null ? '' : ` · run ${s.made}`}
      </Pill>
    )
  }
  return null
}

function LogRow({ l, experiment }: { l: LogLine; experiment: string }) {
  return (
    <div className="sr-logline" data-kind={l.kind}>
      <span>{l.n}</span>
      <span data-stream={l.stream}>{l.stream === 'stderr' ? 'err' : 'out'}</span>
      <span>{shortPaths(l.text, experiment)}</span>
    </div>
  )
}

/** The step, in the margin: its place, name and kind, how it went, and its fields. */
function Margin({ s, no, experiment }: { s: Segment; no: number; experiment: string }) {
  if (s.step === null) {
    return (
      <div className="sr-segmargin">
        <div className="sr-segsticky">
          <b>On no step</b>
          <span className="sr-muted">Lines without a step’s prefix.</span>
        </div>
      </div>
    )
  }
  return (
    <div className="sr-segmargin">
      <div className="sr-segsticky">
        <span className="sr-seghead">
          <span className="sr-segno">{no}</span>
          <b className="sr-mono" data-off={s.outcome === 'not run' ? '' : undefined}>
            {s.step}
          </b>
          <span className="sr-muted">{s.kind}</span>
        </span>
        <span>
          <OutcomePill s={s} />
        </span>
        {s.recorded ? (
          <span title="stillroom checked its shape and did not send these calls">
            <Pill tone="measured">recorded</Pill>
          </span>
        ) : null}
        {s.outcome === 'failed' && s.error !== null ? (
          <span className="sr-segerror">{shortPaths(s.error, experiment)}</span>
        ) : null}
        {s.rows === null ? null : (
          <Field name="rows" layout="inline">
            {n(s.rows)}
            {s.of === null ? null : <span className="sr-muted">of {n(s.of)}</span>}
          </Field>
        )}
        {s.errors === null ? null : (
          <Field name="errors" layout="inline">
            <span className={s.errors > 0 ? 'sr-bad' : undefined}>{n(s.errors)}</span>
          </Field>
        )}
        {s.reads.length === 0 ? null : (
          <Field name="reads" layout="inline">
            {s.reads.map((r) => (
              <Tag key={r}>{r}</Tag>
            ))}
          </Field>
        )}
        {s.outcome === 'not run' ? (
          <span className="sr-muted">Not run: a step before it failed.</span>
        ) : null}
      </div>
    </div>
  )
}

/**
 * One step's part of a run: the margin, then its lines, stderr's before stdout's. A call
 * step's lines are never sent; its blocks stand for them on the run that made the call log,
 * and on any other run its margin stands alone. A recorded call log's blocks stand for its
 * script's lines the same way, which are drawn on a run that has no blocks.
 */
export function LogSegment({ s, no, experiment }: { s: Segment; no: number; experiment: string }) {
  const call = s.kind === 'call' || s.calls !== null || s.leftOut
  const lines = s.lines.filter((l) => l.kind !== 'blank')
  let body: ReactNode
  if (s.leftOut) body = <p className="sr-lognone">The call log was left out of this record.</p>
  else if (call) body = s.calls === null ? null : <CallBlocks c={s.calls} recorded={s.recorded} />
  else if (lines.length === 0) {
    body = (
      <div className="sr-lognone">
        {s.outcome === 'not run' ? 'Nothing: the step did not run.' : 'Nothing written.'}
      </div>
    )
  } else {
    body = (
      <div className="sr-loglines">
        {lines.map((l) => (
          <LogRow key={`${l.stream}${l.n}`} l={l} experiment={experiment} />
        ))}
      </div>
    )
  }
  return (
    <section className="sr-segment" data-failed={s.outcome === 'failed' ? '' : undefined}>
      <Margin s={s} no={no} experiment={experiment} />
      <div className="sr-segbody" data-calls={call ? '' : undefined}>
        {body}
      </div>
    </section>
  )
}

// ── a call step's blocks ───────────────────────────────────────────────────────────

interface Block {
  readonly name: string
  readonly pic: ReactNode
  readonly facts: readonly (readonly [string, string])[]
}

const quiet = (text: string): ReactNode => <span className="sr-muted sr-small">{text}</span>

// `ok` is how a recorded MCP read says it answered, having no HTTP status.
const statusHue = (code: string): string =>
  code.startsWith('2') || code === 'ok' ? 'open' : code.startsWith('4') ? 'warn' : 'breaking'

function tokenBlock(name: string, s: Spread): Block {
  return {
    name,
    pic: <Hist bins={s.bins} />,
    facts: [
      ['range', `${n(s.min)}–${n(s.max)}`],
      ['mean', n(Math.round(s.mean))],
      ['total', n(s.total)],
    ],
  }
}

/** A recorded log's calls: none sent here, as the recorded-log round settled it. */
const recordedBlock = (c: CallSummary): Block => ({
  name: 'calls',
  pic: (
    <ShareBar parts={[{ value: c.calls, hue: 'measured', title: `recorded · ${n(c.calls)}` }]} />
  ),
  facts: [
    ['calls', n(c.calls)],
    ['recorded', n(c.calls)],
    ['sent here', '0'],
  ],
})

/** Time per call sent, with how many sent calls have no time, which only a recorded log leaves. */
function msBlock(c: CallSummary, recorded: boolean): Block {
  if (c.ms === null) {
    if (recorded) return { name: 'ms', pic: quiet('not recorded'), facts: [['ms', '—']] }
    return { name: 'ms', pic: quiet('all cached'), facts: [['sent', '0']] }
  }
  const empty: [string, string][] =
    c.msEmpty === 0 ? [] : [['empty', `${n(c.msEmpty)} of ${n(c.calls)}`]]
  return {
    name: 'ms',
    pic: <Hist bins={c.ms.bins} />,
    facts: [['p50', ms(c.ms.p50)], ['p90', ms(c.ms.p90)], ['max', ms(c.ms.max)], ...empty],
  }
}

/**
 * A call step read through its call log rather than its lines: calls over status, retries over
 * time, and tokens in over tokens out when the request file says where a response counts them.
 * Each block has its name, an 18px picture and label / value facts, as the Exhibits profile
 * tip lists them.
 */
export function CallBlocks({ c, recorded }: { c: CallSummary; recorded: boolean }) {
  const sent = c.calls - c.cached
  const codes = entriesByKey(c.status)
  const blocks: Block[] = [
    recorded
      ? recordedBlock(c)
      : {
          name: 'calls',
          pic: (
            <ShareBar
              parts={[
                { value: sent, hue: 'measured', title: `sent · ${n(sent)}` },
                { value: c.cached, hue: 'rule-strong', title: `cached · ${n(c.cached)}` },
              ]}
            />
          ),
          facts: [
            ['calls', n(c.calls)],
            ['sent', n(sent)],
            ['cached', n(c.cached)],
          ],
        },
    {
      name: 'status',
      pic:
        codes.length === 0 ? (
          quiet('no answers')
        ) : (
          <ShareBar
            parts={codes.map(([k, v]) => ({
              value: v,
              hue: statusHue(k),
              title: `${k} · ${n(v)}`,
            }))}
          />
        ),
      facts: [
        ...codes.map(([k, v]): [string, string] => [k, pct(v, c.calls)]),
        ['errors', n(c.errors)],
      ],
    },
    recorded
      ? { name: 'retries', pic: quiet('not sent here'), facts: [['retried', '—']] }
      : {
          name: 'retries',
          pic:
            c.retried === null ? (
              quiet('not recorded')
            ) : (
              <ShareBar
                parts={[
                  {
                    value: c.calls - c.retried.length,
                    hue: 'rule-strong',
                    title: `first try · ${n(c.calls - c.retried.length)}`,
                  },
                  {
                    value: c.retried.length,
                    hue: 'tradeoff',
                    title: `retried · ${n(c.retried.length)}`,
                  },
                ]}
              />
            ),
          facts:
            c.retried === null
              ? [['retried', '—']]
              : c.retried.length === 0
                ? [['retried', '0']]
                : [
                    ['retried', n(c.retried.length)],
                    ['rows', c.retried.join(', ')],
                  ],
        },
    msBlock(c, recorded),
    ...(c.tokensIn === null ? [] : [tokenBlock('tokens in', c.tokensIn)]),
    ...(c.tokensOut === null ? [] : [tokenBlock('tokens out', c.tokensOut)]),
  ]
  return (
    <div
      className="sr-callblocks"
      style={{ gridTemplateColumns: `repeat(${Math.ceil(blocks.length / 2)}, minmax(0, 1fr))` }}
    >
      {blocks.map((b) => (
        <div key={b.name} className="sr-callcell">
          <span className="sr-mono">{b.name}</span>
          <span className="sr-pic">{b.pic}</span>
          <Facts facts={b.facts} />
        </div>
      ))}
    </div>
  )
}
