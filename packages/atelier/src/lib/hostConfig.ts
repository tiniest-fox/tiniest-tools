/**
 * `.atelier/atelier.config.json` — the escape hatch, and what it implies about
 * how a round names a file in the host repo.
 *
 * Lives here rather than in src/vite/ because two callers need it now and they
 * are on opposite sides of the tool: the Vite config turns `alias` into resolver
 * entries, and `atelier inject` has to write an import specifier into a seeded
 * variant that resolves the same way the server will.
 */
import fs from 'node:fs'
import path from 'node:path'
import { messageOf } from './errors.ts'
import { isRecord } from './json.ts'
import { hostRoot } from './paths.ts'

/** The escape hatch's two answers, after the file has been read rather than trusted. */
export type UserConfig = { alias: Record<string, string>; css: string[] }

/** Every string-valued entry, and nothing else. Both fields are paths. */
function stringMap(raw: unknown): Record<string, string> {
  if (!isRecord(raw)) return {}
  return Object.fromEntries(
    Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  )
}

/** Optional escape hatch: `.atelier/atelier.config.json` opts into host repo internals. */
export function readUserConfig(dir: string): UserConfig {
  const file = path.join(dir, 'atelier.config.json')
  if (!fs.existsSync(file)) return { alias: {}, css: [] }

  let parsed: unknown
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (err) {
    throw new Error(`could not parse ${file}: ${messageOf(err)}`, { cause: err })
  }

  if (!isRecord(parsed)) throw new Error(`${file} must contain a JSON object`)
  const css = parsed['css']
  return {
    alias: stringMap(parsed['alias']),
    css: Array.isArray(css) ? css.filter((entry) => typeof entry === 'string') : [],
  }
}

/** How a seeded variant should name `target`, and whether the config covered it. */
export type Specifier = { text: string; aliased: boolean }

/**
 * The specifier a variant in `fromDir` should use to import `target`.
 *
 * An alias if the config has one that covers it — `@/ui/Card` — because that is
 * what the round is *for*: the config is the declared boundary between a mockup
 * and the repo it is describing. Otherwise a relative path, which works and is
 * ugly, and the ugliness is the point: `../../../../src/ui/Card` couples the
 * round to a directory layout that is free to move, and the fix is one line in
 * the config. The caller says so out loud rather than letting it pass.
 *
 * Longest prefix wins, so `{"@": "src", "@ui": "src/ui"}` resolves the way it
 * was meant rather than the way the object happens to be ordered.
 */
export function importSpecifier(target: string, fromDir: string, dir: string): Specifier {
  const root = hostRoot(dir)
  const { alias } = readUserConfig(dir)

  let best: { key: string; rel: string } | null = null
  for (const [key, value] of Object.entries(alias)) {
    const rel = path.relative(path.resolve(root, value), target)
    if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) continue
    if (best === null || key.length > best.key.length) best = { key, rel }
  }

  if (best !== null) return { text: `${best.key}/${posix(stripExt(best.rel))}`, aliased: true }

  const rel = posix(stripExt(path.relative(fromDir, target)))
  return { text: rel.startsWith('.') ? rel : `./${rel}`, aliased: false }
}

const posix = (value: string): string => value.split(path.sep).join('/')

/** Vite's default `resolve.extensions` puts these back; leaving them on breaks nothing but reads wrong. */
function stripExt(value: string): string {
  const ext = path.extname(value)
  return ['.ts', '.tsx', '.js', '.jsx'].includes(ext) ? value.slice(0, -ext.length) : value
}
