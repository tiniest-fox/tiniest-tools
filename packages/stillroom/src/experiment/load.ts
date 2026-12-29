import fs from 'node:fs'
import path from 'node:path'
import { messageOf } from '@tiniestfox/kit/errors'
import { wordsOf } from '@tiniestfox/kit/glossary'
import type { Diagnostic } from '@tiniestfox/kit/report'
import type { z } from 'zod'
import { filesIn, formatOf, pathIn, type Listed } from '../exhibit/files.ts'
import {
  experimentFile,
  FILES,
  KEPT,
  filesFile,
  glossaryFile,
  goldFile,
  lensFile,
  noteLine,
  stageFile,
  runFile,
  runKindOf,
  takeFile,
  type RunFile,
} from './format.ts'
import { asOfText, markOf, type RunRecord, type Stamp } from './asof.ts'
import { cardsFile, cardsOf, emptyBands, stampsOf, type CardSpec, type CardsOf } from './cards.ts'
import { hashFile } from './hash.ts'
import { isAbsent, leftOutSays, readArchiveState } from './leftout.ts'
import { readMethod } from './method.ts'
import type {
  ExhibitFile,
  ExperimentView,
  Findings,
  GoldJoin,
  Lens,
  Measure,
  Note,
  StageView,
  Run,
  RunKind,
  Stale,
  TakeFile,
  TakeView,
  TermView,
  TextMark,
} from './model.ts'
import { exhibitOf, readPipeline, type Pipeline } from './pipeline.ts'
import { foldersIn } from './place.ts'
import { parseYaml, yamlProblem } from './yaml.ts'

/*
 * Reads one experiment folder into what the page draws, and every problem found on the way.
 * It never stops at a problem: the page and `check` both want everything that can be read,
 * and a broken lens file should not hide the take's notes beside it. `open` calls this on every
 * request, so it reads only the small files — never an exhibit's or an input's rows. The
 * lines a range in `files.yaml` draws are read here, because they are drawn from the file as
 * it is now. The one
 * large read is a pipeline input's hash, to say whether it changed since the take read it;
 * it is kept while the file's time and size are unchanged, so a page reload does not repeat it.
 */

export interface Loaded {
  readonly view: ExperimentView
  readonly problems: readonly Diagnostic[]
  /**
   * The cards of each take's `overview.yaml`, by `<stage>/<take>`, and of `results.yaml`, as
   * the server draws them; each text card's mark is worked out here, the numbers there.
   */
  readonly cards: {
    readonly overviews: ReadonlyMap<string, readonly CardSpec[]>
    readonly results: readonly CardSpec[] | null
  }
}

type CardEntries = z.infer<typeof cardsFile>['cards']

/** A pipeline take's pipeline and its latest run's record, for the pass that finds stale reads. */
interface Piped {
  readonly pipeline: Pipeline
  readonly latest: { readonly n: number; readonly file: RunFile } | undefined
}

class Reader {
  readonly problems: Diagnostic[] = []
  readonly piped = new Map<string, Piped>()
  /** Each take's runs as `as-of` compares them, by `<stage>/<take>`. */
  readonly runs = new Map<string, RunRecord[]>()
  /** Each take's `overview.yaml` as read, by `<stage>/<take>`, until every take is known. */
  readonly overviews = new Map<string, CardEntries>()
  /** Files the record this copy came from went without, by path in the experiment. */
  readonly absent: readonly Listed[]
  readonly dir: string
  readonly name: string

  constructor(dir: string, name: string) {
    this.dir = dir
    this.name = name
    this.absent = this.leftOut()
  }

  leftOut(): Listed[] {
    try {
      return readArchiveState(this.dir)
        .leftOut.filter((one) => isAbsent(this.dir, one))
        .map(({ path: name, size }) => ({ name, size, format: formatOf(name) }))
    } catch (err) {
      this.say('error', this.where(), messageOf(err))
      return []
    }
  }

  /** The absent files under a folder, by their paths there. */
  absentUnder(...rel: string[]): Listed[] {
    const under = `${rel.join('/')}/`
    return this.absent.flatMap((f) =>
      f.name.startsWith(under) ? [{ ...f, name: f.name.slice(under.length) }] : [],
    )
  }

