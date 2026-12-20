// # One round, built
//
// A built gallery's unit of work: one round's designs, or the catalogue, built by Vite into
// files named for their content, with everything the frame already carries left out.
//
// The round is the unit rather than the gallery because a build covers every import at
// once: one round whose imports have rotted would fail a whole-gallery build, and every
// round with it. Scoped to a round, it fails alone, the way export's builds already do.
// Each design is its own chunk inside the round's build, so a rebuild changes the names
// of only the chunks whose code changed, and only those frames reload. A design is an entry
// of the build for that reason, beside the loaders: left only as a lazy import, Rollup may
// fold it into a chunk it shares with code the design loads lazily, and reach it there as
// one export, so no chunk would be the design's to name. An entry that is folded in gets a
// chunk of its own anyway, one that re-exports it.

import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { build, type Plugin, type Rollup } from 'vite'
import { isObject } from '@tiniestfox/kit/json'
import { messageOf } from '@tiniestfox/kit/errors'
import type { Survey } from '../lib/catalogue.ts'
import { APP_ROOT, hostRoot, type Round } from '../lib/paths.ts'
import { createViteConfig, type HostLink } from '../vite/config.ts'
import { catalogueSource, loaderLine, wrapperSource } from '../vite/plugin.ts'
import { apiModule, FRAME_API } from '../vite/runtime.ts'
import { BUILT_URL, builtDir, SHARED_GLOBAL, SHARED_MODULES, type Shared } from './shared.ts'

/** The catalogue's unit, beside the rounds' ids, which always hold a slash. */
export const CATALOGUE_UNIT = 'catalogue'

/** What a unit is built from. */
export type Unit =
  | { key: string; kind: 'round'; round: Round }
  | { key: typeof CATALOGUE_UNIT; kind: 'catalogue'; found: Survey }

/** A build that finished. */
export type Built = {
  /** The module a frame imports for the unit's loaders. */
  entry: string
  /**
   * The unit's one stylesheet, under the gallery's stylesheets rather than the unit's
   * folder: every round over the same host tends to build the same one, and one address
   * for it is one request for a page that shows them all.
   */
  css: string | null
  /** Each design's own chunk, by design id: a new name means its frame has to reload. */
  chunks: Record<string, string>
  /** Every source file the build read, outside any package, to watch for the next. */
  inputs: string[]
  /** Every file written, to keep while a frame may still ask for it. */
  files: string[]
}

/** A build that failed, said the way the chrome shows it. */
export type Failure = {
  /** The file the error names, when it names one. */
  file: string | null
  line: number | null
  /** The error's first line. */
  message: string
  /** Everything the error said, for the log. */
  log: string
}

/** Thrown by `buildUnit` for a build that did not finish. */
export class BuildFailed extends Error {
  readonly failure: Failure
  /**
   * Every source file the build had read when it stopped, the failing one among them: the
   * files whose next edit may be the fix.
   */
  readonly inputs: string[]
  constructor(failure: Failure, inputs: string[]) {
    super(failure.message)
    this.failure = failure
    this.inputs = inputs
  }
}

/** A module id as the source file it was read from, or null for one no edit can change. */
function sourceOf(id: string): string | null {
  if (id.startsWith('\0') || id.split(path.sep).includes('node_modules')) return null
  const file = id.split('?')[0] ?? id
  return path.isAbsolute(file) ? file : null
}

/** The folder every unit's stylesheet is moved to, under the gallery's cache. */
const STYLES = 'styles'

/** A unit's key as a folder name: a round's id holds slashes. */
function folderOf(key: string): string {
  return key.replaceAll('/', '~')
}

/** The id a round's build reads its entry from. */
const ENTRY_ID = 'virtual:atelier-unit'
const RESOLVED_ENTRY = '\0atelier-unit'
/** Each shared module, as a round's build names it. */
const SHARED_PREFIX = '\0atelier-shared:'

/**
 * The unit's entry: its stylesheet, and a loader per design.
 *
 * Shaped as the dev server's manifest is, so the frame reads it the same way: `loaders`
 * for a round, the catalogue's maps for the catalogue.
 */
function entrySource(dir: string, unit: Unit): string {
  const css = `import 'virtual:atelier-css'`
  if (unit.kind === 'catalogue') {
    return [
      css,
      ...catalogueSource(dir, unit.found, false).slice(1),
      wrapperSource(dir, false),
    ].join('\n\n')
  }
  const lines = unit.round.designs.map((design) => loaderLine(design.id, design.file, false))
  return `${css}\nexport const loaders = {\n${lines.join('\n')}\n}\n`
}

/**
 * Where a round finds what the frame carries.
 *
 * React's modules come off the window, under the names the frame's copy exports, so a
 * design and every package it imports share the frame's React. They are matched by name
 * and by the file the config's alias points them at, because the alias has already
 * rewritten a design's `react` by the time this sees it. The runtime a design reaches
 * through `atelier` comes off the window the same way, under `FRAME_API`, which the
 * atelier plugin answers with for a round built with `sharedRuntime`.
 */
