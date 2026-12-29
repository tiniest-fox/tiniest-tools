import { ChipStrip, type ChipItem } from '@tiniestfox/kit/ui/chips'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { TabStrip, type TabItem } from '@tiniestfox/kit/ui/tabs'
import { useEffect, useState } from 'react'
import type { Counts, ExhibitFile, Lens, TakeView } from '../experiment/model.ts'
import { getCounts } from './api.ts'
import { byStep, entryOf, sizeOf } from './lookups.ts'
import {
  DataGrid,
  GoldLeftOut,
  LeftOut,
  n,
  NoteBar,
  RowStack,
  type GoldSource,
  type OpenedRow,
} from './parts.tsx'
import type { ExhibitAt } from './route.ts'

/*
 * Exhibits, as the Sheet settled it:
 * one exhibit at a time as a full-width grid, the take's other exhibits as sheet tabs, its
 * lenses as View chips with exact counts, every column's profile under its heading, and gold
 * as a column of its own. The agent's `files.yaml` note on the open exhibit sits above the
 * grid in the same bar Method draws above a file. An opened row shows in a panel beside the
 * table; the Bench owns which row is open, so leaving the tab closes it.
 */

/** A row opened on an exhibit. */
export interface ExhibitRow {
  readonly exhibit: string
  readonly row: OpenedRow
}

/** Where an exhibit's gold labels come from: its own, when it is the gold set, or the join's. */
export function goldOf(take: TakeView, exhibit: string): GoldSource | null {
  if (take.gold?.files === exhibit) return { from: take.path, answer: null, leftOut: false }
  const join = entryOf(take.joins, exhibit)
  return join === undefined ? null : { from: join.gold, answer: join.answer, leftOut: join.leftOut }
}

/**
 * What the tab opens on: the exhibit with gold, else one with a lens, else the last; one that
 * was left out of this copy only when every one was.
 */
function firstOf(take: TakeView, all: readonly ExhibitFile[]): ExhibitFile | undefined {
  const here = all.filter((e) => !e.leftOut)
  const tables = here.length === 0 ? all : here
  return (
    tables.find((e) => goldOf(take, e.name) !== null) ??
    tables.find((e) => (entryOf(take.lenses, e.name) ?? []).length > 0) ??
    tables.at(-1)
  )
}