  /** Where a file is, as a diagnostic names it: from `.experiments/`. */
  where(...rel: string[]): string {
    return [this.name, ...rel].join('/')
  }

  say(level: Diagnostic['level'], where: string | null, message: string): void {
    this.problems.push({ level, where, message })
  }

  text(...rel: string[]): string | null {
    const file = path.join(this.dir, ...rel)
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
  }

  /** A file through its schema; `null` when it is absent or fails, the failure said. */
  read<S extends z.ZodType>(schema: S, rel: string[], json = false): z.infer<S> | null {
    const raw = this.text(...rel)
    if (raw === null) return null
    const where = this.where(...rel)
    const value = json ? parsedJson(raw) : parseYaml(raw)
    if (!value.ok) {
      this.say('error', where, yamlProblem(value))
      return null
    }
    const result = schema.safeParse(value.value)
    if (result.success) return result.data
    for (const issue of result.error.issues) {
      const at = issue.path.length === 0 ? '' : `${issue.path.join('.')}: `
      this.say('error', where, `${at}${issue.message}`)
    }
    return null
  }
}

function parsedJson(raw: string): ReturnType<typeof parseYaml> {
  try {
    return { ok: true, value: JSON.parse(raw) }
  } catch (err) {
    return {
      ok: false,
      line: null,
      col: null,
      message: err instanceof Error ? err.message : 'unreadable',
    }
  }
}

export function loadExperiment(dir: string, name: string): Loaded {
  const r = new Reader(dir, name)
  const file = r.read(experimentFile, [FILES.experiment])
  if (file === null && r.text(FILES.experiment) === null) {
    r.say('error', r.where(FILES.experiment), 'missing: an experiment needs a title and its stages')
  }
  const listed = file?.stages ?? []
  for (const folder of foldersIn(dir)) {
    if (!listed.includes(folder)) {
      r.say(
        'warning',
        r.where(folder),
        `not in ${FILES.experiment}'s stages, so the page leaves it out`,
      )
    }
  }
  const stages = staleReads(
    r,
    listed.map((id) => stageOf(r, id)),
  )
  const glossary = glossaryOf(r)
  checkReads(r, stages)
  const placed = checkJoins(r, checkFrom(r, stages))
  checkMeasures(r, placed)
  const overviews = new Map(
    [...r.overviews].map(([take, entries]): [string, CardSpec[]] => {
      const [stage = '', id = ''] = take.split('/')
      return [take, cardsIn(r, placed, entries, { stage, take: id })]
    }),
  )
  const results = r.read(cardsFile, [FILES.results])
  const cards = {
    overviews,
    results: results === null ? null : cardsIn(r, placed, results.cards, null),
  }
  const view: ExperimentView = {
    name,
    title: file?.title ?? name,
    asked: file?.asked ?? null,
    aim: r.text(FILES.aim),
    stages: placed,
    results: r.text(FILES.results) !== null,
    glossary,
    problems: r.problems.length,
  }
  return { view, problems: r.problems, cards }
}

/** A take's latest run as a stamp, or the take alone before it has run. */
function stampOf(r: Reader, take: string): Stamp {
  return { take, run: r.runs.get(take)?.at(-1)?.n ?? null }
}

/** What a stage's findings and Results follow: each stage's kept take, as stamps. */
function keptStamps(r: Reader, stages: readonly StageView[]): Stamp[] {
  return stages.flatMap((p) => (p.kept === null ? [] : [stampOf(r, `${p.id}/${p.kept}`)]))
}

/** A piece of the agent's text: where it is, and what it follows. */
interface Text {
  readonly where: string
  /** The key it is under, as `check` names it: `findings`, `cards.2`. */
  readonly at: string
  readonly asOf: readonly string[] | null
  /** The stamps it would carry if it were written now. */
  readonly now: readonly Stamp[]
  readonly follows: 'take' | 'kept'
  /** Whether `check` prints the stamp as a list, as Results' is. */
  readonly list: boolean
}

/**
 * Text's mark, with `check`'s line on it when it is not current: the stamp to paste, and for
 * outdated text what overtook it.
 */