function sharedPlugin(dir: string, unit: Unit, shared: Shared, seen: Set<string>): Plugin {
  const require = createRequire(path.join(APP_ROOT, 'frame.tsx'))
  const byFile = new Map(SHARED_MODULES.map((id) => [require.resolve(id), id]))
  const byName = new Set<string>(SHARED_MODULES)

  return {
    name: 'atelier:built-unit',
    enforce: 'pre',
    resolveId(id) {
      if (id === ENTRY_ID) return RESOLVED_ENTRY
      if (byName.has(id)) return SHARED_PREFIX + id
      const named = byFile.get(id)
      return named === undefined ? undefined : SHARED_PREFIX + named
    },
    load(id) {
      // Every module passes here first, so what was read is known when the build throws.
      const file = sourceOf(id)
      if (file !== null) seen.add(file)
      if (id === RESOLVED_ENTRY) return entrySource(dir, unit)
      if (id === FRAME_API) return apiModule(shared.api)
      if (!id.startsWith(SHARED_PREFIX)) return undefined
      const name = id.slice(SHARED_PREFIX.length)
      const names = shared.modules[name] ?? []
      return [
        `const shared = globalThis.${SHARED_GLOBAL}[${JSON.stringify(name)}]`,
        `export default shared.default ?? shared`,
        names.length === 0 ? '' : `export const { ${names.join(', ')} } = shared`,
        '',
      ].join('\n')
    },
  }
}

/**
 * The error a build threw, as a file, a line and what it said.
 *
 * The file is named from the host's root, as a person finds it, and the message is
 * rewritten to match: Rollup names it relative to wherever the server was started. A
 * failure to resolve an import carries no line, so the line is found by looking for the
 * import in the file.
 */
function failureOf(dir: string, err: unknown): Failure {
  const fields = isObject(err) ? err : {}
  const loc = isObject(fields['loc']) ? fields['loc'] : {}
  const file =
    typeof loc['file'] === 'string'
      ? loc['file']
      : typeof fields['id'] === 'string'
        ? fields['id']
        : null
  const shown = file === null ? null : path.relative(hostRoot(dir), file)
  const named = (text: string): string =>
    file === null || shown === null
      ? text
      : text.replaceAll(path.relative(process.cwd(), file), shown)
  const message = named(messageOf(err))
  const first = message.split('\n')[0] ?? message
  const line =
    typeof loc['line'] === 'number' ? loc['line'] : file === null ? null : lineOf(file, first)
  const frame = typeof fields['frame'] === 'string' ? fields['frame'] : ''
  const stack = err instanceof Error && err.stack !== undefined ? err.stack : ''
  return {
    file: shown,
    line,
    message: first,
    log: [message, frame, named(stack.split('\n').slice(1).join('\n'))]
      .filter((part) => part !== '')
      .join('\n\n'),
  }
}

/** The line an unresolved import sits on, read off the error's quoted specifier. */
function lineOf(file: string, message: string): number | null {
  const quoted = /resolve(?: import)? "([^"]+)"/.exec(message)?.[1]
  if (quoted === undefined) return null
  try {
    const at = fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .findIndex((text) => text.includes(`'${quoted}'`) || text.includes(`"${quoted}"`))
    return at < 0 ? null : at + 1
  } catch {
    return null
  }
}

/** Every output's name, and which design each dynamic chunk stands for. */
function read(
  unit: Unit,
  items: Array<Rollup.OutputChunk | Rollup.OutputAsset>,
  base: string,
): Omit<Built, 'files' | 'css'> & { written: string[]; css: string | null } {
  const designOf = new Map(
    unit.kind === 'round'
      ? unit.round.designs.map((design) => [path.resolve(design.file), design.id])
      : [],
  )
  let entry = ''
  let css: string | null = null
  const chunks: Record<string, string> = {}
  const inputs = new Set<string>()
  for (const item of items) {
    if (item.type === 'asset') {
      if (item.fileName.endsWith('.css')) css = item.fileName
      continue
    }
    if (item.facadeModuleId === RESOLVED_ENTRY) entry = base + item.fileName
    const design = item.facadeModuleId === null ? undefined : designOf.get(item.facadeModuleId)
    if (design !== undefined) chunks[design] = base + item.fileName
    for (const id of item.moduleIds) {
      const file = sourceOf(id)
      if (file !== null) inputs.add(file)
    }
  }
  if (entry === '') throw new Error('the build produced no entry')
  return { entry, css, chunks, inputs: [...inputs], written: items.map((item) => item.fileName) }
}

