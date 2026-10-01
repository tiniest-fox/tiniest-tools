import fs from 'node:fs'
import path from 'node:path'
import { wordsOf } from '@tiniestfox/kit/glossary'
import type { Diagnostic } from '@tiniestfox/kit/report'
import { parse as parseYaml } from 'yaml'
import type { z } from 'zod'
import { exhibitsIn } from '../exhibit/files.ts'
import {
  experimentFile,
  FILES,
  glossaryFile,
  lensFile,
  phaseFile,
  runFile,
  takeFile,
} from './format.ts'
import type { ExperimentView, Lens, PhaseView, Run, TakeView, TermView } from './model.ts'
import { foldersIn } from './place.ts'

/*
 * Reads one experiment folder into what the page draws, and every problem found on the way.
 * It never stops at a problem: the page and `check` both want everything that can be read,
 * and a broken lens file should not hide the take note beside it. `open` calls this on every
 * request, so it reads only the small files — never an exhibit's rows.
 */

export interface Loaded {
  readonly view: ExperimentView
  readonly problems: readonly Diagnostic[]
}

class Reader {
  readonly problems: Diagnostic[] = []
  readonly dir: string
  readonly name: string

  constructor(dir: string, name: string) {
    this.dir = dir
    this.name = name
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
    let value: unknown
    try {
      value = json ? JSON.parse(raw) : parseYaml(raw)
    } catch (err) {
      this.say(
        'error',
        where,
        err instanceof Error ? (err.message.split('\n')[0] ?? '') : 'unreadable',
      )
      return null
    }
    const result = schema.safeParse(value)
    if (result.success) return result.data
    for (const issue of result.error.issues) {
      const at = issue.path.length === 0 ? '' : `${issue.path.join('.')}: `
      this.say('error', where, `${at}${issue.message}`)
    }
    return null
  }
}

export function loadExperiment(dir: string, name: string): Loaded {
  const r = new Reader(dir, name)
  const file = r.read(experimentFile, [FILES.experiment])
  if (file === null && r.text(FILES.experiment) === null) {
    r.say('error', r.where(FILES.experiment), 'missing: an experiment needs a title and its phases')
  }
  const listed = file?.phases ?? []
  for (const folder of foldersIn(dir)) {
    if (!listed.includes(folder)) {
      r.say(
        'warning',
        r.where(folder),
        `not in ${FILES.experiment}'s phases, so the page leaves it out`,
      )
    }
  }
  const phases = listed.map((id) => phaseOf(r, id))
  const glossary = glossaryOf(r)
  checkReads(r, phases)
  const view: ExperimentView = {
    name,
    title: file?.title ?? name,
    asked: file?.asked ?? null,
    aim: r.text(FILES.aim),
    phases,
    glossary,
    problems: r.problems.length,
  }
  return { view, problems: r.problems }
}

function phaseOf(r: Reader, id: string): PhaseView {
  if (!fs.existsSync(path.join(r.dir, id))) {
    r.say('note', r.where(id), 'listed as a phase and has no folder yet')
  } else if (r.text(id, FILES.phase) === null) {
    r.say('error', r.where(id, FILES.phase), 'missing: a phase needs a title')
  }
  const file = r.read(phaseFile, [id, FILES.phase])
  const takes = foldersIn(path.join(r.dir, id))
    .map((take) => takeOf(r, id, take))
    .toSorted(
      (a, b) => (a.created ?? '').localeCompare(b.created ?? '') || a.id.localeCompare(b.id),
    )
  const record = file?.record ?? null
  if (record !== null && !takes.some((t) => t.id === record)) {
    r.say('error', r.where(id, FILES.phase), `record: no take "${record}" in this phase`)
  }
  return {
    id,
    title: file?.title ?? id,
    purpose: file?.purpose ?? null,
    record,
    noRecordBecause: file?.['no-record-because'] ?? null,
    takes,
  }
}

function takeOf(r: Reader, phase: string, id: string): TakeView {
  const rel = [phase, id]
  if (r.text(...rel, FILES.take) === null) {
    r.say('warning', r.where(...rel), `has no ${FILES.take}; \`stillroom take\` writes one`)
  }
  const file = r.read(takeFile, [...rel, FILES.take])
  const runs = runsOf(r, rel)
  const note = r.text(...rel, FILES.note)
  if (runs.length > 0 && note === null) {
    r.say(
      'warning',
      r.where(...rel),
      `has run and has no ${FILES.note}: write what it was for and what happened`,
    )
  }
  const last = runs.at(-1)
  if (last !== undefined && last.finished === null) {
    r.say(
      'note',
      r.where(...rel, FILES.runs, String(last.n)),
      'no finish recorded: killed, or still running',
    )
  }
  const exhibits = exhibitsIn(path.join(r.dir, ...rel, FILES.exhibits))
  const lenses = lensesOf(r, rel)
  if (runs.length > 0) {
    for (const exhibit of Object.keys(lenses)) {
      if (!exhibits.some((e) => e.name === exhibit)) {
        r.say(
          'warning',
          r.where(...rel, FILES.lenses),
          `${exhibit}: the latest run filed no such exhibit`,
        )
      }
    }
  }
  return {
    id,
    phase,
    path: `${phase}/${id}`,
    label: file?.label ?? id,
    created: file?.created ?? null,
    scope: file?.scope ?? 'full',
    scopeNote: file?.['scope-note'] ?? null,
    reads: file?.reads ?? [],
    note,
    runs,
    exhibits,
    lenses,
  }
}

function runsOf(r: Reader, rel: string[]): Run[] {
  const runs = foldersIn(path.join(r.dir, ...rel, FILES.runs))
    .filter((n) => /^\d+$/.test(n))
    .map(Number)
    .toSorted((a, b) => a - b)
  return runs.flatMap((n) => {
    const file = r.read(runFile, [...rel, FILES.runs, String(n), FILES.run], true)
    if (file === null) return []
    return [
      {
        n,
        command: file.command,
        commit: file.commit,
        dirty: file.dirty,
        started: file.started,
        finished: file.finished ?? null,
        exit: file.exit ?? null,
        signal: file.signal ?? null,
      },
    ]
  })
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
      where: (l.where ?? []).map((w) => ({ col: w.col, op: w.op, value: w.value ?? null })),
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
function checkReads(r: Reader, phases: readonly PhaseView[]): void {
  const known = new Set(phases.flatMap((p) => p.takes.map((t) => t.path)))
  for (const take of phases.flatMap((p) => p.takes)) {
    for (const read of take.reads) {
      if (!known.has(read)) {
        r.say(
          'error',
          r.where(take.phase, take.id, FILES.take),
          `reads: no take "${read}" (write <phase>/<take>)`,
        )
      }
    }
  }
}