function marked(r: Reader, t: Text): TextMark {
  const mark = markOf(t.asOf, t.now, (take) => r.runs.get(take) ?? [], t.follows)
  const paste = `as-of: ${asOfText(t.now, t.list)}`
  if (mark.state === 'unconfirmed') {
    r.say(
      'warning',
      t.where,
      `${t.at}: no as-of, so nothing marks it once a run overtakes it; when it says what is true now, write ${paste}`,
    )
  } else if (mark.state === 'outdated') {
    r.say(
      'warning',
      t.where,
      `${t.at}: outdated, ${mark.why ?? ''}: confirm or rewrite it, then write ${paste}`,
    )
  }
  return mark
}

/**
 * A stage's findings or unknowns, marked against its kept take, whose runs are read by now: a
 * stage's takes are read before the stage is.
 */
function findingsOf(
  r: Reader,
  stage: string,
  kept: string | null,
  file: z.infer<typeof stageFile>['findings'],
  at: 'findings' | 'unknowns',
): Findings | null {
  if (file === undefined) return null
  const mark = marked(r, {
    where: r.where(stage, FILES.stage),
    at,
    asOf: stampsOf(file['as-of']),
    now: kept === null ? [] : [stampOf(r, `${stage}/${kept}`)],
    follows: 'kept',
    list: false,
  })
  return { items: file.items, mark }
}

/**
 * A file's cards, each name a take's part and each text card marked: an overview's against
 * its take's runs, Results' against every stage's kept take. A band of narrow cards that
 * leaves a column empty is said too; on Results, each stage's findings follow the last card.
 */
function cardsIn(
  r: Reader,
  stages: readonly StageView[],
  entries: CardEntries,
  own: CardsOf,
): CardSpec[] {
  const where = own === null ? r.where(FILES.results) : r.where(own.stage, own.take, FILES.overview)
  const now = own === null ? keptStamps(r, stages) : [stampOf(r, `${own.stage}/${own.take}`)]
  const { cards, problems } = cardsOf(entries, new Set(stages.map((p) => p.id)), own, (asOf, at) =>
    marked(r, {
      where,
      at,
      asOf,
      now,
      follows: own === null ? 'kept' : 'take',
      list: own === null,
    }),
  )
  for (const p of problems) r.say('error', where, p)
  const after =
    own === null ? stages.filter((p) => p.findings !== null || p.unknowns !== null).length : 0
  for (const band of emptyBands(
    cards.map((c) => c.wide),
    after,
  ))
    r.say('warning', where, band)
  return cards
}

function stageOf(r: Reader, id: string): StageView {
  if (!fs.existsSync(path.join(r.dir, id))) {
    r.say('note', r.where(id), 'listed as a stage and has no folder yet')
  } else if (r.text(id, FILES.stage) === null) {
    r.say('error', r.where(id, FILES.stage), 'missing: a stage needs a title')
  }
  const file = r.read(stageFile, [id, FILES.stage])
  const takes = baselines(
    foldersIn(path.join(r.dir, id))
      .map((take) => takeOf(r, id, take))
      .toSorted(
        (a, b) => (a.created ?? '').localeCompare(b.created ?? '') || a.id.localeCompare(b.id),
      ),
  )
  const kept = file?.kept ?? null
  const keptTake = takes.find((t) => t.id === kept)
  if (kept !== null && keptTake === undefined) {
    r.say('error', r.where(id, FILES.stage), `kept: no take "${kept}" in this stage`)
  }
  // What a later stage builds on has to be every row: a trial's or a labelled run's tables
  // are a cut of them, and a later stage reading one would build on a sample unawares.
  if (keptTake?.kind === 'trial' || keptTake?.kind === 'labelled') {
    r.say(
      'error',
      r.where(id, FILES.stage),
      `kept: ${kept}'s latest run is ${keptTake.kind}; the kept take runs in full, so run it without --${keptTake.kind} once the person agrees`,
    )
  }
  return {
    id,
    title: file?.title ?? id,
    purpose: file?.purpose ?? null,
    kept,
    noneKeptBecause: file?.['none-kept-because'] ?? null,
    findings: findingsOf(r, id, kept, file?.findings, 'findings'),
    unknowns: findingsOf(r, id, kept, file?.unknowns, 'unknowns'),
    takes,
  }
}

/**
 * Each take's baseline before the experiment's other stages are read: the take before it in
 * the stage. `checkFrom` puts `from` in its place once every take is known.
 */
