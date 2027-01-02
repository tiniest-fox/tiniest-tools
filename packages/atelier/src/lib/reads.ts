// # What a design reads
//
// Every file a design's drawing comes from, followed through its imports, asked when the
// design fails to draw. It says whether the fault can only be in the round's own folder, and
// otherwise which files to keep an eye on for it being put right.
//
// One rule decides it: a file outside the folder could be at fault, whatever it is and however
// it is reached, unless it is atelier's own just as it ships.
//
// Read off the source, since no server knows where a missing file would be, with whatever the
// server that drew the design read beside it, for what reading the source cannot find.

import fs from 'node:fs'
import path from 'node:path'
import { build, type Loader, type Plugin, type PluginBuild } from 'esbuild'
import { CONFIG, readUserConfig } from './hostConfig.ts'
import { APP_ROOT, hostRoot, KIT_ROOT, TEMPLATES, type Design, type Round } from './paths.ts'

/** What a design reads, and what that says of where a fault could be. */
export type Reads = {
  /** Every file read, and every place a missing one would be found. Absolute. */
  paths: string[]
  /** Something it reads is outside its round's folder, or was meant to be. */
  outside: boolean
  /** It may draw a component of the host server's. */
  host: boolean
}

/** How each kind of source is parsed. Any other kind of file is read and not followed. */
const LOADERS: Record<string, Loader> = {
  '.ts': 'ts',
  '.tsx': 'tsx',
  '.js': 'jsx',
  '.jsx': 'jsx',
  '.mjs': 'js',
  '.cjs': 'js',
  '.mts': 'ts',
  '.cts': 'ts',
  '.css': 'css',
  '.json': 'json',
}

/** What an import may leave off the end of a file's name, in the order Vite tries them. */
const ENDINGS = ['', '.mjs', '.js', '.ts', '.jsx', '.tsx', '.json']

/** What every design has from atelier's own package, whatever the repository around it holds. */
const GIVEN = /^(atelier\/|react(-dom)?(\/|$))/

/** The file `atelier` is, in the repository, where it can be broken like any other. */
const ATELIER = 'atelier.ts'

/** Whether the repository's copy of that file is the one this package ships. */
function shipped(file: string): boolean {
  try {
    return fs.readFileSync(file).equals(fs.readFileSync(path.join(TEMPLATES, ATELIER)))
  } catch {
    return false
  }
}

/** Every file a path in an import could mean. */
function candidates(at: string): string[] {
  // TypeScript's own way of naming a neighbour, by what it compiles to.
  const bare = at.replace(/\.jsx?$/, '')
  const typed = bare === at ? [] : [`${bare}.ts`, `${bare}.tsx`]
  return [
    ...ENDINGS.map((ending) => at + ending),
    ...typed,
    ...ENDINGS.slice(1).map((ending) => path.join(at, `index${ending}`)),
  ]
}

/** Whether a path is a file that can be read. */
const isFile = (file: string): boolean =>
  fs.statSync(file, { throwIfNoEntry: false })?.isFile() === true

/** An import as a path, by the config's aliases, or null for a package. */
function located(
  specifier: string,
  importer: string,
  aliases: ReadonlyArray<readonly [string, string]>,
): string | null {
  if (specifier.startsWith('.')) return path.resolve(path.dirname(importer), specifier)
  if (path.isAbsolute(specifier)) return specifier
  for (const [name, target] of aliases) {
    if (specifier === name) return target
    if (specifier.startsWith(`${name}/`)) return path.join(target, specifier.slice(name.length))
  }
  return null
}

/** The config, or nothing of it while it is half written, which is a cause like any other. */
function configOf(dir: string): { alias: Record<string, string>; css: string[]; broken: boolean } {
  try {
    return { ...readUserConfig(dir), broken: false }
  } catch {
    return { alias: {}, css: [], broken: true }
  }
}

/** Whether a path is inside a folder. */
const within = (folder: string, file: string): boolean => file.startsWith(folder + path.sep)

/** Whether a path is in an installed package, which is replaced whole and never edited. */
const installed = (file: string): boolean => file.split(path.sep).includes('node_modules')

/** Every folder from one up to the root of the disk. */
function upFrom(folder: string): string[] {
  const above = path.dirname(folder)
  return above === folder ? [folder] : [folder, ...upFrom(above)]
}

/** A folder and every one under it that could hold source. */
function foldersIn(folder: string): string[] {
  const under = fs
    .readdirSync(folder, { withFileTypes: true })
    .filter((one) => one.isDirectory() && one.name !== 'node_modules' && !one.name.startsWith('.'))
  return [folder, ...under.flatMap((one) => foldersIn(path.join(folder, one.name)))]
}

/** Marks a question this module asks esbuild, so that it is not asked back. */
const ASKED = { asked: true }

/**
 * The file a package's import is, its links followed, or null where there is none.
 *
 * Asked of esbuild, which reads a package's `exports` as Vite does, from the importer and then
 * from each folder a design gets a second chance from (`hostModulesPlugin`).
 */
async function packaged(
  builder: PluginBuild,
  specifier: string,
  from: readonly string[],
): Promise<string | null> {
  for (const resolveDir of from) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- the first that has it wins
    const found = await builder.resolve(specifier, {
      kind: 'import-statement',
      resolveDir,
      pluginData: ASKED,
    })
    if (found.errors.length === 0 && path.isAbsolute(found.path)) return found.path
  }
  return null
}

