/**
 * `.atelier/atelier.config.json` — the escape hatch, and what it implies about
 * how a round names a file in the host repo.
 *
 * Lives here rather than in src/vite/ because two callers need it now and they
 * are on opposite sides of the tool: the Vite config turns `alias` into resolver
 * entries, and `atelier inject` has to write an import specifier into a seeded
 * design that resolves the same way the server will.
 */
import fs from 'node:fs'
import path from 'node:path'
import { messageOf } from './errors.ts'
import { isRecord } from './json.ts'
import { hostRoot } from './paths.ts'

/**
 * Where the catalogue looks, and what it is told to leave alone.
 *
 * `include` is the only required part: paths relative to the repo root, walked for
 * exported components. There is no list of components anywhere — a catalogue that names
 * its entries is a catalogue somebody has to maintain, and the whole argument for this
 * shape is that nobody does.
 *
 * `exclude` is the cheapest thing in the file on purpose. A component whose props cannot
 * be derived breaks loudly, and on a repo with a few of those the first useful day
 * depends on being able to say so in one line.
 */
export type CatalogueConfig = {
  include: string[]
  exclude: string[]
  /**
   * A component every entry is rendered inside — the providers a host needs before any of
   * its components will run at all.
   *
   * **Declared, not discovered**, which is the opposite of how fixtures are found and for
   * a reason that generalises: fixtures are many and scattered, so a filename convention
   * is the only thing that scales, while there is exactly one wrapper and it is app-wide,
   * so naming it costs a line and removes every ambiguity a walk would introduce — no
   * magic filename, no rule about what happens when two turn up, and a config you can read
   * to find out whether a wrapper exists at all.
   *
   * It must **supply context and draw nothing.** Every entry renders inside it, so a
   * wrapper that adds chrome silently reframes all of them, and showing the component
   * unadorned is what the catalogue is for. The trap is real and specific: reaching for
   * the app's own router usually means reaching for its root route, which is usually the
   * app's chrome.
   */
  wrapper: string | null
}

/**
 * A server in the host repo that renders components atelier cannot import — a
 * Rails ViewComponent, say — for `RemoteComponent` (`app/lib/remote.tsx`).
 *
 * `url` is the endpoint itself, not the server's root: the frame POSTs
 * `{ component, props }` there, through the dev server, and gets an HTML
 * fragment back. Its origin is also what a root-relative `/assets/…` in that
 * fragment, and each entry in `stylesheets`, resolves against — a Rails
 * `image_tag` emits the path it would emit on any page, and the host endpoint
 * should not have to know it is being rendered somewhere else.
 *
 * `command` is what starts the server when nothing answers at `url`; null means
 * the person starts it themselves.
 */
export type RemoteConfig = {
  url: string
  command: string | null
  /** Absolute URLs, resolved against `url` when they were written relative. */
  stylesheets: string[]
}

/** The escape hatch's answers, after the file has been read rather than trusted. */
export type UserConfig = {
  alias: Record<string, string>
  css: string[]
  /** Absent → this repo has no catalogue, which is the default and not an error. */
  catalogue: CatalogueConfig | null
  /** Absent → no design here renders on a host server, which is the default. */
  remoteComponent: RemoteConfig | null
}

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
  if (!fs.existsSync(file)) return { alias: {}, css: [], catalogue: null, remoteComponent: null }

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
    catalogue: readCatalogue(parsed['catalogue'], file),
    remoteComponent: readRemote(parsed['remoteComponent'], file),
  }
}

/** Every string in an array, and nothing else. Mirrors `stringMap` above. */
function stringList(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((entry): entry is string => typeof entry === 'string') : []
}

/** Strings only, and an empty `include` is the same as having said nothing. */
function readCatalogue(raw: unknown, file: string): CatalogueConfig | null {
  if (raw === undefined) return null
  if (!isRecord(raw)) throw new Error(`${file}: "catalogue" must be an object`)
  const include = stringList(raw['include'])
  if (include.length === 0)
    throw new Error(`${file}: "catalogue" needs at least one "include" path`)
  const wrapper = raw['wrapper']
  if (wrapper !== undefined && typeof wrapper !== 'string')
    throw new Error(`${file}: "catalogue.wrapper" must be a path to a component`)
  return {
    include,
    exclude: stringList(raw['exclude']),
    wrapper: wrapper ?? null,
  }
}

/**
 * `url` is checked here rather than where it is first fetched, because the first
 * fetch happens inside a dev-server route answering a frame — the wrong place to
 * learn that the config holds `localhost:3000` with no scheme.
 */
function readRemote(raw: unknown, file: string): RemoteConfig | null {
  if (raw === undefined) return null
  if (!isRecord(raw)) throw new Error(`${file}: "remoteComponent" must be an object`)
  const url = raw['url']
  if (typeof url !== 'string' || !URL.canParse(url) || !/^https?:$/.test(new URL(url).protocol))
    throw new Error(
      `${file}: "remoteComponent.url" must be an http(s) URL, the endpoint that renders a component`,
    )
  const command = raw['command']
  if (command !== undefined && typeof command !== 'string')
    throw new Error(`${file}: "remoteComponent.command" must be a shell command`)
  return {
    url,
    command: command ?? null,
    stylesheets: stringList(raw['stylesheets']).map((entry) => new URL(entry, url).href),
  }
}

/** How a seeded design should name `target`, and whether the config covered it. */
export type Specifier = { text: string; aliased: boolean }

/**
 * The specifier a design in `fromDir` should use to import `target`.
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