function baselines(takes: TakeView[]): TakeView[] {
  return takes.map((t, i) => ({ ...t, baseline: takes[i - 1]?.path ?? null }))
}

function takeOf(r: Reader, stage: string, id: string): TakeView {
  const rel = [stage, id]
  if (r.text(...rel, FILES.take) === null) {
    r.say('warning', r.where(...rel), `has no ${FILES.take}; \`stillroom take\` writes one`)
  }
  const file = r.read(takeFile, [...rel, FILES.take])
  const recorded = runsOf(r, rel)
  const runs = recorded.map((x) => x.run)
  keptAndCards(r, stage, id, recorded)
  const read = readPipeline(path.join(r.dir, ...rel))
  for (const p of read?.problems ?? []) r.say('error', r.where(...rel, FILES.pipeline), p)
  const pipeline = read?.pipeline ?? null
  if (read !== null) {
    const written = {
      reads: file?.reads,
      scope: file?.scope,
      'scope-note': file?.['scope-note'],
    }
    for (const [key, value] of Object.entries(written)) {
      if (value === undefined) continue
      r.say(
        'error',
        r.where(...rel, FILES.take),
        `${key}: a take with a ${FILES.pipeline} has it worked out from the pipeline; remove it`,
      )
    }
  }
  const last = recorded.at(-1)
  if (pipeline !== null) {
    r.piped.set(`${stage}/${id}`, {
      pipeline,
      latest: last === undefined ? undefined : { n: last.run.n, file: last.file },
    })
  }
  wordsOfTake(r, rel, file, runs.length > 0)
  if (last !== undefined && last.run.finished === null) {
    r.say(
      'note',
      r.where(...rel, FILES.runs, String(last.run.n)),
      'no finish recorded: killed, or still running',
    )
  }
  const lenses = lensesOf(r, rel)
  const { exhibits, files } = describedOf(r, rel, pipeline, Object.keys(lenses), runs.length > 0)
  const gold = r.read(goldFile, [...rel, FILES.gold])
  if (runs.length > 0) {
    const filed = (exhibit: string): boolean => exhibits.some((e) => e.name === exhibit)
    for (const exhibit of Object.keys(lenses).filter((e) => !filed(e))) {
      r.say(
        'warning',
        r.where(...rel, FILES.lenses),
        `${exhibit}: the latest run filed no such exhibit`,
      )
    }
    const named = [gold?.files ?? [], ...Object.keys(gold?.joins ?? {})].flat()
    for (const exhibit of named.filter((e) => !filed(e))) {
      r.say(
        'warning',
        r.where(...rel, FILES.gold),
        `${exhibit}: the latest run filed no such exhibit`,
      )
    }
  }
  return {
    id,
    stage,
    path: `${stage}/${id}`,
    created: file?.created ?? null,
    from: file?.from ?? null,
    baseline: null,
    // A take from before pipelines says its own scope; its runs, from before run kinds, say none.
    kind: (pipeline === null ? file?.scope : undefined) ?? last?.run.kind ?? null,
    cut: (pipeline === null ? file?.['scope-note'] : undefined) ?? last?.run.cut ?? null,
    reads: pipeline === null ? (file?.reads ?? []) : readsOf(pipeline),
    stale: [],
    intent: file?.intent ?? null,
    verdict: file?.verdict ?? null,
    notes: notesOf(r, rel),
    measure: measureOf(file?.measure),
    runs,
    exhibits,
    lenses,
    files,
    gold:
      gold?.files === undefined || gold.key === undefined
        ? null
        : { files: gold.files, key: gold.key, positive: gold.positive ?? [] },
    joins: Object.fromEntries(
      Object.entries(gold?.joins ?? {}).map(([exhibit, j]): [string, GoldJoin] => [
        exhibit,
        { gold: j.gold, answer: j.answer ?? null, leftOut: false },
      ]),
    ),
    leftOut: r.absentUnder(...rel).map((f) => f.name),
    overview: r.text(...rel, FILES.overview) !== null,
  }
}

/**
 * What the cards need of a take, kept until every take is read: its runs, for `as-of`, and its
 * `overview.yaml`. A take named `kept` is refused, since a card's `<stage>/kept` means another.
 */
