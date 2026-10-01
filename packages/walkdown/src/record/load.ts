import { isObject } from '@tiniestfox/kit/json'
import fs from 'node:fs'
import path from 'node:path'
import YAML, { LineCounter } from 'yaml'
import type { z } from 'zod'
import { splitBody } from '@tiniestfox/kit/fences'
import type { DataTable } from './csv.ts'
import { parseCsv } from './csv.ts'
import { GLOSSARY_FILE } from './glossary.ts'
import type { Place, Problem } from './problems.ts'
import { error } from './problems.ts'
import type {
  Block,
  Claim,
  ClaimHeader,
  Figure,
  GlossaryEntry,
  Payload,
  RecordHeader,
  Section,
  WalkTable,
} from './schema.ts'
import {
  ClaimHeader as ClaimHeaderSchema,
  FIGURE_TYPES,
  Figure as FigureSchema,
  GlossaryFile,
  PayloadFile,
  RECORD_ONLY,
  RecordHeader as RecordHeaderSchema,
  Walkdown as Schema,
  WalkTableFile,
} from './schema.ts'
import type { Walkdown } from './schema.ts'
import type {
  BlockSource,
  ClaimSource,
  PayloadSources,
  Segment,
  Sources,
  YamlSource,
} from './source.ts'
import { placeIn } from './source.ts'

/*
 * A record is a folder of claim files. The folder's `index.md` is the central claim and
 * the folder's name its id. A claim with no supporting claims is `<id>.md`; one with them
 * is a folder `<id>/` holding its own `index.md`, whose header lists them, beside it. Each
 * file is a YAML header between `---` lines and a markdown body, in which a fence opened
 * with `yaml <type>` is a figure. The loader assembles the same tree the page draws, and a
 * map of where each part was written, so every problem names a file and a line. A flow
 * may name payload files, and a walkthrough a table file, YAML beside its claim file, which
 * are read here too, and the record's terms are `glossary.yaml` beside the root `index.md`.
 */

export type Loaded =
  | {
      ok: true
      record: Walkdown
      sources: Sources
      /** Each payload file a flow names, by its path relative to the record folder. */
      payloads: ReadonlyMap<string, Payload>
      payloadSources: PayloadSources
      /** Each table file a walkthrough names, by its path relative to the record folder. */
      tables: ReadonlyMap<string, WalkTable>
      tableSources: PayloadSources
      /** Each data file a table names, by its path relative to the record folder. */
      data: ReadonlyMap<string, DataTable>
      /** `glossary.yaml` as parsed, for placing a problem in it; null for a record without one. */
      glossarySource: YamlSource | null
    }
  | { ok: false; problems: Problem[] }

/** The record folder on disk, read, assembled and validated. */
export function loadRecord(folder: string): Loaded {
  // Resolved first, so `.` and a trailing slash still give the folder's own name.
  const root = path.resolve(folder)
  if (!isDir(root)) {
    return {
      ok: false,
      problems: [
        error(
          null,
          `${folder} is not a folder: a record is a folder whose index.md is the central claim`,
        ),
      ],
    }
  }
  const loader = new Loader(root)
  const record = loader.root()
  return record === null || loader.problems.length > 0
    ? { ok: false, problems: loader.problems }
    : {
        ok: true,
        record,
        sources: loader.sources,
        payloads: loader.payloads,
        payloadSources: loader.payloadSources,
        tables: loader.tables,
        tableSources: loader.tableSources,
        data: loader.data,
        glossarySource: loader.glossarySource,
      }
}

/** A value already in memory — the JSON a page embeds — checked against the assembled record. */
export function validate(raw: unknown): Walkdown | null {
  const parsed = Schema.safeParse(raw)
  return parsed.success ? parsed.data : null
}

interface ClaimFile {
  readonly rel: string
  readonly header: YamlSource
  readonly raw: unknown
  readonly body: Block[]
  readonly blocks: BlockSource[]
}