function useCounts(take: string): Counts | null {
  const [counts, setCounts] = useState<Counts | null>(null)
  useEffect(() => {
    let live = true
    setCounts(null)
    // Counts only label the tabs and chips; without them each reads as its name.
    getCounts(take).then(
      (c) => live && setCounts(c),
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [take])
  return counts
}

/** A sheet tab: the step that writes the exhibit, its name, and its rows once counted. */
function sheetOf(e: ExhibitFile, counts: Counts | null): TabItem {
  const rows = counts === null ? undefined : entryOf(counts, e.name)?.rows
  const item: TabItem = {
    id: e.name,
    mono: true,
    label: (
      <>
        {e.step === null ? null : <span className="sr-sheetstep">{e.step}</span>}
        {e.name}
      </>
    ),
    title: e.step === null ? e.name : `step ${e.step} writes ${e.name}`,
  }
  return rows === undefined ? item : { ...item, count: n(rows) }
}

/** A lens's chip: its name, its count once counted, and the person's words as its title. */
function lensChipOf(l: Lens, counted: Counted | undefined): ChipItem {
  const count = counted === undefined ? undefined : entryOf(counted.lenses, l.id)
  const title = l.question === null ? l.description : `“${l.question}”`
  const chip: ChipItem = { id: l.id, label: l.name, icon: 'sliders' }
  return {
    ...chip,
    ...(count === undefined ? {} : { count: n(count) }),
    ...(title === null ? {} : { title }),
  }
}

type Counted = NonNullable<ReturnType<typeof entryOf<Counts[string]>>>

function NoTable({ take, others }: { take: TakeView; others: readonly ExhibitFile[] }) {
  return (
    <div className="sr-tabempty">
      {take.runs.length === 0
        ? 'This take has not run, so it has filed nothing yet.'
        : 'This take filed no table. What it found is in its verdict, its notes and its log.'}
      {others.length > 0 ? (
        <span>
          Other files:{' '}
          {others
            .map(
              (e) => `${e.name} (${e.leftOut ? 'left out of this record, ' : ''}${sizeOf(e.size)})`,
            )
            .join(' · ')}
        </span>
      ) : null}
    </div>
  )
}

export function ExhibitsTab({
  take,
  initial,
  opened,
  onOpen,
}: {
  take: TakeView
  /** The exhibit and lens to open on, as a card's link names them; `null` for the default. */
  initial: ExhibitAt | null
  opened: ExhibitRow | null
  onOpen: (row: ExhibitRow | null) => void
}) {
  const tables = byStep(take.exhibits.filter((e) => e.format !== null))
  const others = take.exhibits.filter((e) => e.format === null)
  const [picked, setPicked] = useState<string | null>(initial?.name ?? null)
  const [lensId, setLensId] = useState<string | null>(initial?.lens ?? null)
  const counts = useCounts(take.path)
  const exhibit = tables.find((e) => e.name === picked) ?? firstOf(take, tables)
  if (exhibit === undefined) return <NoTable take={take} others={others} />
  const lenses = entryOf(take.lenses, exhibit.name) ?? []
  const lens = lenses.find((l) => l.id === lensId) ?? null
  const counted = counts === null ? undefined : entryOf(counts, exhibit.name)
  const all: ChipItem = { id: '', label: 'All rows' }
  const gold = goldOf(take, exhibit.name)
  return (
    <div className="sr-tabcol">
      <TabStrip
        label="Exhibits"
        className="sr-sheets"
        selected={exhibit.name}
        onSelect={(name) => {
          setPicked(name)
          setLensId(null)
          onOpen(null)
        }}
        items={tables.map((e) => sheetOf(e, counts))}
      />
      <ChipStrip
        label="View"
        selected={lens?.id ?? ''}
        onSelect={(id) => {
          setLensId(id === '' ? null : id)
          onOpen(null)
        }}
        items={[
          counted === undefined ? all : { ...all, count: n(counted.rows) },
          ...lenses.map((l) => lensChipOf(l, counted)),
        ]}
        end={
          others.length === 0 ? undefined : (
            <span className="sr-muted sr-small" title="Files that are not tables">
              also filed:{' '}
              {others.map((e) => (e.leftOut ? `${e.name} (left out)` : e.name)).join(', ')}
            </span>
          )
        }
      />
      {/* The opened row sits beside the table, under the tabs and chips that choose it. */}
      <div className="sr-sheetbody">
        <div className="sr-tabcol">
          {exhibit.note === null ? null : <NoteBar note={exhibit.note} />}
          {exhibit.leftOut ? (
            <LeftOut name={exhibit.name} size={exhibit.size} />
          ) : (
            <>
              <GoldLeftOut gold={gold} />
              <DataGrid
                key={`${take.path}/${exhibit.name}/${lens?.id ?? ''}`}
                take={take.path}
                source={{ exhibit: exhibit.name }}
                lens={lens}
                describe={exhibit.columns}
                gold={gold}
                opened={opened?.exhibit === exhibit.name ? opened.row.line : null}
                onOpen={(row) => onOpen(row === null ? null : { exhibit: exhibit.name, row })}
              />
            </>
          )}
        </div>
        {opened?.exhibit === exhibit.name ? (
          <OpenedRowSide take={take} opened={opened} onClose={() => onOpen(null)} />
        ) : null}
      </div>
    </div>
  )
}

/** An opened row, in a panel beside the table: headed by its line and file, and closed away. */
function OpenedRowSide({
  take,
  opened,
  onClose,
}: {
  take: TakeView
  opened: ExhibitRow
  onClose: () => void
}) {
  const exhibit = take.exhibits.find((e) => e.name === opened.exhibit)
  return (
    <aside className="sr-rowside" aria-label={`Line ${opened.row.line}`}>
      <div className="sr-rowsidetitle">
        <b className="sr-mono">line {opened.row.line}</b>
        <span className="sr-muted">· {opened.exhibit}</span>
        <button type="button" className="sr-btn sr-fold" title="Close the row" onClick={onClose}>
          <Icon name="close" size={15} />
        </button>
      </div>
      <RowStack
        row={opened.row}
        describe={exhibit?.columns ?? {}}
        gold={goldOf(take, opened.exhibit)}
      />
    </aside>
  )
}