function keptAndCards(
  r: Reader,
  stage: string,
  id: string,
  recorded: readonly { run: Run; file: RunFile }[],
): void {
  if (id === KEPT) {
    r.say(
      'error',
      r.where(stage, id),
      `${KEPT} is reserved: an overview or Results card writes ${stage}/${KEPT} for the stage's kept take; rename the take`,
    )
  }
  r.runs.set(`${stage}/${id}`, recorded.map(recordOf))
  const overview = r.read(cardsFile, [stage, id, FILES.overview])
  if (overview !== null) r.overviews.set(`${stage}/${id}`, overview.cards)
}

/** A run as `as-of` compares it: how it ended, and the hash of each exhibit it left. */
function recordOf({ run, file }: { run: Run; file: RunFile }): RunRecord {
  const ended = run.finished === null ? 'unfinished' : run.exit === 0 ? 'ok' : 'failed'
  if (file.steps === undefined) return { n: run.n, ended, outputs: null }
  const outputs = new Map<string, string>()
  for (const s of file.steps) {
    if (s.output !== null) outputs.set(exhibitOf(s.writes), s.output)
  }
  return { n: run.n, ended, outputs }
}

/** The take's exhibits and own files, with what its `files.yaml` says about each. */
function describedOf(
  r: Reader,
  rel: readonly string[],
  pipeline: Pipeline | null,
  lensed: readonly string[],
  ran: boolean,
): { exhibits: ExhibitFile[]; files: TakeFile[] } {
  const absent = r.absentUnder(...rel, FILES.exhibits)
  const listed = ordered([...filesIn(path.join(r.dir, ...rel, FILES.exhibits)), ...absent], lensed)
  const method = readMethod(
    path.join(r.dir, ...rel),
    pipeline,
    r.read(filesFile, [...rel, FILES.files]) ?? {},
    listed.map((e) => e.name),
    { ran, absent: r.absentUnder(...rel) },
  )
  for (const p of method.problems) {
    r.say(p.level, r.where(...rel, FILES.files), `${p.key}: ${p.message}`)
  }
  const steps = pipeline?.steps.map((s) => exhibitOf(s.writes)) ?? []
  const exhibits = listed.map(
    (e): ExhibitFile => ({
      name: e.name,
      size: e.size,
      format: e.format,
      leftOut: absent.includes(e),
      step: steps.includes(e.name) ? steps.indexOf(e.name) + 1 : null,
      note: method.exhibits[e.name]?.note ?? null,
      columns: method.exhibits[e.name]?.columns ?? {},
    }),
  )
  return { exhibits, files: [...method.files] }
}

/** What the take says of itself: what it is for, what its run showed, and a retired note. */
function wordsOfTake(
  r: Reader,
  rel: readonly string[],
  file: z.infer<typeof takeFile> | null,
  ran: boolean,
): void {
  if (file !== null && file.intent === undefined) {
    r.say(
      'warning',
      r.where(...rel, FILES.take),
      'intent: say what this take tries, compared with the take it came from, in a sentence',
    )
  }
  if (file !== null && ran && file.verdict === undefined) {
    r.say(
      'warning',
      r.where(...rel, FILES.take),
      'verdict: it has run; say how it compares with the take it came from and the kept take',
    )
  }
  if (r.text(...rel, FILES.retiredHow) !== null) {
    r.say(
      'error',
      r.where(...rel, FILES.retiredHow),
      `retired: the page no longer reads it. Move each snippet's file and ranges into ${FILES.files}, keyed by the file, with the prose about a file as its note; drop the outline and pseudocode, and delete ${FILES.retiredHow}`,
    )
  }
  if (r.text(...rel, FILES.retiredInputNotes) !== null) {
    r.say(
      'error',
      r.where(...rel, FILES.retiredInputNotes),
      `retired: the page no longer reads it. Move each line into ${FILES.files} as the note of inputs/<file>, and delete ${FILES.retiredInputNotes}`,
    )
  }
  if (r.text(...rel, FILES.retiredNotes) !== null) {
    r.say(
      'error',
      r.where(...rel, FILES.retiredNotes),
      `retired: notes are appended with \`stillroom note\` now, so each one keeps when it was added. Add its contents as one note, then delete ${FILES.retiredNotes}`,
    )
  }
  if (r.text(...rel, FILES.retiredNote) !== null) {
    r.say(
      'warning',
      r.where(...rel, FILES.retiredNote),
      `retired: the page no longer reads it. Put its first line in ${FILES.take}'s intent and verdict, and add the rest as a note with \`stillroom note\`, then delete ${FILES.retiredNote}`,
    )
  }
}