const HINTS: Readonly<Record<string, string>> = {
  id: 'not a field here: the file or folder name is the id',
  body: 'not a field here: the body is the markdown under the header',
  type: 'not a field here: the fence names the figure, ```` ```yaml flow ````',
}

class Loader {
  readonly problems: Problem[] = []
  readonly sources = new Map<string, ClaimSource>()
  readonly payloads = new Map<string, Payload>()
  readonly payloadSources = new Map<string, YamlSource>()
  readonly tables = new Map<string, WalkTable>()
  readonly tableSources = new Map<string, YamlSource>()
  readonly data = new Map<string, DataTable>()
  glossarySource: YamlSource | null = null
  /** Payload files already read, so two lenses naming one file report its problems once. */
  private readonly payloadsRead = new Set<string>()
  private readonly tablesRead = new Set<string>()
  private readonly dataRead = new Set<string>()
  private readonly dir: string

  constructor(dir: string) {
    this.dir = dir
  }

  root(): Walkdown | null {
    const index = path.join(this.dir, 'index.md')
    if (!isFile(index)) {
      this.problems.push(error(null, `no index.md in ${this.dir}: it holds the central claim`))
      return null
    }
    const file = this.read(index)
    if (file === null) return null
    const parsed = RecordHeaderSchema.safeParse(file.raw)
    this.sources.set('', { file: file.rel, header: file.header, blocks: file.blocks })
    // The claims below are read even when this header is wrong, so one run names them all.
    const listed = parsed.data?.claims ?? idsIn(file.raw)
    const claims = this.children(this.dir, listed, file, '')
    const glossary = this.glossary()
    if (!parsed.success) {
      this.issues(parsed.error, file.rel, file.header, true)
      return null
    }
    const h: RecordHeader = parsed.data
    return {
      walkdown: h.walkdown,
      slug: h.slug,
      ...(h.base === undefined ? {} : { base: h.base }),
      head: h.head,
      ...(h.prs === undefined ? {} : { prs: h.prs }),
      ...(h.change === undefined ? {} : { change: h.change }),
      motivation: h.motivation,
      ...(h.before === undefined ? {} : { before: h.before }),
      ...(h.after === undefined ? {} : { after: h.after }),
      ...(h.questions === undefined ? {} : { questions: h.questions }),
      id: path.basename(this.dir),
      ...(h.context === undefined ? {} : { context: h.context }),
      title: h.title,
      line: h.line,
      ...(file.body.length === 0 ? {} : { body: file.body }),
      ...(h.code === undefined ? {} : { code: h.code }),
      ...sectionsIn(listed),
      ...(glossary === null ? {} : { glossary }),
      claims,
    }
  }

