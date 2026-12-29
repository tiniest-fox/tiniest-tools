import { messageOf } from '@tiniestfox/kit/errors'
import { ChipStrip, Delta, type ChipItem } from '@tiniestfox/kit/ui/chips'
import { CodeLine, CodeView, GapRow } from '@tiniestfox/kit/ui/code'
import { Icon } from '@tiniestfox/kit/ui/icons'
import { SYNTAX_HUES, type Runs } from '@tiniestfox/kit/ui/syntax'
import { TabStrip, type TabItem } from '@tiniestfox/kit/ui/tabs'
import { useEffect, useState, type ReactNode } from 'react'
import type {
  Changes,
  DiffLine,
  FileDiff,
  HighlightedFile,
  Since,
  Stale,
  SyntaxRun,
  TakeFile,
  TakeView,
} from '../experiment/model.ts'
import { getChanges, getDiff, getFile } from './api.ts'
import { entryOf, sizeOf } from './lookups.ts'
import { Fences, Prose } from './marks.tsx'
import { DataGrid, LeftOut, NoteBar } from './parts.tsx'
import { hasPseudo, PseudoView } from './pseudo.tsx'
import { hrefOf } from './route.ts'

/*
 * Method, as the Method round settled it:
 * every file the take holds, one at a time, in the order the pipeline reads them. A file the
 * agent drew ranges of reads by those ranges, with what each says in a margin and the rest
 * folded into rows that open; any other file reads whole, as the Inputs round settled it: CSV and JSONL in the grid,
 * markdown rendered, JSON foldable. Above the file, a View picks the file as filed or its
 * diff since another take; a dot on a tab marks a file that changed since the take it came
 * from. A file whose ranges carry pseudo reads by its pseudo, with a switch to its source
 * (`pseudo.tsx`); pseudo is drawn nowhere else in Method, and never without the lines it
 * stands for beside it.
 */

const MARGIN = 200
const CONTEXT = 2

/** The small badge before a file's name: its format, as a person calls it. */
function badgeOf(path: string): string {
  const ext = path.split('/').at(-1)?.split('.').at(-1)?.toLowerCase() ?? ''
  if (ext === 'mjs' || ext === 'cjs') return 'JS'
  if (ext === 'yml') return 'YAML'
  return ext === '' ? 'TXT' : ext.toUpperCase()
}

const isMarkdown = (path: string): boolean => /\.(md|markdown)$/i.test(path)
const isJson = (path: string): boolean => /\.json$/i.test(path)

/** A line's `{text, hue}` runs as the kit's code view takes them. */
const runsOf = (line: readonly SyntaxRun[]): Runs =>
  line.flatMap((r) => [r.text.length, SYNTAX_HUES.findIndex((h) => h === r.hue) + 1])

interface Loaded {
  readonly lines: readonly string[]
  readonly syntax: readonly Runs[]
  readonly cut: number | null
  readonly fences: HighlightedFile['fences']
}

/** A text file of the take, as lines and their runs; `null` while it loads. */
function useFile(take: string, file: TakeFile): { loaded: Loaded | null; error: string | null } {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { path, text } = file
  useEffect(() => {
    let live = true
    setLoaded(null)
    setError(null)
    if (!text) return undefined
    getFile(take, path).then(
      (f: HighlightedFile) =>
        live &&
        setLoaded({
          lines: f.lines.map((l) => l.map((r) => r.text).join('')),
          syntax: f.lines.map(runsOf),
          cut: f.cut,
          fences: f.fences,
        }),
      (e: unknown) => live && setError(messageOf(e)),
    )
    return () => {
      live = false
    }
  }, [take, path, text])
  return { loaded, error }
}