/**
 * `notes.jsonl`, a note a line. A line that does not read is said and skipped, so one bad
 * line hides none of the rest; one dated before the line above it says the file was edited
 * rather than appended to, which is the one thing a note's time is there to rule out.
 */
function notesOf(r: Reader, rel: string[]): Note[] {
  const raw = r.text(...rel, FILES.notes)
  if (raw === null) return []
  const where = r.where(...rel, FILES.notes)
  const notes: Note[] = []
  raw.split('\n').forEach((line, i) => {
    if (line.trim() === '') return
    const parsed = parsedJson(line)
    const note = parsed.ok ? noteLine.safeParse(parsed.value) : null
    if (note === null || !note.success) {
      const why = note === null ? 'not JSON' : (note.error.issues[0]?.message ?? 'not a note')
      r.say('error', where, `line ${i + 1}: ${why}; add notes with stillroom note`)
      return
    }
    const last = notes.at(-1)
    if (last !== undefined && Date.parse(note.data.at) < Date.parse(last.at)) {
      r.say(
        'error',
        where,
        `line ${i + 1}: earlier than the note above it; notes are only appended`,
      )
    }
    notes.push(note.data)
  })
  return notes
}

// Out of takeOf, which both its pipeline checks and these fields would otherwise push past
// the length its lint allows.
function measureOf(m: z.infer<typeof takeFile>['measure']): Measure | null {
  return m === undefined ? null : { label: m.label, kind: m.kind, value: m.value, of: m.of ?? null }
}

/** Exhibits a lens names first, in `lenses.yaml`'s order: the answer before the call log. */
function ordered(files: Listed[], first: readonly string[]): Listed[] {
  const at = (name: string): number => {
    const i = first.indexOf(name)
    return i === -1 ? first.length : i
  }
  return files.toSorted((a, b) => at(a.name) - at(b.name) || a.name.localeCompare(b.name))
}

function runsOf(r: Reader, rel: string[]): { run: Run; file: RunFile }[] {
  const runs = foldersIn(path.join(r.dir, ...rel, FILES.runs))
    .filter((n) => /^\d+$/.test(n))
    .map(Number)
    .toSorted((a, b) => a - b)
  return runs.flatMap((n) => {
    const file = r.read(runFile, [...rel, FILES.runs, String(n), FILES.run], true)
    if (file === null) return []
    const run: Run = {
      n,
      command: file.command,
      kind: runKindOf(file),
      cut: cutOf(file),
      commit: file.commit,
      started: file.started,
      finished: file.finished ?? null,
      exit: file.exit ?? null,
      signal: file.signal ?? null,
    }
    return [{ run, file }]
  })
}

/** The takes a pipeline reads from, once each, in the order its inputs name them. */
function readsOf(pipeline: Pipeline): string[] {
  const takes = pipeline.inputs.flatMap((i) => (i.source.kind === 'take' ? [i.source.take] : []))
  return [...new Set(takes)]
}

const count = (n: number): string => n.toLocaleString('en-US')

/**
 * How many rows the run's cut kept of how many, from each entry that says how many it read:
 * the table a trial or labelled run cut, or a sample step of a run from before run kinds,
 * which names the table it sampled among its inputs.
 */
function cutOf(file: RunFile): string | null {
  const parts = (file.steps ?? []).flatMap((s) => {
    if (s.of === undefined || s.rows === null) return []
    const table = s.kind === 'sample' ? (Object.keys(s.inputs)[0] ?? s.writes) : s.writes
    return [`${count(s.rows + (s.errors ?? 0))} of ${count(s.of)} rows of ${table}`]
  })
  return parts.length === 0 ? null : parts.join('; ')
}