  /** `glossary.yaml`, parsed and checked, or null when there is none or it is wrong. */
  private glossary(): GlossaryEntry[] | null {
    const file = path.join(this.dir, GLOSSARY_FILE)
    if (!isFile(file)) return null
    const yaml = this.yaml(fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n'), 0, GLOSSARY_FILE)
    if (yaml === null) return null
    this.glossarySource = yaml.src
    const parsed = GlossaryFile.safeParse(yaml.raw)
    if (!parsed.success) {
      this.issues(parsed.error, GLOSSARY_FILE, yaml.src, null)
      return null
    }
    return parsed.data
  }

  /** A supporting claim: `<id>.md`, or `<id>/index.md` with its own claims beside it. */
  private claim(id: string, file: string, folder: string | null, at: string): Claim | null {
    const read = this.read(file)
    if (read === null) return null
    const parsed = ClaimHeaderSchema.safeParse(read.raw)
    this.sources.set(at, { file: read.rel, header: read.header, blocks: read.blocks })
    const ids = parsed.data?.claims ?? idsIn(read.raw)
    let claims: Claim[] = []
    if (folder !== null && ids.length > 0) claims = this.children(folder, ids, read, at)
    if (!parsed.success) {
      this.issues(parsed.error, read.rel, read.header, false)
      return null
    }
    const h: ClaimHeader = parsed.data
    if (folder === null) {
      if (h.claims !== undefined) {
        this.problems.push(
          error(
            placeIn(read.rel, read.header, ['claims']),
            `only a folder's index.md lists claims: make this ${id}/index.md, with its claims beside it`,
          ),
        )
        return null
      }
    } else {
      if (h.claims === undefined || !h.claims.some((c) => typeof c === 'string')) {
        this.problems.push(
          error(
            { file: read.rel, line: 1, path: '' },
            `a folder is a claim with supporting claims, and this index.md lists none: with none, make it ${id}.md`,
          ),
        )
        return null
      }
    }
    return {
      id,
      ...(h.kind === undefined ? {} : { kind: h.kind }),
      ...(h.context === undefined ? {} : { context: h.context }),
      title: h.title,
      line: h.line,
      ...(read.body.length === 0 ? {} : { body: read.body }),
      ...(h.code === undefined ? {} : { code: h.code }),
      ...(folder === null ? {} : { ...sectionsIn(ids), claims }),
    }
  }

  /**
   * The claims an `index.md` lists, in order, and every claim file beside it listed. A
   * section marker is not a claim, so a claim's key in the source map (`claims[n].`) counts
   * claims alone, as the assembled tree does, while its place in the header counts both.
   */
  private children(folder: string, list: readonly Listed[], owner: ClaimFile, at: string): Claim[] {
    const out: Claim[] = []
    const listed = new Map<string, number>()
    let n = -1
    for (const [i, item] of list.entries()) {
      if (typeof item !== 'string') continue
      const id = item
      n += 1
      const place = placeIn(owner.rel, owner.header, ['claims', i])
      const fail = (message: string): void => void this.problems.push(error(place, message))
      const seen = listed.get(id)
      if (id === 'index') {
        fail('`index` is the name of a folder’s own file; no claim can be called that')
        continue
      }
      if (RESERVED.has(id)) {
        fail(`\`#${id}\` is the address of the page's own ${id} page; no claim can be called that`)
        continue
      }
      if (id === '' || id.startsWith('.') || /[/\\]/.test(id)) {
        fail(`"${id}" cannot be a file name: an id has no slash and does not start with a dot`)
        continue
      }
      if (seen !== undefined) {
        fail(`"${id}" is already listed, at claims[${seen}]`)
        continue
      }
      listed.set(id, i)
      const file = path.join(folder, `${id}.md`)
      const sub = path.join(folder, id)
      if (isFile(file) && isDir(sub)) {
        fail(`both ${id}.md and ${id}/ are here: a claim is a file or a folder, not both`)
      } else if (isFile(file)) {
        const claim = this.claim(id, file, null, `${at}claims[${n}].`)
        if (claim !== null) out.push(claim)
      } else if (isDir(sub) && isFile(path.join(sub, 'index.md'))) {
        const claim = this.claim(id, path.join(sub, 'index.md'), sub, `${at}claims[${n}].`)
        if (claim !== null) out.push(claim)
      } else if (isDir(sub)) {
        fail(`${id}/ has no index.md: a folder's index.md is its claim`)
      } else {
        fail(`no ${id}.md or ${id}/ beside this file`)
      }
    }
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue
      const unlisted = (file: string): void =>
        void this.problems.push(
          error(
            { file: this.rel(file), line: 1, path: '' },
            `not listed in the claims of ${owner.rel}`,
          ),
        )
      if (entry.isFile() && entry.name.endsWith('.md') && entry.name !== 'index.md') {
        if (!listed.has(entry.name.slice(0, -3))) unlisted(path.join(folder, entry.name))
      } else if (entry.isDirectory() && !listed.has(entry.name)) {
        // A folder of pictures is not a claim; a folder with an index.md is one.
        const index = path.join(folder, entry.name, 'index.md')
        if (isFile(index)) unlisted(index)
      }
    }
    return out
  }

