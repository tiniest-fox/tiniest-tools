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
import { messageOf } from '@tiniestfox/kit/errors'
import { isObject } from '@tiniestfox/kit/json'
import { addressProblem } from './gitAddress.ts'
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
 * `port` is for a host whose port differs per checkout — one Rails server per
 * worktree, each on its own port. It is a shell command, run in the checkout,
 * that prints the port; `url` writes `{port}` where it goes, and so may a
 * stylesheet. Nothing here fills it in: this is the file as written, and
 * `addressOf` is where the looked-up port turns it into an address. A config
 * with no `port` is an address already.
 *
 * `command` is what starts the server when nothing answers at `url`; null means
 * the person starts it themselves. When `port` was looked up, it runs with the
 * answer in `PORT`, so the server it starts listens where atelier looks.
 */
export type RemoteConfig = {
  url: string
  port: string | null
  command: string | null
  /** As written: relative to `url`, and `{port}` not yet filled in. */
  stylesheets: string[]
}

/**
 * Where the host is, once the port is known. What every reader of the config
 * past the lookup wants — the two routes, the manifest, the capture pass — and
 * deliberately the only shape they are handed, so none of them can read a `url`
 * with `{port}` still in it.
 */
export type HostAddress = {
  url: string
  /** Absolute URLs, resolved against `url` when they were written relative. */
  stylesheets: string[]
}

export const PORT_SLOT = '{port}'

/**
 * The config with `port` filled in. `port` is null exactly when the config has
 * no lookup — the caller had nothing to run — and then the text is used as
 * written, which `readRemote` has already checked holds no `{port}`.
 */
export function addressOf(config: RemoteConfig, port: string | null): HostAddress {
  const fill = (text: string): string => (port === null ? text : text.replaceAll(PORT_SLOT, port))
  const url = fill(config.url)
  return { url, stylesheets: config.stylesheets.map((entry) => new URL(fill(entry), url).href) }
}

/** The config file's name inside `.atelier/`. */
export const CONFIG = 'atelier.config.json'

/** A private R2 bucket. `account` is a Cloudflare account ID, needed when a login has several. */
export type BucketConfig = { in: 'r2'; bucket: string; account: string | null }

/**
 * Hidden refs on a git remote.
 *
 * `remote` is null for the repository's own. `confirmed` is the repository somebody agreed to
 * push studies to, as `repositoryAt` names it, and nothing is pushed to any other.
 */
export type RefsConfig = { in: 'refs'; remote: string | null; confirmed: string | null }

/**
 * Where this repository's studies are archived to: hidden refs in this clone, hidden refs on
 * a git remote, or a private R2 bucket.
 *
 * In the committed file rather than on each machine, so a teammate, an agent and a new
 * worktree all archive to the same place without being told.
 */
export type ArchiveConfig = { in: 'local' } | RefsConfig | BucketConfig

/** The escape hatch's answers, after the file has been read rather than trusted. */
export type UserConfig = {
  alias: Record<string, string>
  css: string[]
  /** Absent → this repo has no catalogue, which is the default and not an error. */
  catalogue: CatalogueConfig | null
  /** Absent → no design here renders on a host server, which is the default. */
  remoteComponent: RemoteConfig | null
  /** Absent → nothing here is archived, which is the default. */
  archive: ArchiveConfig | null
}

const NOTHING: UserConfig = {
  alias: {},
  css: [],
  catalogue: null,
  remoteComponent: null,
  archive: null,
}

/** Every string-valued entry, and nothing else. Both fields are paths. */
function stringMap(raw: unknown): Record<string, string> {
  if (!isObject(raw)) return {}
  return Object.fromEntries(
    Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  )
}

/** Optional escape hatch: `.atelier/atelier.config.json` opts into host repo internals. */
export function readUserConfig(dir: string): UserConfig {
  const file = path.join(dir, CONFIG)
  if (!fs.existsSync(file)) return NOTHING

  let parsed: unknown
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (err) {
    throw new Error(`could not parse ${file}: ${messageOf(err)}`, { cause: err })
  }

  if (!isObject(parsed)) throw new Error(`${file} must contain a JSON object`)
  const css = parsed['css']
  return {
    alias: stringMap(parsed['alias']),
    css: Array.isArray(css) ? css.filter((entry) => typeof entry === 'string') : [],
    catalogue: readCatalogue(parsed['catalogue'], file),
    remoteComponent: readRemote(parsed['remoteComponent'], file),
    archive: readArchive(parsed['archive'], file),
  }
}

/** Every string in an array, and nothing else. Mirrors `stringMap` above. */
function stringList(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((entry): entry is string => typeof entry === 'string') : []
}