/**
 * The build's inputs: the unit's entry, and each design of a round under its file's name.
 *
 * The name only names the design's chunk, so two designs whose files share a name in a
 * round — `card.tsx` beside `card.jsx` — are told apart by a number.
 */
function inputsOf(unit: Unit): Record<string, string> {
  const inputs: Record<string, string> = { unit: ENTRY_ID }
  if (unit.kind !== 'round') return inputs
  for (const design of unit.round.designs) {
    const name = path.parse(design.file).name
    let key = name
    for (let n = 2; key in inputs; n++) key = `${name}-${n}`
    inputs[key] = path.resolve(design.file)
  }
  return inputs
}

/**
 * Build one unit into the gallery's cache.
 *
 * Nothing is emptied first: a frame that has not reloaded still asks for the last build's
 * chunks, and only `prune` takes those away once nothing can. Throws `BuildFailed` with the
 * file and line the error names.
 */
export async function buildUnit(
  dir: string,
  unit: Unit,
  shared: Shared,
  host: HostLink,
): Promise<Built> {
  const folder = folderOf(unit.key)
  const outDir = path.join(builtDir(dir), 'units', folder)
  const base = `${BUILT_URL}/units/${folder}/`

  // Neither hook is ever called: both belong to the dev server's routes, which a build
  // has none of. The gallery's own server answers those.
  const config = createViteConfig({
    dir,
    port: 0,
    onSaved: () => null,
    openWorktree: () => null,
    runExport: () => null,
    host,
    sharedRuntime: true,
  })

  /** What the build reads, as it reads it, for a failure to name. */
  const seen = new Set<string>()
  let output: Rollup.RollupOutput | Rollup.RollupOutput[] | Rollup.RollupWatcher
  try {
    output = await build({
      ...config,
      plugins: [sharedPlugin(dir, unit, shared, seen), ...(config.plugins ?? [])],
      base,
      logLevel: 'silent',
      build: {
        outDir,
        emptyOutDir: false,
        write: true,
        copyPublicDir: false,
        cssCodeSplit: false,
        modulePreload: false,
        minify: false,
        reportCompressedSize: false,
        target: 'es2022',
        rollupOptions: {
          input: inputsOf(unit),
          // An app build drops its entry's exports, and the loaders are all this one has.
          // A design's entry keeps its own, which is what earns it a chunk that is its alone.
          preserveEntrySignatures: 'exports-only',
          output: {
            entryFileNames: '[name]-[hash].js',
            chunkFileNames: '[name]-[hash].js',
            assetFileNames: '[name]-[hash][extname]',
          },
        },
      },
    })
  } catch (err) {
    throw new BuildFailed(failureOf(dir, err), [...seen])
  }

  const outputs = Array.isArray(output) ? output : [output]
  const items = outputs.flatMap((out) => ('output' in out ? out.output : []))
  const { written, css, ...built } = read(unit, items, base)
  return {
    ...built,
    css: css === null ? null : share(dir, path.join(outDir, css)),
    files: written.filter((name) => name !== css),
  }
}

/**
 * Move a built stylesheet to the gallery's shared stylesheets, and say its address there.
 *
 * Its name is its content's hash, so a round whose stylesheet is the same as another's
 * lands on the same file, and a frame already holding it asks for nothing.
 */
function share(dir: string, file: string): string {
  const styles = path.join(builtDir(dir), STYLES)
  fs.mkdirSync(styles, { recursive: true })
  fs.renameSync(file, path.join(styles, path.basename(file)))
  return `${BUILT_URL}/${STYLES}/${path.basename(file)}`
}

/** Remove every shared stylesheet no build kept names, by address. */
export function pruneStyles(dir: string, keep: ReadonlySet<string>): void {
  const styles = path.join(builtDir(dir), STYLES)
  let names: string[]
  try {
    names = fs.readdirSync(styles)
  } catch {
    return
  }
  for (const name of names) {
    if (!keep.has(`${BUILT_URL}/${STYLES}/${name}`))
      fs.rmSync(path.join(styles, name), { force: true })
  }
}

/**
 * Remove what no build kept holds, from a unit's folder.
 *
 * Two builds are kept, the last and the one before: a frame that was drawn from the one
 * before is told to reload once the last is published, and may ask for a chunk of the
 * old build while it does.
 */
export function prune(dir: string, key: string, keep: ReadonlySet<string>): void {
  const outDir = path.join(builtDir(dir), 'units', folderOf(key))
  let names: string[]
  try {
    names = fs.readdirSync(outDir)
  } catch {
    return
  }
  for (const name of names) {
    if (!keep.has(name)) fs.rmSync(path.join(outDir, name), { force: true, recursive: true })
  }
}

/** Remove a unit's folder whole, for a round that is gone. */
export function forget(dir: string, key: string): void {
  fs.rmSync(path.join(builtDir(dir), 'units', folderOf(key)), { recursive: true, force: true })
}