  /** One claim file: its header parsed, and its body split into prose and checked figures. */
  private read(file: string): ClaimFile | null {
    const rel = this.rel(file)
    const lines = fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n').split('\n')
    const at = (line: number): Place => ({ file: rel, line, path: '' })
    if (!/^---[ \t]*$/.test(lines[0] ?? '')) {
      this.problems.push(
        error(at(1), 'a claim file opens with its header: a `---` line, its fields, and `---`'),
      )
      return null
    }
    const end = lines.findIndex((l, i) => i > 0 && /^(---|\.\.\.)[ \t]*$/.test(l))
    if (end < 0) {
      this.problems.push(error(at(1), 'the header is never closed: end it with a `---` line'))
      return null
    }
    const header = this.yaml(lines.slice(1, end).join('\n'), 1, rel)
    if (header === null) return null

    const body: Block[] = []
    const blocks: BlockSource[] = []
    for (const part of splitBody(lines.slice(end + 1), end + 2)) {
      if (part.kind === 'prose') {
        body.push(part.text)
        blocks.push({ line: part.line, yaml: null })
        continue
      }
      const [type = '', ...extra] = part.words
      const fail = (message: string): void => void this.problems.push(error(at(part.line), message))
      if (!FIGURE_TYPES.includes(type)) {
        fail(
          `\`yaml ${type}\` names no figure. A figure fence is \`yaml\` and one of ${FIGURE_TYPES.join(', ')}; a fence of plain \`yaml\` is prose`,
        )
        continue
      }
      if (extra.length > 0) {
        fail(`a figure fence is \`yaml ${type}\` and nothing after it`)
        continue
      }
      if (!part.closed) {
        fail(`the \`yaml ${type}\` fence is never closed: end it with a line of ${part.fence}`)
        continue
      }
      const yaml = this.yaml(part.yaml, part.line, rel)
      if (yaml === null) continue
      const raw = yaml.raw
      if (isObject(raw) && 'type' in raw) {
        this.problems.push(error(placeIn(rel, yaml.src, ['type']), HINTS['type'] ?? ''))
        continue
      }
      const parsed = FigureSchema.safeParse(isObject(raw) ? { ...raw, type } : raw)
      if (!parsed.success) {
        this.issues(parsed.error, rel, yaml.src, null)
        continue
      }
      const figure = this.files(parsed.data, file, rel, yaml.src)
      if (figure === null) continue
      body.push(figure)
      blocks.push({ line: part.line, yaml: yaml.src })
    }
    // A figure that failed is left out; the problem it left fails the record.
    return { rel, header: header.src, raw: header.raw, body, blocks }
  }

  /**
   * A figure with every file it names found and read, and its path rewritten relative to
   * the record folder: an image's, a gallery's shots, a flow's payloads, a walkthrough's
   * table, a table's data. Null when one is missing; each missing file is a problem at the
   * field that names it.
   */
  private files(parsed: Figure, file: string, rel: string, src: YamlSource): Figure | null {
    let figure = parsed
    if (figure.type === 'image') {
      // `src` is written relative to this file; the page and `build` read it from the
      // record folder, so it is rewritten here, where both directories are known.
      const image = path.resolve(path.dirname(file), figure.src)
      if (!fs.existsSync(image)) {
        this.problems.push(
          error(placeIn(rel, src, ['src']), `no file at ${figure.src} (relative to this file)`),
        )
        return null
      }
      figure = { ...figure, src: this.rel(image) }
    }
    if (figure.type === 'gallery') {
      const gallery = this.shotsOf(figure, file, rel, src)
      if (gallery === null) return null
      figure = gallery
    }
    if (figure.type === 'flow') {
      const flow = this.payloadsOf(figure, file, rel, src)
      if (flow === null) return null
      figure = flow
    }
    if (figure.type === 'table' && figure.data !== undefined) {
      const found = path.resolve(path.dirname(file), figure.data)
      if (!isFile(found)) {
        this.problems.push(
          error(placeIn(rel, src, ['data']), `no file at ${figure.data} (relative to this file)`),
        )
        return null
      }
      const key = this.rel(found)
      if (!this.dataRead.has(key)) {
        this.dataRead.add(key)
        this.csv(found, key)
      }
      figure = { ...figure, data: key }
    }
    if (figure.type === 'walkthrough' && figure.table !== undefined) {
      const found = path.resolve(path.dirname(file), figure.table)
      if (!isFile(found)) {
        this.problems.push(
          error(placeIn(rel, src, ['table']), `no file at ${figure.table} (relative to this file)`),
        )
        return null
      }
      const key = this.rel(found)
      if (!this.tablesRead.has(key)) {
        this.tablesRead.add(key)
        this.table(found, key)
      }
      figure = { ...figure, table: key }
    }
    return figure
  }

