import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { isObject } from './json.ts'

/*
 * A published tool carries the kit inside its own `dist/`: the kit is never published, so a
 * tool installed from npm has no `@tiniestfox/kit` to import. The kit is compiled into
 * `dist/kit/`, with its stylesheets and fonts copied to where they sat in `src/`, and every
 * `@tiniestfox/kit/<name>` specifier in `dist/` is rewritten to a relative path to it.
 *
 * Not a bundle: every file of the tool keeps its place under `dist/`, because a tool may
 * find its own files by where they sit (atelier forks `bin/atelier.js` from beside
 * `src/lib/exporter.js`). Bundling moves code into one file or into shared chunks, and a
 * path worked out from `import.meta.url` then points somewhere else.
 */

const SCOPE = '@tiniestfox/kit/'

/** Where a file of `src/` lands in the compiled kit: TypeScript as `.js`, the rest as it is. */
function emitted(target: string): string {
  return target.slice('./src/'.length).replace(/\.tsx?$/, '.js')
}

/**
 * Resolves `ui/button` (what follows `@tiniestfox/kit/`) through the kit's `exports` to the
 * file it names under `dist/kit/`, or `null` when no export under `src/` matches. A subpath
 * pattern (`./ui/*`) is matched the way Node matches it — one `*`, substituted into the
 * target — and only counts when the file it names exists, because a pattern matches names
 * nobody wrote.
 */
function resolverOf(kitRoot: string): (name: string) => string | null {
  const pkg: unknown = JSON.parse(fs.readFileSync(path.join(kitRoot, 'package.json'), 'utf8'))
  const exports = isObject(pkg) ? pkg['exports'] : undefined
  if (!isObject(exports)) throw new Error(`${kitRoot}/package.json has no exports`)
  const entries = Object.entries(exports).flatMap(([key, target]): [string, string][] =>
    typeof target === 'string' && target.startsWith('./src/') ? [[key.slice(2), target]] : [],
  )
  return (name) => {
    for (const [key, target] of entries) {
      const star = key.indexOf('*')
      if (star === -1) {
        if (key === name) return emitted(target)
        continue
      }
      const [prefix, suffix] = [key.slice(0, star), key.slice(star + 1)]
      if (!name.startsWith(prefix) || !name.endsWith(suffix)) continue
      if (name.length < prefix.length + suffix.length) continue
      const file = target.replace('*', name.slice(prefix.length, name.length - suffix.length))
      if (fs.existsSync(path.join(kitRoot, file))) return emitted(file)
    }
    return null
  }
}

/**
 * Copies every file under `src/` that `tsc` does not emit — stylesheets, fonts — to the
 * same place under `out`, so a stylesheet's `url(./fonts/…)` still finds its font.
 */
function copyAssets(src: string, out: string): string[] {
  return fs.readdirSync(src, { withFileTypes: true }).flatMap((entry) => {
    const from = path.join(src, entry.name)
    const to = path.join(out, entry.name)
    if (entry.isDirectory()) return copyAssets(from, to)
    if (!entry.isFile() || /\.tsx?$/.test(entry.name)) return []
    fs.mkdirSync(out, { recursive: true })
    fs.copyFileSync(from, to)
    return [to]
  })
}

function jsFilesUnder(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return jsFilesUnder(full)
    return entry.isFile() && entry.name.endsWith('.js') ? [full] : []
  })
}

/** How `from` reaches `to`, as an import specifier. */
function specifier(from: string, to: string): string {
  const rel = path.relative(path.dirname(from), to).split(path.sep).join('/')
  return rel.startsWith('.') ? rel : `./${rel}`
}

export interface Vendored {
  /** Files of the tool's `dist/` whose imports were rewritten. */
  readonly rewritten: readonly string[]
  /** Files of the kit's `src/` that are not TypeScript, copied into `dist/kit/` as they are. */
  readonly copied: readonly string[]
}

/**
 * Compiles the kit at `kitRoot` into `<dist>/kit/`, copies its stylesheets and fonts beside
 * what was compiled, and points `dist/`'s imports at it.
 * Fails on a kit import that names no module, rather than shipping one that cannot load.
 */
export function vendorKit(kitRoot: string, dist: string): Vendored {
  const out = path.join(dist, 'kit')
  const tsc = path.join(kitRoot, 'node_modules', '.bin', 'tsc')
  execFileSync(tsc, ['-p', path.join(kitRoot, 'tsconfig.build.json'), '--outDir', out], {
    stdio: 'inherit',
  })
  const copied = copyAssets(path.join(kitRoot, 'src'), out).map((file) => path.relative(dist, file))
  const resolve = resolverOf(kitRoot)
  const pattern = /(['"])@tiniestfox\/kit\/([^'"]+)\1/g
  const rewritten: string[] = []
  for (const file of jsFilesUnder(dist)) {
    if (file.startsWith(out + path.sep)) continue
    const text = fs.readFileSync(file, 'utf8')
    if (!text.includes(SCOPE)) continue
    const next = text.replace(pattern, (_whole, quote: string, name: string) => {
      const target = resolve(name)
      if (target === null)
        throw new Error(`${file} imports ${SCOPE}${name}, which the kit does not export`)
      return `${quote}${specifier(file, path.join(out, target))}${quote}`
    })
    fs.writeFileSync(file, next)
    rewritten.push(path.relative(dist, file))
  }
  return { rewritten, copied }
}