/**
 * Every pipeline input that may be out of date: one from a take its stage no longer marks as
 * the kept take, one whose contents are not what the latest run read, or one from a take
 * whose latest run was not full, so that its tables hold only some of the rows. Drawn on the
 * page, and said by `check` — the first only of a kept take; nothing is re-run. A stage
 * with no kept take marks nothing as behind.
 */
function staleReads(r: Reader, stages: StageView[]): StageView[] {
  const keptTakes = new Map(stages.map((p) => [p.id, p.kept]))
  const kinds = new Map(stages.flatMap((p) => p.takes.map((t) => [t.path, t.kind])))
  return stages.map((p) => ({
    ...p,
    takes: p.takes.map((t) => {
      const piped = r.piped.get(t.path)
      return piped === undefined ? t : { ...t, stale: staleOf(r, t, piped, keptTakes, kinds) }
    }),
  }))
}

function staleOf(
  r: Reader,
  take: TakeView,
  piped: Piped,
  keptTakes: ReadonlyMap<string, string | null>,
  kinds: ReadonlyMap<string, RunKind | null>,
): Stale[] {
  const where = r.where(take.stage, take.id, FILES.pipeline)
  const stale: Stale[] = []
  for (const input of piped.pipeline.inputs) {
    const { source } = input
    const full =
      source.kind === 'local'
        ? pathIn(path.join(r.dir, take.stage, take.id, FILES.inputs), source.file)
        : pathIn(r.dir, `${source.take}/${FILES.exhibits}/${source.exhibit}`)
    if (full === null || !fs.existsSync(full)) {
      const at =
        source.kind === 'local'
          ? `${take.path}/${FILES.inputs}/${source.file}`
          : `${source.take}/${FILES.exhibits}/${source.exhibit}`
      if (r.absent.some((f) => f.name === at)) {
        r.say('note', where, `inputs.${input.name}: ${leftOutSays(input.written)}`)
      } else if (source.kind === 'local' || fs.existsSync(path.join(r.dir, source.take))) {
        r.say('warning', where, `inputs.${input.name}: there is no ${input.written}`)
      }
      continue
    }
    const said = (why: Stale['why'], says: string): void => {
      // A read of an outtake is a problem only in a kept take, which is what a later stage
      // builds on: an outtake itself, such as a comparison, may read another outtake on
      // purpose. The page still marks the read wherever it is.
      if (why !== 'outtake' || keptTakes.get(take.stage) === take.id) {
        r.say('warning', where, says)
      }
      if (source.kind === 'take') stale.push({ read: source.take, input: input.name, why, says })
    }
    if (source.kind === 'take') {
      const [stage = '', id = ''] = source.take.split('/')
      const kept = keptTakes.get(stage) ?? null
      if (kept !== null && kept !== id) {
        said(
          'outtake',
          `inputs.${input.name}: reads ${source.take}, an outtake: ${stage}'s kept take is ${kept}`,
        )
      }
      const kind = kinds.get(source.take)
      if (kind === 'trial' || kind === 'labelled') {
        said(
          'not full',
          `inputs.${input.name}: reads ${source.take}, whose latest run is ${kind}, so its tables hold only some of the rows`,
        )
      }
    }
    const was = piped.latest?.file.inputs?.[input.name]
    if (was !== undefined && was.path === input.written && was.hash !== hashFile(full)) {
      said(
        'changed',
        `inputs.${input.name}: ${input.written} changed after run ${piped.latest?.n ?? '?'} read it`,
      )
    }
  }
  return stale
}

function lensesOf(r: Reader, rel: string[]): Record<string, Lens[]> {
  const file = r.read(lensFile, [...rel, FILES.lenses]) ?? {}
  const out: Record<string, Lens[]> = {}
  for (const [exhibit, lenses] of Object.entries(file)) {
    const ids = new Set<string>()
    for (const lens of lenses) {
      if (ids.has(lens.id))
        r.say('error', r.where(...rel, FILES.lenses), `${exhibit}: two lenses are "${lens.id}"`)
      ids.add(lens.id)
    }
    out[exhibit] = lenses.map((l) => ({
      id: l.id,
      name: l.name,
      description: l.description ?? null,
      question: l.question ?? null,
      where: (l.where ?? []).map((w) => ({
        col: w.col,
        op: w.op,
        value: w.value ?? null,
      })),
      sort: l.sort === undefined ? null : { col: l.sort.col, dir: l.sort.dir ?? 'asc' },
      columns: l.columns ?? null,
    }))
  }
  return out
}