function useChanges(take: string): Changes | null {
  const [changes, setChanges] = useState<Changes | null>(null)
  useEffect(() => {
    let live = true
    setChanges(null)
    // Without them the tab reads as filed, with no View and no dots.
    getChanges(take).then(
      (c) => live && setChanges(c),
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [take])
  return changes
}

/** What the file view opens on: `pipeline.yaml`, else the first file. */
const firstOf = (take: TakeView): string =>
  take.files.find((f) => f.path === 'pipeline.yaml')?.path ?? take.files.at(0)?.path ?? ''

/** How a chip names another take: by its id in this stage, by its path in another. */
const nameOf = (take: TakeView, other: string): string =>
  other.startsWith(`${take.stage}/`) ? other.slice(take.stage.length + 1) : other

/** A file's tab: its format, its path, and a dot when it changed since the take's baseline. */
function fileTabOf(take: TakeView, f: TakeFile, baseline: Since | undefined): TabItem {
  const tab: TabItem = { id: f.path, label: f.path, mono: true, badge: badgeOf(f.path) }
  const status = baseline === undefined ? 'same' : entryOf(baseline.files, f.path)?.status
  const changed = baseline !== undefined && status !== 'same' && status !== 'left out'
  return {
    ...tab,
    ...(changed ? { dot: `changed since ${nameOf(take, baseline.take)}` } : {}),
    ...(f.kind === 'input' && f.readBy.length > 0
      ? { title: `read by ${f.readBy.join(', ')}` }
      : {}),
  }
}

/** A Since chip: the other take, and the open file's lines added and removed since it. */
function sinceChipOf(take: TakeView, s: Since, path: string, baseline: string | null): ChipItem {
  const c = entryOf(s.files, path)
  const chip: ChipItem = {
    id: s.take,
    label: `Since ${nameOf(take, s.take)}`,
    title: s.take === baseline ? `${s.take}: the take this one came from` : s.take,
  }
  return c === undefined || c.status === 'left out'
    ? chip
    : { ...chip, count: <Delta add={c.added} del={c.removed} /> }
}

export function MethodTab({
  take,
  kept,
}: {
  take: TakeView
  /** Every stage's kept take, `<stage>/<take>`, so a read of one says so. */
  kept: ReadonlySet<string>
}) {
  const [picked, setPicked] = useState<string | null>(null)
  const [since, setSince] = useState<string | null>(null)
  const [md, setMd] = useState<'rendered' | 'source'>('rendered')
  const [code, setCode] = useState<CodeReading>('pseudo')
  const changes = useChanges(take.path)
  const file = take.files.find((f) => f.path === (picked ?? firstOf(take)))
  if (file === undefined) {
    return <div className="sr-tabempty">This take holds no files of its own.</div>
  }
  const baseline = changes?.since.find((s) => s.take === changes.baseline)
  const chosen = changes?.since.find((s) => s.take === since) ?? null
  return (
    <div className="sr-tabcol">
      <TabStrip
        label="Files"
        className="sr-filetabs"
        selected={file.path}
        onSelect={setPicked}
        items={take.files.map((f) => fileTabOf(take, f, baseline))}
      />
      {changes === null || changes.since.length === 0 ? null : (
        <ChipStrip
          label="View"
          selected={chosen?.take ?? ''}
          onSelect={(id) => setSince(id === '' ? null : id)}
          items={[
            { id: '', label: 'As filed' },
            ...changes.since.map((s) => sinceChipOf(take, s, file.path, changes.baseline)),
          ]}
        />
      )}
      <FileBody
        key={`${take.path}/${file.path}/${chosen?.take ?? ''}`}
        take={take}
        kept={kept}
        file={file}
        since={chosen?.take ?? null}
        md={md}
        onMd={setMd}
        code={code}
        onCode={setCode}
      />
    </div>
  )
}

/**
 * How a file whose ranges carry pseudo is read: by its pseudo, which it opens on as a
 * markdown file opens rendered, the reading the agent wrote for the person, or by its source.
 * Kept across files, as the markdown switch is.
 */
type CodeReading = 'pseudo' | 'source'

/** Two or more ways to read a file, as a switch of their names. */
function Switch<T extends string>({
  label,
  ways,
  on,
  onPick,
}: {
  label: string
  ways: readonly T[]
  on: T
  onPick: (way: T) => void
}) {
  return (
    <span className="sr-switch" role="group" aria-label={label}>
      {ways.map((w) => (
        <button key={w} type="button" aria-pressed={on === w} onClick={() => onPick(w)}>
          {w}
        </button>
      ))}
    </span>
  )
}

/**
 * A file's note bar, with its markdown or pseudo switch or, on an input, its size and a copy
 * button.
 */
function FileNote({
  file,
  text,
  md,
  onMd,
  code,
  onCode,
}: {
  file: TakeFile
  text: string | null
  md: 'rendered' | 'source'
  onMd: (m: 'rendered' | 'source') => void
  code: CodeReading
  onCode: (c: CodeReading) => void
}) {
  const markdown = isMarkdown(file.path)
  const input = file.kind === 'input'
  const pseudo = hasPseudo(file)
  if (file.note === null && !markdown && !input && !pseudo) return null
  return (
    <NoteBar note={file.note}>
      {markdown ? (
        <Switch label="Markdown" ways={['rendered', 'source']} on={md} onPick={onMd} />
      ) : null}
      {pseudo ? (
        <Switch label="Read" ways={['pseudo', 'source']} on={code} onPick={onCode} />
      ) : null}
      {input ? (
        <>
          <span className="sr-mono sr-faint">{sizeOf(file.size)}</span>
          {text === null ? null : (
            <button
              type="button"
              className="sr-btn sr-fold"
              title="Copy the file"
              onClick={() => void navigator.clipboard.writeText(text)}
            >
              <Icon name="copy" size={13} />
            </button>
          )}
        </>
      ) : null}
    </NoteBar>
  )
}

/** Said in place of a file with no lines to draw. */
function Undrawn({ file }: { file: TakeFile }) {
  if (file.leftOut) return <LeftOut name={file.path} size={file.size} />
  return (
    <div className="sr-filenote">
      {file.path} is not text ({sizeOf(file.size)}), so it is not drawn.
    </div>
  )
}

function FileBody({
  take,
  kept,
  file,
  since,
  md,
  onMd,
  code,
  onCode,
}: {
  take: TakeView
  kept: ReadonlySet<string>
  file: TakeFile
  since: string | null
  md: 'rendered' | 'source'
  onMd: (m: 'rendered' | 'source') => void
  code: CodeReading
  onCode: (c: CodeReading) => void
}) {
  const { loaded, error } = useFile(take.path, file)
  const text = loaded === null ? null : `${loaded.lines.join('\n')}\n`
  let body: ReactNode
  if (!file.text) {
    body = <Undrawn file={file} />
  } else if (error !== null) {
    body = (
      <div className="sr-filenote sr-bad">
        Could not read {file.path}: {error}
      </div>
    )
  } else if (since !== null) {
    body = <SinceView take={take} file={file} since={since} loaded={loaded} />
  } else if (file.kind === 'input' && file.format !== null && file.ranges.length === 0) {
    return (
      <>
        <FileNote file={file} text={text} md={md} onMd={onMd} code={code} onCode={onCode} />
        <DataGrid
          take={take.path}
          source={{ input: file.path.slice(file.path.indexOf('/') + 1) }}
          lens={null}
          describe={{}}
          gold={null}
          opened={null}
        />
      </>
    )
  } else if (loaded === null) {
    body = <div className="sr-filenote sr-muted">…</div>
  } else if (hasPseudo(file) && code === 'pseudo') {
    body = <PseudoView file={file} syntax={loaded.syntax} />
  } else if (file.ranges.length > 0) {
    body = (
      <CodeView
        lines={loaded.lines}
        syntax={loaded.syntax}
        ranges={file.ranges.map((r) => ({ from: r.from, to: r.to, says: r.says ?? undefined }))}
        margin={MARGIN}
        context={CONTEXT}
      />
    )
  } else if (isMarkdown(file.path) && md === 'rendered') {
    body = (
      <div className="sr-mdfile">
        <Fences runs={loaded.fences}>
          <Prose text={text ?? ''} />
        </Fences>
      </div>
    )
  } else {
    const marks = file.path === PIPELINE ? inputMarks(take, loaded.lines, kept) : null
    body = (
      <CodeView
        lines={loaded.lines}
        syntax={loaded.syntax}
        {...(isJson(file.path) ? { folds: true } : {})}
        {...(marks === null ? {} : { after: (n: number) => marks.get(n) })}
      />
    )
  }
  return (
    <>
      {since === null ? (
        <FileNote file={file} text={text} md={md} onMd={onMd} code={code} onCode={onCode} />
      ) : null}
      <div className="sr-filebody">
        {body}
        {loaded?.cut === null || loaded === null || since !== null ? null : (
          <div className="sr-filenote sr-muted">
            The last {sizeOf(loaded.cut)} of {file.path} are not shown.
          </div>
        )}
      </div>
    </>
  )
}

const PIPELINE = 'pipeline.yaml'

/**
 * On each line of `pipeline.yaml`'s `inputs:` that reads another take, a link to that take,
 * and why the read may be out of date where it may: what the pipeline reads is said once, in
 * the file, rather than again in a list beside it. Read from the lines as written, because
 * the page has the file's text, not its parse; a line it cannot read gets no mark.
 */
/** What a stale read's mark calls it: `changed` reads as the input being out of date. */
const WHY_WORDS: Record<Stale['why'], string> = {
  outtake: 'outtake',
  changed: 'outdated',
  'not full': 'not full',
}

function inputMarks(
  take: TakeView,
  lines: readonly string[],
  kept: ReadonlySet<string>,
): Map<number, ReactNode> {
  const marks = new Map<number, ReactNode>()
  let inInputs = false
  lines.forEach((line, i) => {
    if (/^\S/.test(line)) inInputs = /^inputs:\s*$/.test(line)
    const m = inInputs ? /^\s+([\w-]+):\s*["']?([\w-]+\/[\w-]+)\//.exec(line) : null
    if (m === null) return
    // Both groups always match when the line does.
    const [, input = '', read = ''] = m
    if (!take.reads.includes(read)) return
    const stale = take.stale.filter((st) => st.input === input)
    // Every read says what it is, so every one has words to click: a read of a stage that
    // keeps nothing yet is an outtake too, but not a stale one.
    const words =
      stale.length > 0
        ? [...new Set(stale.map((st) => WHY_WORDS[st.why]))].join(' · ')
        : kept.has(read)
          ? 'kept take'
          : 'outtake'
    marks.set(
      i + 1,
      <a
        className={stale.length === 0 ? 'sr-inputmark' : 'sr-inputmark sr-warn'}
        href={hrefOf({ screen: 'bench', take: read, stage: null })}
        title={stale.length === 0 ? `Open ${read}` : stale.map((st) => st.says).join('\n')}
      >
        {words}
        <span aria-hidden="true">→</span>
      </a>,
    )
  })
  return marks
}

/** What a comparison with no lines to show comes to, or `null` when it has some. */
function undiffedSays({ status, hunks }: FileDiff, other: string): string | null {
  if (status === 'same') return `= Unchanged since ${other}.`
  if (status === 'left out') return `Left out of ${other} in this record, so nothing to compare.`
  if (status === 'added') return `Not in ${other}: new in this take.`
  if (hunks.length > 0) return null
  return `Changed since ${other}; it is not text, so there are no lines to show.`
}

/** A unified diff, removed lines before added, with the unchanged runs between hunks folded. */
function SinceView({
  take,
  file,
  since,
  loaded,
}: {
  take: TakeView
  file: TakeFile
  since: string
  loaded: Loaded | null
}) {
  const [diff, setDiff] = useState<FileDiff | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set())
  useEffect(() => {
    let live = true
    getDiff(take.path, since, file.path).then(
      (d) => live && setDiff(d),
      (e: unknown) => live && setError(messageOf(e)),
    )
    return () => {
      live = false
    }
  }, [take.path, since, file.path])
  const other = nameOf(take, since)
  if (error !== null)
    return (
      <div className="sr-filenote sr-bad">
        Could not diff {file.path}: {error}
      </div>
    )
  if (diff === null) return <div className="sr-filenote sr-muted">…</div>
  const undiffed = undiffedSays(diff, other)
  if (undiffed !== null) return <div className="sr-filenote">{undiffed}</div>
  const syntax = loaded?.syntax
  const lines = loaded?.lines ?? []
  const rows: ReactNode[] = []
  // The next line of each side not yet drawn: a gap runs from there to the next hunk.
  let old = 1
  let now = 1
  const gap = (count: number, key: string): void => {
    if (count <= 0) return
    const from = now
    const shift = old - now
    if (open.has(from) && lines.length >= from + count - 1) {
      for (let k = 0; k < count; k++) {
        const at = from + k
        rows.push(
          <CodeLine
            key={`${key}-${at}`}
            n={at}
            was={at + shift}
            sign="same"
            text={lines[at - 1] ?? ''}
            runs={syntax?.[at - 1]}
          />,
        )
      }
    } else {
      rows.push(
        <GapRow
          key={key}
          hidden={count}
          label={`${count} unchanged ${count === 1 ? 'line' : 'lines'}`}
          onOpen={() => setOpen(new Set([...open, from]))}
        />,
      )
    }
  }
  diff.hunks.forEach((h, i) => {
    const firstOld = h.find((l) => l.old !== null)?.old ?? null
    const firstNew = h.find((l) => l.new !== null)?.new ?? null
    const count = firstOld !== null ? firstOld - old : firstNew !== null ? firstNew - now : 0
    gap(count, `gap-${i}`)
    old += count
    now += count
    for (const l of h)
      rows.push(
        <DiffRow
          key={`${i}-${l.kind}-${l.old ?? ''}-${l.new ?? ''}`}
          l={l}
          runs={l.new === null ? undefined : syntax?.[l.new - 1]}
        />,
      )
    old = Math.max(old, ...h.flatMap((l) => (l.old === null ? [] : [l.old + 1])))
    now = Math.max(now, ...h.flatMap((l) => (l.new === null ? [] : [l.new + 1])))
  })
  if (loaded !== null) gap(lines.length - now + 1, 'gap-end')
  return (
    <div className="tf-code sr-diff" data-wrap="true">
      {rows}
    </div>
  )
}

function DiffRow({ l, runs }: { l: DiffLine; runs: Runs | undefined }) {
  return (
    <CodeLine
      n={l.new}
      was={l.old}
      sign={l.kind}
      text={l.text}
      runs={l.kind === 'del' ? undefined : runs}
      tone={l.kind === 'same' ? undefined : l.kind}
    />
  )
}
