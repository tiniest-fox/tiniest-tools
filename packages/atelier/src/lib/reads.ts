// # What a design reads
//
// Every file a design's drawing comes from, followed through its imports, asked when the
// design fails to draw. It says whether the fault can only be in the round's own folder, and
// otherwise which files to keep an eye on for it being put right.
//
// Read off the source rather than from whichever server drew the design. A live gallery and a
// built one know different halves of this, and neither knows where a missing file would be.

import fs from 'node:fs'
import path from 'node:path'
import { build, type Loader, type Plugin } from 'esbuild'
import { CONFIG, readUserConfig } from './hostConfig.ts'
import { hostRoot, type Design, type Round } from './paths.ts'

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
  '.css': 'css',
  '.json': 'json',
}

/** What an import may leave off the end of a file's name, in the order Vite tries them. */
const ENDINGS = ['', '.mjs', '.js', '.ts', '.jsx', '.tsx', '.json']

/** What every design has from atelier itself, whatever the repository around it holds. */
const GIVEN = /^(atelier|react|react-dom)(\/|$)/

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

/** Follow a design's imports, as far as the edge of any package. */
export async function readsOf(dir: string, round: Round, design: Design): Promise<Reads> {
  const root = hostRoot(dir)
  const config = configOf(dir)
  const aliases = Object.entries(config.alias).map(
    ([name, target]) => [name, path.resolve(root, target)] as const,
  )
  const paths = new Set([path.join(dir, CONFIG)])
  const found = { outside: config.broken, host: false }
  const note = (file: string): void => {
    paths.add(file)
    if (!file.startsWith(round.dir + path.sep)) found.outside = true
  }

  const follow: Plugin = {
    name: 'atelier:reads',
    setup(builder) {
      builder.onResolve({ filter: /.*/ }, ({ path: specifier, importer, kind }) => {
        if (kind === 'entry-point') {
          note(specifier)
          return { path: specifier }
        }
        const plain = specifier.replace(/[?#].*$/, '')
        const beyond = { path: specifier, external: true }
        // A picture or a font that is missing leaves a gap, and the design still draws.
        if (kind === 'url-token' || GIVEN.test(plain)) return beyond
        const at = located(plain, importer, aliases)
        if (at === null) {
          const name = plain.split('/').slice(0, plain.startsWith('@') ? 2 : 1)
          note(path.join(root, 'node_modules', ...name))
          return beyond
        }
        const file = candidates(at).find(isFile)
        if (file === undefined) {
          for (const one of candidates(at)) note(one)
          return beyond
        }
        note(file)
        return path.extname(file) in LOADERS ? { path: file } : beyond
      })
      builder.onLoad({ filter: /.*/ }, ({ path: file }) => {
        const contents = fs.readFileSync(file, 'utf8')
        if (/\bRemoteComponent\b/.test(contents)) found.host = true
        // Names files by a pattern, or by something worked out as it runs.
        if (/import\.meta\.glob|\bimport\((?!\s*['"])/.test(contents)) found.outside = true
        return { contents, loader: LOADERS[path.extname(file)] ?? 'empty' }
      })
    },
  }

  // The config's stylesheets are in every design's page, so one of them can break any design.
  const styles = config.css.map((file) => path.resolve(root, file)).filter(isFile)
  await build({
    entryPoints: [design.file, ...styles],
    bundle: true,
    write: false,
    // Nothing is written, but more than one entry has to be given somewhere to go.
    outdir: round.dir,
    format: 'esm',
    jsx: 'automatic',
    logLevel: 'silent',
    // Never the repository's own, whose settings could keep an import nothing uses.
    tsconfigRaw: {},
    plugins: [follow],
    // A file that does not parse is a reason a design fails. What was read still stands.
  }).catch(() => null)
  return { paths: [...paths], ...found }
}