/**
 * Where a package that did not resolve would be put right: each place it could be installed, and
 * if it is linked from a workspace, every folder of it, where a file it lacks would land.
 */
function unresolved(specifier: string, from: readonly string[]): string[] {
  const name = specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1)
  const above = new Set(from.flatMap(upFrom))
  const places = Array.from(above, (at) => path.join(at, 'node_modules', ...name))
  return places.flatMap((place) => {
    if (!fs.existsSync(place)) return [place]
    const real = fs.realpathSync(place)
    const held = installed(real) ? [] : foldersIn(real)
    return held.concat(place, path.join(real, 'package.json'))
  })
}

/** The files a stylesheet has Tailwind run or read, which are not imports to esbuild. */
const directives = (css: string): string[] =>
  [...css.matchAll(/@(?:plugin|config|reference)\s+['"]([^'"]+)['"]/g)].flatMap(
    ([, named]) => named ?? [],
  )

/**
 * Follow some of a round's designs through their imports, as far as the edge of any installed
 * package. `also` is what the server that drew them read.
 */
export async function readsOf(
  dir: string,
  round: Round,
  designs: readonly Design[],
  also: readonly string[] = [],
): Promise<Reads> {
  const root = hostRoot(dir)
  const config = configOf(dir)
  const aliases = Object.entries(config.alias).map(
    ([name, target]) => [name, path.resolve(root, target)] as const,
  )
  const atelier = path.join(dir, ATELIER)
  const paths = new Set([path.join(dir, CONFIG)])
  const found = { outside: config.broken, host: false }
  const note = (file: string): void => {
    paths.add(file)
    if (!within(round.dir, file) && !(file === atelier && shipped(file))) found.outside = true
  }

  // A server names modules that are no file as well, and not as a path.
  for (const file of also.filter(path.isAbsolute)) {
    // Packages are followed below. The rest is atelier's own, in every frame it serves.
    const own = [APP_ROOT, KIT_ROOT, path.join(dir, '.cache')].some((folder) =>
      within(folder, file),
    )
    if (!own && !installed(file) && isFile(file)) note(file)
  }

  /** The file an import means, every place noted that it is, or would be. */
  const settle = async (
    builder: PluginBuild,
    specifier: string,
    importer: string,
  ): Promise<string | null> => {
    const at = specifier === 'atelier' ? atelier : located(specifier, importer, aliases)
    if (at !== null) {
      const file = candidates(at).find(isFile)
      for (const one of file === undefined ? candidates(at) : [file]) note(one)
      return file ?? null
    }
    const from = [path.dirname(importer), ...aliases.map(([, target]) => target), root]
    const file = await packaged(builder, specifier, from)
    if (file === null) {
      for (const one of unresolved(specifier, from)) note(one)
      return null
    }
    note(file)
    // What says which file the import is, and moves when the package is installed again.
    const named = upFrom(path.dirname(file)).map((folder) => path.join(folder, 'package.json'))
    const nearest = named.find(isFile)
    if (nearest !== undefined) note(nearest)
    return installed(file) ? null : file
  }

  const follow: Plugin = {
    name: 'atelier:reads',
    setup(builder) {
      builder.onResolve({ filter: /.*/ }, async (asked) => {
        const { path: specifier, importer, kind } = asked
        if (asked.pluginData === ASKED) return undefined
        if (kind === 'entry-point') {
          note(specifier)
          return { path: specifier }
        }
        const plain = specifier.replace(/[?].*$|(?<=.)#.*$/, '')
        const beyond = { path: specifier, external: true }
        // A picture or a font that is missing leaves a gap, and the design still draws.
        if (kind === 'url-token' || GIVEN.test(plain)) return beyond
        const file = await settle(builder, plain, importer)
        const followed = file !== null && path.extname(file) in LOADERS
        return followed && !(file === atelier && shipped(file)) ? { path: file } : beyond
      })
      builder.onLoad({ filter: /.*/ }, async ({ path: file }) => {
        const contents = fs.readFileSync(file, 'utf8')
        // `atelier.ts` names it for every design, drawn or not.
        if (file !== atelier && /\bRemoteComponent\b/.test(contents)) found.host = true
        // Names files by a pattern, or by something worked out as it runs.
        if (/import\.meta\.glob|\bimport\((?!\s*['"])/.test(contents)) found.outside = true
        if (path.extname(file) === '.css') {
          await Promise.all(directives(contents).map((named) => settle(builder, named, file)))
        }
        return { contents, loader: LOADERS[path.extname(file)] ?? 'empty' }
      })
    },
  }

  // The config's stylesheets are in every design's page, so one of them can break any design.
  const styles = config.css.map((file) => path.resolve(root, file)).filter(isFile)
  await build({
    entryPoints: [...designs.map((design) => design.file), ...styles],
    bundle: true,
    write: false,
    // Nothing is written, but more than one entry has to be given somewhere to go.
    outdir: round.dir,
    format: 'esm',
    conditions: ['development', 'module'],
    jsx: 'automatic',
    logLevel: 'silent',
    // Never the repository's own, whose settings could keep an import nothing uses.
    tsconfigRaw: {},
    plugins: [follow],
    // A file that does not parse is a reason a design fails. What was read still stands.
  }).catch(() => null)
  return { paths: [...paths], ...found }
}