  /**
   * A gallery with every shot's `src` rewritten relative to the record folder, as an
   * image's is. Null when a file is missing, each missing one placed at its own shot's
   * `src` line rather than at the fence.
   */
  private shotsOf(
    gallery: Extract<Figure, { type: 'gallery' }>,
    file: string,
    rel: string,
    src: YamlSource,
  ): Extract<Figure, { type: 'gallery' }> | null {
    const missing: string[] = []
    const groups = gallery.groups.map((group, g) => ({
      ...group,
      shots: group.shots.map((shot, s) => {
        const found = path.resolve(path.dirname(file), shot.src)
        if (fs.existsSync(found)) return { ...shot, src: this.rel(found) }
        this.problems.push(
          error(
            placeIn(rel, src, ['groups', g, 'shots', s, 'src']),
            `no file at ${shot.src} (relative to this file)`,
          ),
        )
        missing.push(shot.src)
        return shot
      }),
    }))
    return missing.length > 0 ? null : { ...gallery, groups }
  }

  /**
   * A flow with each payload it names read, and the path rewritten relative to the record
   * folder as an image's `src` is, since two claims may name files by the same relative
   * path. Null when a file is missing; a file that is there but wrong fails the record
   * with its own problems, at its own lines.
   */
  private payloadsOf(
    flow: Extract<Figure, { type: 'flow' }>,
    file: string,
    rel: string,
    src: YamlSource,
  ): Extract<Figure, { type: 'flow' }> | null {
    const missing: string[] = []
    const resolve = (named: string, at: readonly Segment[]): string => {
      const found = path.resolve(path.dirname(file), named)
      if (!isFile(found)) {
        this.problems.push(
          error(placeIn(rel, src, at), `no file at ${named} (relative to this file)`),
        )
        missing.push(named)
        return named
      }
      const key = this.rel(found)
      if (!this.payloadsRead.has(key)) {
        this.payloadsRead.add(key)
        this.payload(found, key)
      }
      return key
    }
    const lenses = flow.lenses?.map((lens, i) =>
      lens.payload === undefined
        ? lens
        : { ...lens, payload: resolve(lens.payload, ['lenses', i, 'payload']) },
    )
    const payload = flow.payload === undefined ? undefined : resolve(flow.payload, ['payload'])
    if (missing.length > 0) return null
    return {
      ...flow,
      ...(lenses === undefined ? {} : { lenses }),
      ...(payload === undefined ? {} : { payload }),
    }
  }

  /** A payload file, parsed and checked against its schema, its problems at its own lines. */
  private payload(file: string, rel: string): void {
    const text = fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n')
    const yaml = this.yaml(text, 0, rel)
    if (yaml === null) return
    this.payloadSources.set(rel, yaml.src)
    const parsed = PayloadFile.safeParse(yaml.raw)
    if (!parsed.success) {
      this.issues(parsed.error, rel, yaml.src, null)
      return
    }
    this.payloads.set(rel, parsed.data)
  }

