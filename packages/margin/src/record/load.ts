import fs from 'node:fs'
import path from 'node:path'
import YAML, { LineCounter } from 'yaml'
import type { z } from 'zod'
import {
  GLOSSARY_FILE,
  GlossaryFile,
  GROUP_ID,
  GroupHeader,
  IndexHeader,
  OTHER,
  parseRange,
  type Range,
} from './format.ts'
import type {
  MarginRecord,
  Place,
  PlacedRange,
  RecordGroup,
  RecordPiece,
  RecordTerm,
  Remark,
} from './model.ts'
import { error, type Problem } from './problems.ts'
import { placeIn, type Segment, type YamlSource } from './source.ts'

/*
 * A record is a flat folder: `index.md`, a `<group>.md` for each group its header lists, and
 * `glossary.yaml` when the record defines its terms.
 * The same folder is read from disk while the author's agent writes it, and from a commit's
 * tree once it travels on `refs/margin/<n>`, so the loader reads through `RecordFiles` and
 * knows neither. Every problem is found in one run and names a file and a line.
 */

/** The files of a record folder, wherever it is kept. */
export interface RecordFiles {
  /** The names of the folder's files, without directories. */
  readonly names: () => readonly string[]
  /** A file's text, or null when there is none by that name. */
  readonly read: (name: string) => string | null
}

/** A folder on disk as a record's files. */
export function folderFiles(dir: string): RecordFiles {
  return {
    names: () =>
      fs
        .readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => e.name),
    read: (name) => {
      const file = path.join(dir, name)
      return fs.statSync(file, { throwIfNoEntry: false })?.isFile() === true
        ? fs.readFileSync(file, 'utf8')
        : null
    },
  }
}

export type Loaded =
  | { readonly ok: true; readonly record: MarginRecord }
  | { readonly ok: false; readonly problems: readonly Problem[] }

const INDEX = 'index.md'

export function loadRecord(files: RecordFiles): Loaded {
  const problems: Problem[] = []
  const index = files.read(INDEX)
  if (index === null) {
    return { ok: false, problems: [error(null, `no ${INDEX}: it lists the groups in order`)] }
  }
  const head = split(index, INDEX, problems)
  if (head === null) return { ok: false, problems }
  const parsed = IndexHeader.safeParse(head.raw)
  if (!parsed.success) {
    issues(parsed.error, INDEX, head.src, problems)
    return { ok: false, problems }
  }
  const groups = groupsOf(files, parsed.data.groups, head.src, problems)
  const glossary = glossaryOf(files, problems)
  for (const name of files.names()) {
    if (!name.endsWith('.md') || name === INDEX) continue
    if (!parsed.data.groups.includes(name.slice(0, -3)))
      problems.push(error(at(name, 1), `not listed in the groups of ${INDEX}`))
  }
  if (problems.length > 0) return { ok: false, problems }
  return {
    ok: true,
    record: { title: parsed.data.title ?? null, text: head.body, groups, glossary },
  }
}

function groupsOf(
  files: RecordFiles,
  ids: readonly string[],
  src: YamlSource,
  problems: Problem[],
): RecordGroup[] {
  const out: RecordGroup[] = []
  const seen = new Set<string>()
  for (const [i, id] of ids.entries()) {
    const fail = (message: string): void =>
      void problems.push(error(placeIn(INDEX, src, ['groups', i]), message))
    const refused = idProblem(id, seen)
    seen.add(id)
    const text = refused === null ? files.read(`${id}.md`) : null
    if (refused !== null) fail(refused)
    else if (text === null) fail(`no ${id}.md beside ${INDEX}`)
    else {
      const group = groupOf(id, text, problems)
      if (group !== null) out.push(group)
    }
  }
  return out
}

/** Why `id` cannot name a group, or null when it can. */
function idProblem(id: string, seen: ReadonlySet<string>): string | null {
  if (!GROUP_ID.test(id))
    return `"${id}" cannot be a group's id: lower case letters, digits and dashes`
  if (id === OTHER)
    return `\`${OTHER}\` is the group of the lines no group names; call this group something else`
  return seen.has(id) ? `"${id}" is listed twice` : null
}