function glossaryOf(r: Reader): TermView[] {
  const file = r.read(glossaryFile, [FILES.glossary]) ?? []
  const owner = new Map<string, string>()
  for (const entry of file) {
    for (const word of wordsOf(entry)) {
      const key = word.toLowerCase()
      const first = owner.get(key)
      if (first !== undefined && first !== entry.term) {
        r.say(
          'error',
          r.where(FILES.glossary),
          `"${word}" is claimed by "${first}" and "${entry.term}"`,
        )
      }
      owner.set(key, entry.term)
    }
  }
  return file.map((t) => ({
    term: t.term,
    aliases: t.aliases ?? [],
    definition: t.definition,
    not: t.not ?? null,
  }))
}

/** Every `reads` names a take that is there. */
function checkReads(r: Reader, stages: readonly StageView[]): void {
  const known = new Set(stages.flatMap((p) => p.takes.map((t) => t.path)))
  for (const take of stages.flatMap((p) => p.takes)) {
    for (const read of take.reads) {
      if (!known.has(read)) {
        r.say(
          'error',
          r.where(take.stage, take.id, FILES.take),
          `reads: no take "${read}" (write <stage>/<take>)`,
        )
      }
    }
  }
}

/**
 * Every `from` names a take that is there, and becomes the take's baseline. A take whose `from`
 * names none keeps the take before it in its stage.
 */
function checkFrom(r: Reader, stages: readonly StageView[]): StageView[] {
  const known = new Set(stages.flatMap((p) => p.takes.map((t) => t.path)))
  return stages.map((p) => ({
    ...p,
    takes: p.takes.map((t) => {
      if (t.from === null) return t
      if (known.has(t.from)) return { ...t, baseline: t.from }
      r.say('warning', r.where(t.stage, t.id, FILES.take), `from: no take "${t.from}"`)
      return t
    }),
  }))
}

/** Every join names a take that files a gold set, and says when that set was left out. */
function checkJoins(r: Reader, stages: readonly StageView[]): StageView[] {
  const takes = stages.flatMap((p) => p.takes)
  for (const take of takes) {
    for (const [exhibit, join] of Object.entries(take.joins)) {
      const gold = takes.find((t) => t.path === join.gold)
      if (gold?.gold === null || gold === undefined) {
        r.say(
          'warning',
          r.where(take.stage, take.id, FILES.gold),
          gold === undefined
            ? `${exhibit}: no take "${join.gold}", so its rows are not joined to gold`
            : `${exhibit}: ${join.gold} files no gold set (its ${FILES.gold} has no files and key)`,
        )
      }
    }
  }
  const isLeftOut = (join: GoldJoin): boolean => {
    const gold = takes.find((t) => t.path === join.gold)
    return gold?.exhibits.some((e) => e.leftOut && e.name === gold.gold?.files) ?? false
  }
  return stages.map((p) => ({
    ...p,
    takes: p.takes.map((t) => ({
      ...t,
      joins: Object.fromEntries(
        Object.entries(t.joins).map(([exhibit, join]) => [
          exhibit,
          { ...join, leftOut: isLeftOut(join) },
        ]),
      ),
    })),
  }))
}

/**
 * The takes of one stage measure the same thing. A warning rather than an error: a stage
 * may change what it counts on purpose, but the Bench draws its takes' cards side by side and
 * marks each against the kept take, where "6 flagged" beside "53 labels" reads as a comparison.
 */
function checkMeasures(r: Reader, stages: readonly StageView[]): void {
  for (const p of stages) {
    const kinds = new Map<string, string[]>()
    for (const t of p.takes) {
      if (t.measure === null) continue
      const kind = `"${t.measure.label}" (${t.measure.kind})`
      kinds.set(kind, [...(kinds.get(kind) ?? []), t.id])
    }
    if (kinds.size < 2) continue
    const each = [...kinds].map(([kind, ids]) => `${kind} in ${ids.join(', ')}`).join('; ')
    r.say(
      'warning',
      r.where(p.id),
      `its takes measure different things: ${each}; give them one label and kind`,
    )
  }
}
