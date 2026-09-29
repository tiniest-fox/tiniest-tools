import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { isObject } from './json.ts'

/*
 * A published tool carries the kit inside its own `dist/`: the kit is never published, so a
 * tool installed from npm has no `@tiniestfox/kit` to import. The kit is compiled into
 * `dist/kit/` and every `@tiniestfox/kit/<name>` specifier in `dist/` is rewritten to a
 * relative path to it.
 *
 * Not a bundle: every file of the tool keeps its place under `dist/`, because a tool may
 * find its own files by where they sit (atelier forks `bin/atelier.js` from beside
 * `src/lib/exporter.js`). Bundling moves code into one file or into shared chunks, and a
 * path worked out from `import.meta.url` then points somewhere else.
 */

const SCOPE = '@tiniestfox/kit/'

/** `./args` → `args.js`, for every export that is a module of `src/`. */
function modulesOf(kitRoot: string): Map<string, string> {
  const pkg: unknown = JSON.parse(fs.readFileSync(path.join(kitRoot, 'package.json'), 'utf8'))
  const exports = isObject(pkg) ? pkg['exports'] : undefined
  if (!isObject(exports)) throw new Error(`${kitRoot}/package.json has no exports`)
  const modules = new Map<string, string>()
  for (const [key, target] of Object.entries(exports)) {
    if (typeof target !== 'string' || !target.startsWith('./src/') || !target.endsWith('.ts')) {
      continue
    }
    modules.set(key.slice(2), target.slice('./src/'.length).replace(/\.ts$/, '.js'))
  }
  return modules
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
}

/**
 * Compiles the kit at `kitRoot` into `<dist>/kit/` and points `dist/`'s imports at it.
 * Fails on a kit import that names no module, rather than shipping one that cannot load.
 */
export function vendorKit(kitRoot: string, dist: string): Vendored {
  const out = path.join(dist, 'kit')
  const tsc = path.join(kitRoot, 'node_modules', '.bin', 'tsc')
  execFileSync(tsc, ['-p', path.join(kitRoot, 'tsconfig.build.json'), '--outDir', out], {
    stdio: 'inherit',
  })
  const modules = modulesOf(kitRoot)
  const pattern = /(['"])@tiniestfox\/kit\/([^'"]+)\1/g
  const rewritten: string[] = []
  for (const file of jsFilesUnder(dist)) {
    if (file.startsWith(out + path.sep)) continue
    const text = fs.readFileSync(file, 'utf8')
    if (!text.includes(SCOPE)) continue
    const next = text.replace(pattern, (_whole, quote: string, name: string) => {
      const target = modules.get(name)
      if (target === undefined)
        throw new Error(`${file} imports ${SCOPE}${name}, which the kit does not export`)
      return `${quote}${specifier(file, path.join(out, target))}${quote}`
    })
    fs.writeFileSync(file, next)
    rewritten.push(path.relative(dist, file))
  }
  return { rewritten }
}