function groupOf(id: string, text: string, problems: Problem[]): RecordGroup | null {
  const file = `${id}.md`
  const head = split(text, file, problems)
  if (head === null) return null
  const parsed = GroupHeader.safeParse(head.raw)
  if (!parsed.success) {
    issues(parsed.error, file, head.src, problems)
    return null
  }
  const h = parsed.data
  const ranges = new Ranges(file, head.src, problems)
  const pieces: RecordPiece[] = h.pieces.map((p, i) => ({
    path: p.path,
    reason: p.reason,
    ranges: p.lines === undefined ? null : ranges.list(p.lines, ['pieces', i, 'lines']),
    at: placeIn(file, head.src, ['pieces', i]),
  }))
  const remark =
    (key: 'notes' | 'concerns') =>
    (r: { path: string; text: string }, i: number, written: string | number): Remark[] => {
      const field = key === 'notes' ? 'lines' : 'line'
      const range = ranges.one(written, [key, i, field])
      if (range === null) return []
      if (key === 'concerns' && range.from !== range.to) {
        problems.push(error(placeIn(file, head.src, [key, i, field]), 'a concern names one line'))
        return []
      }
      return [{ path: r.path, range, text: r.text, at: placeIn(file, head.src, [key, i]) }]
    }
  const notes = (h.notes ?? []).flatMap((n, i) => remark('notes')(n, i, n.lines))
  const concerns = (h.concerns ?? []).flatMap((c, i) => remark('concerns')(c, i, c.line))
  return { id, title: h.title, text: head.body, pieces, notes, concerns, file }
}

/** `glossary.yaml`'s entries, each word placed; none when there is no file or it is wrong. */
function glossaryOf(files: RecordFiles, problems: Problem[]): RecordTerm[] {
  const text = files.read(GLOSSARY_FILE)
  if (text === null) return []
  const yaml = parseYaml(text.replace(/\r\n?/g, '\n'), 0, GLOSSARY_FILE, problems)
  if (yaml === null) return []
  const parsed = GlossaryFile.safeParse(yaml.raw)
  if (!parsed.success) {
    issues(parsed.error, GLOSSARY_FILE, yaml.src, problems)
    return []
  }
  return parsed.data.map((e, i) => ({
    term: e.term,
    aliases: e.aliases ?? [],
    definition: e.definition,
    at: [
      placeIn(GLOSSARY_FILE, yaml.src, [i, 'term']),
      ...(e.aliases ?? []).map((_, k) => placeIn(GLOSSARY_FILE, yaml.src, [i, 'aliases', k])),
    ],
  }))
}

/** Ranges as written, parsed, each bad one a problem at its own line. */
class Ranges {
  private readonly file: string
  private readonly src: YamlSource
  private readonly problems: Problem[]

  constructor(file: string, src: YamlSource, problems: Problem[]) {
    this.file = file
    this.src = src
    this.problems = problems
  }

  one(written: string | number, at: readonly Segment[]): Range | null {
    const range = parseRange(written)
    if (typeof range !== 'string') return range
    this.problems.push(error(placeIn(this.file, this.src, at), range))
    return null
  }

  list(written: readonly (string | number)[], at: readonly Segment[]): PlacedRange[] {
    return written.flatMap((w, i) => {
      const range = this.one(w, [...at, i])
      return range === null ? [] : [{ range, at: placeIn(this.file, this.src, [...at, i]) }]
    })
  }
}

/** A file's header parsed, and its body, or null with the problem said. */
function split(
  text: string,
  file: string,
  problems: Problem[],
): { src: YamlSource; raw: unknown; body: string } | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  if (!/^---[ \t]*$/.test(lines[0] ?? '')) {
    problems.push(
      error(at(file, 1), 'the file opens with its header: a `---` line, its fields, `---`'),
    )
    return null
  }
  const end = lines.findIndex((l, i) => i > 0 && /^(---|\.\.\.)[ \t]*$/.test(l))
  if (end < 0) {
    problems.push(error(at(file, 1), 'the header is never closed: end it with a `---` line'))
    return null
  }
  const yaml = parseYaml(lines.slice(1, end).join('\n'), 1, file, problems)
  if (yaml === null) return null
  const body = lines
    .slice(end + 1)
    .join('\n')
    .trim()
  return { ...yaml, body }
}

/** YAML whose first line is the file's line `offset + 1`, or null with the problem said. */
function parseYaml(
  text: string,
  offset: number,
  file: string,
  problems: Problem[],
): { src: YamlSource; raw: unknown } | null {
  const counter = new LineCounter()
  const doc = YAML.parseDocument(text, { lineCounter: counter })
  const [first] = doc.errors
  if (first !== undefined) {
    const line = (first.linePos?.[0].line ?? 1) + offset
    const message = (first.message.split('\n')[0] ?? '').replace(/ at line \d+, column \d+:?$/, '')
    problems.push(error(at(file, line), `not YAML: ${message}`))
    return null
  }
  return { src: { doc, lines: counter, offset }, raw: doc.toJS() }
}

const at = (file: string, line: number): Place => ({ file, line, path: '' })

/** zod's issues as problems at their lines; an unknown key is named as a field of its own. */
function issues(err: z.ZodError, file: string, src: YamlSource, problems: Problem[]): void {
  for (const issue of err.issues) {
    const where = issue.path.filter((p): p is Segment => typeof p !== 'symbol')
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys)
        problems.push(error(placeIn(file, src, [...where, key]), 'not a field here'))
      continue
    }
    problems.push(error(placeIn(file, src, where), issue.message))
  }
}