/** Strings only, and an empty `include` is the same as having said nothing. */
function readCatalogue(raw: unknown, file: string): CatalogueConfig | null {
  if (raw === undefined) return null
  if (!isObject(raw)) throw new Error(`${file}: "catalogue" must be an object`)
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
 *
 * Checked with a stand-in port, because `URL` cannot parse `{port}` and the real
 * one is not known until a command has run. The two halves of the feature are
 * checked against each other here too: a `port` with nowhere to go is a lookup
 * whose answer would be thrown away, and a `{port}` with nothing to fill it is a
 * URL nothing will ever answer at. Either is a config that was half-written.
 */
function readRemote(raw: unknown, file: string): RemoteConfig | null {
  if (raw === undefined) return null
  if (!isObject(raw)) throw new Error(`${file}: "remoteComponent" must be an object`)
  const port = raw['port']
  if (port !== undefined && (typeof port !== 'string' || port.trim() === ''))
    throw new Error(
      `${file}: "remoteComponent.port" must be a shell command that prints the host's port`,
    )
  const url = raw['url']
  const parsed = typeof url === 'string' ? url.replaceAll(PORT_SLOT, '1') : ''
  if (
    typeof url !== 'string' ||
    !URL.canParse(parsed) ||
    !/^https?:$/.test(new URL(parsed).protocol)
  )
    throw new Error(
      `${file}: "remoteComponent.url" must be an http(s) URL, the endpoint that renders a component`,
    )
  const stylesheets = stringList(raw['stylesheets'])
  const slotted = [url, ...stylesheets].filter((entry) => entry.includes(PORT_SLOT))
  if (port === undefined && slotted.length > 0)
    throw new Error(
      `${file}: ${JSON.stringify(slotted[0])} writes ${PORT_SLOT} but there is no "remoteComponent.port" command to fill it`,
    )
  if (port !== undefined && !url.includes(PORT_SLOT))
    throw new Error(
      `${file}: "remoteComponent.port" is set but "remoteComponent.url" has no ${PORT_SLOT} for it to fill`,
    )
  const command = raw['command']
  if (command !== undefined && typeof command !== 'string')
    throw new Error(`${file}: "remoteComponent.command" must be a shell command`)
  return { url, port: port ?? null, command: command ?? null, stylesheets }
}

/** Which of the three places the file names, each checked in the file it was written in. */
function readArchive(raw: unknown, file: string): ArchiveConfig | null {
  if (raw === undefined) return null
  if (!isObject(raw)) throw new Error(`${file}: "archive" must be an object`)
  // A bucket came before the other two, so on its own it still means R2.
  if (raw['in'] === undefined) return readBucket(raw, file)
  if (raw['bucket'] !== undefined)
    throw new Error(`${file}: "archive" names a place with "in" and a "bucket" too — keep one`)
  if (raw['in'] === 'local') return { in: 'local' }
  if (raw['in'] !== 'refs')
    throw new Error(
      `${file}: "archive.in" must be "local" or "refs" — an R2 bucket is { "bucket": "<name>" }`,
    )
  const { remote, confirmed } = raw
  if (remote !== undefined && typeof remote !== 'string')
    throw new Error(`${file}: "archive.remote" must be a git URL`)
  const problem = remote === undefined ? null : addressProblem(remote)
  if (problem !== null) throw new Error(`${file}: "archive.remote" ${problem}`)
  if (confirmed !== undefined && typeof confirmed !== 'string')
    throw new Error(`${file}: "archive.confirmed" is written by atelier archive --confirm`)
  return { in: 'refs', remote: remote ?? null, confirmed: confirmed ?? null }
}

/** A name R2 would refuse is refused here. */
function readBucket(raw: Record<string, unknown>, file: string): BucketConfig {
  const { bucket, account } = raw
  if (typeof bucket !== 'string' || !isBucketName(bucket))
    throw new Error(
      `${file}: "archive.bucket" must be a bucket name — 3 to 63 lowercase letters, digits and hyphens`,
    )
  if (account !== undefined && (typeof account !== 'string' || account === ''))
    throw new Error(`${file}: "archive.account" must be a Cloudflare account ID`)
  return { in: 'r2', bucket, account: account ?? null }
}

/** Whether R2 would take this as a bucket's name. */
export const isBucketName = (text: string): boolean =>
  /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(text)

/** Writes down which repository studies may be pushed to, leaving the rest of the file alone. */
export function rememberConfirmed(dir: string, repository: string): void {
  const file = path.join(dir, CONFIG)
  const held: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (!isObject(held) || !isObject(held['archive'])) throw new Error(`${file} names no archive`)
  const next = { ...held, archive: { ...held['archive'], confirmed: repository } }
  fs.writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`)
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