  /** A walkthrough's table file, parsed and checked against its schema, at its own lines. */
  private table(file: string, rel: string): void {
    const text = fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n')
    const yaml = this.yaml(text, 0, rel)
    if (yaml === null) return
    this.tableSources.set(rel, yaml.src)
    const parsed = WalkTableFile.safeParse(yaml.raw)
    if (!parsed.success) {
      this.issues(parsed.error, rel, yaml.src, null)
      return
    }
    this.tables.set(rel, parsed.data)
  }

  /** A table's data file, parsed, its problems at its own lines. */
  private csv(file: string, rel: string): void {
    const parsed = parseCsv(fs.readFileSync(file, 'utf8'))
    if (!parsed.ok) {
      this.problems.push(error({ file: rel, line: parsed.line, path: '' }, parsed.why))
      return
    }
    this.data.set(rel, parsed.table)
  }

  /** A YAML text at `offset` lines into its file, or null with the parse error named. */
  private yaml(
    text: string,
    offset: number,
    rel: string,
  ): { src: YamlSource; raw: unknown } | null {
    const lines = new LineCounter()
    const doc = YAML.parseDocument(text, { lineCounter: lines })
    const [first] = doc.errors
    if (first !== undefined) {
      const line = (first.linePos?.[0].line ?? 1) + offset
      const message = (first.message.split('\n')[0] ?? '').replace(
        / at line \d+, column \d+:?$/,
        '',
      )
      this.problems.push(error({ file: rel, line, path: '' }, `not YAML: ${message}`))
      return null
    }
    const raw: unknown = doc.toJS()
    return { src: { doc, lines, offset }, raw }
  }

  /**
   * zod's issues as problems at their lines. An unknown key is named as a field of its own,
   * so a record written against an older format is told which line to change; `root` says
   * whether a record's own field is at home here (`null` inside a figure's fence).
   */
  private issues(err: z.ZodError, rel: string, src: YamlSource, root: boolean | null): void {
    for (const issue of err.issues) {
      const at = issue.path.filter((p): p is Segment => typeof p !== 'symbol')
      if (issue.code === 'unrecognized_keys') {
        for (const key of issue.keys) {
          const hint =
            root === false && RECORD_ONLY.includes(key)
              ? `the record's own field: it goes in the root index.md`
              : root !== null && key !== 'type'
                ? HINTS[key]
                : undefined
          this.problems.push(error(placeIn(rel, src, [...at, key]), hint ?? 'not a field here'))
        }
        continue
      }
      this.problems.push(error(placeIn(rel, src, at), issue.message))
    }
  }

  private rel(file: string): string {
    return path.relative(this.dir, file).split(path.sep).join('/')
  }
}

/** An item of a header's `claims`: a claim's id, or a section marker. */
type Listed = string | { readonly section: string }

/**
 * The page ids the built page gives its own pages, which a claim's id would collide with
 * in the address bar: `#glossary` has to mean one page.
 */
const RESERVED: ReadonlySet<string> = new Set(['glossary', 'files'])

/** The ids a header lists, read without its schema, when the rest of it is wrong. */
const idsIn = (raw: unknown): string[] => {
  const claims = isObject(raw) ? raw['claims'] : undefined
  return Array.isArray(claims) ? claims.filter((c): c is string => typeof c === 'string') : []
}

/** Each section marker in a header's list, with how many claims were listed before it. */
function sectionsIn(list: readonly Listed[]): { sections?: Section[] } {
  const sections: Section[] = []
  let at = 0
  for (const item of list) {
    if (typeof item === 'string') at += 1
    else sections.push({ heading: item.section, at })
  }
  return sections.length === 0 ? {} : { sections }
}

const isFile = (p: string): boolean => fs.statSync(p, { throwIfNoEntry: false })?.isFile() ?? false
const isDir = (p: string): boolean =>
  fs.statSync(p, { throwIfNoEntry: false })?.isDirectory() ?? false
