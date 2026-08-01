import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const PKG_ROOT = path.resolve(fileURLToPath(import.meta.url), '../../..')
export const APP_ROOT = path.join(PKG_ROOT, 'app')
export const TEMPLATES = path.join(PKG_ROOT, 'templates')

/**
 * The two halves of injection, both resolved by src/vite/plugin.ts rather than
 * imported by anything: `JSX_SHIM` stands in for `react/jsx-runtime` in host-repo
 * files, and `INJECT_RUNTIME` is what a variant's `atelier` import re-exports.
 * Built here because that is where every path in this package is built.
 */
export const JSX_SHIM = path.join(APP_ROOT, 'lib', 'jsx-inject.ts')
export const INJECT_RUNTIME = path.join(APP_ROOT, 'lib', 'inject.ts')

export const DIR = '.atelier'

/** One design file. `id` is built here and nowhere else — see `findVariant`. */
export type Variant = {
  id: string
  name: string
  /** The filename, `quiet-ledger.tsx`. */
  basename: string
  file: string
}

/** One round of a project. Self-contained: its own designs, saves and shots. */
export type Version = {
  id: string
  /** "v1", "v2" — the round's name, which is not its directory name. */
  name: string
  n: number
  dir: string
  savedDir: string
  shotsDir: string
  /** Local midnight of the day the directory records, or 0 when it records none. */
  created: number
  variants: Variant[]
}

export type Project = {
  id: string
  /** The `YYYY-MM` directory it lives in. Storage, not ordering. */
  month: string
  slug: string
  title: string
  dir: string
  created: number
  /** Oldest round first, so `latest` is the last entry. */
  versions: Version[]
  latest: Version
}

/** Absolute path to the host repo's .atelier directory. */
export function atelierDir(cwd: string = process.cwd()): string {
  return path.join(cwd, DIR)
}

/**
 * Walk up from cwd looking for an existing .atelier directory, so the CLI works
 * from a subdirectory of the host repo the same way git does.
 */
export function findAtelierDir(from: string = process.cwd()): string | null {
  let dir = path.resolve(from)
  for (;;) {
    const candidate = path.join(dir, DIR)
    if (fs.existsSync(candidate)) return candidate
    const parent = path.dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

export function requireAtelierDir(from: string = process.cwd()): string {
  const dir = findAtelierDir(from)
  if (dir === null) {
    throw new Error(`no ${DIR}/ found here or in any parent. Run \`atelier init\` first.`)
  }
  return dir
}

/** The repo root that owns a given .atelier directory. */
export function hostRoot(dir: string): string {
  return path.dirname(dir)
}

const MONTH_RE = /^\d{4}-\d{2}$/
/**
 * `2026-07-30-v2` — a round, and the day it was made.
 *
 * The directory name is the record. Nothing has to be kept in step with it,
 * nothing can be force-added out of step with it, and git cannot rewrite it the
 * way it rewrites the mtimes this replaced.
 *
 * The date is optional so that rounds from before it was recorded still load.
 * They file under "Undated" rather than vanishing from the tool.
 */
const VERSION_RE = /^(?:(\d{4}-\d{2}-\d{2})-)?v(\d+)$/
const IGNORED_VARIANT = /^(_|shared\.|\.)/

export function currentMonth(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

export function currentDay(now: Date = new Date()): string {
  return `${currentMonth(now)}-${String(now.getDate()).padStart(2, '0')}`
}

export function slugify(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function safeReaddir(dir: string): fs.Dirent[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

/**
 * Local midnight of a `YYYY-MM-DD` directory stamp, in ms, or 0 for a round
 * whose directory carries no date.
 *
 * Midnight, not a time of day: the directory only claims a day, so every round
 * made on one day compares equal and the index falls through to sorting them by
 * name. There is deliberately no mtime fallback — guessing from mtime is the
 * behaviour this replaced.
 */
function createdFrom(stamp: string | undefined): number {
  if (stamp === undefined) return 0
  const [year, month, day] = stamp.split('-').map(Number)
  if (year === undefined || month === undefined || day === undefined) return 0
  const at = new Date(year, month - 1, day).getTime()
  return Number.isFinite(at) ? at : 0
}

/** Every round under one project directory, oldest first. Empty rounds are skipped. */
function readVersions(projectDir: string, projectId: string): Version[] {
  const versions: Version[] = []

  for (const verEnt of safeReaddir(projectDir)) {
    if (!verEnt.isDirectory()) continue
    const match = VERSION_RE.exec(verEnt.name)
    if (match === null) continue
    const [, stamp, digits] = match
    if (digits === undefined) continue
    const n = Number(digits)

    const versionDir = path.join(projectDir, verEnt.name)
    // The id names the round, not the directory holding it. A dated id would put
    // the date in every URL and every saved JSON, and re-dating a round by
    // renaming its directory would strand both.
    const versionId = `${projectId}/v${n}`

    const variants = safeReaddir(versionDir)
      .filter((f) => f.isFile() && f.name.endsWith('.tsx') && !IGNORED_VARIANT.test(f.name))
      .map((f) => {
        const name = f.name.replace(/\.tsx$/, '')
        return {
          name,
          basename: f.name,
          id: `${versionId}/${name}`,
          file: path.join(versionDir, f.name),
        }
      })
      .toSorted((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))

    if (variants.length === 0) continue

    versions.push({
      id: versionId,
      name: `v${n}`,
      n,
      // A round is self-contained: its own designs, its own saved state, its own
      // shots. Nothing at the project level to keep in step.
      dir: versionDir,
      savedDir: path.join(versionDir, 'saved'),
      shotsDir: path.join(versionDir, '.shots'),
      created: createdFrom(stamp),
      variants,
    })
  }

  return versions.toSorted((a, b) => a.n - b.n)
}

/**
 * Discover every project, round and variant under .atelier.
 *
 * Shape: .atelier/<YYYY-MM>/<project>/<vN>/<variant>.tsx
 *
 * The version level is always present, never inferred. A project that could
 * hold loose variants *and* round directories has two answers to "what is in
 * it", and every reader would have to agree on which one wins.
 *
 * Returns projects newest-month-first then alphabetical, rounds oldest-first.
 */
export function discover(dir: string): Project[] {
  const projects: Project[] = []

  for (const monthEnt of safeReaddir(dir)) {
    if (!monthEnt.isDirectory() || !MONTH_RE.test(monthEnt.name)) continue
    const month = monthEnt.name

    for (const projEnt of safeReaddir(path.join(dir, month))) {
      if (!projEnt.isDirectory() || projEnt.name.startsWith('.')) continue
      const slug = projEnt.name
      const projectDir = path.join(dir, month, slug)
      const projectId = `${month}/${slug}`

      const versions = readVersions(projectDir, projectId)
      const latest = versions.at(-1)
      if (latest === undefined) continue

      projects.push({
        id: projectId,
        month,
        slug,
        title: slug.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()),
        dir: projectDir,
        // An exploration is filed by its newest round, not its first: opening
        // another round is the gesture that says you are working on this again,
        // so it belongs with today's work rather than with the day it began.
        created: versions.reduce((newest, v) => Math.max(newest, v.created), 0),
        versions,
        latest,
      })
    }
  }

  // Newest first, because the thing you just made is the thing you came back
  // for. Slug only breaks ties — two rounds scaffolded in the same millisecond.
  return projects.toSorted((a, b) => b.created - a.created || a.slug.localeCompare(b.slug))
}

export type Located = { project: Project; version: Version; variant: Variant }

/**
 * Look up a variant by its exact id.
 *
 * Ids are constructed in exactly one place — `discover` — so they should be
 * resolved in exactly one place too. Rebuilding a path by splitting the string
 * is how a save ends up in the wrong directory and still reports success.
 */
export function findVariant(projects: Project[], id: string): Located | null {
  for (const project of projects) {
    for (const version of project.versions) {
      const variant = version.variants.find((v) => v.id === id)
      if (variant !== undefined) return { project, version, variant }
    }
  }
  return null
}

/**
 * What a loose ref resolved to. `missing` is the discriminant: a string names
 * the segment that did not exist, and the caller is expected to say so rather
 * than fall back to something near it — a bare ref already means "the latest
 * round", so a silent near-miss is indistinguishable from a hit.
 */
export type Resolved =
  | { project: Project; version: Version; variant: Variant | null; missing: null }
  | { project: Project; version: Version | null; variant: null; missing: string }

/**
 * Resolve a loose user reference. Each segment is optional except the slug:
 *
 *   checkout              latest round, no variant
 *   checkout/b            latest round, variant b
 *   checkout/v1           that round
 *   checkout/v1/b         that round, variant b
 *   2026-07/checkout/b    disambiguated by month
 *
 * A segment matching /^v\d+$/ is read as a round, so a variant may not be
 * named `v2` — a cost worth paying for refs that never need punctuation.
 */
export function resolveRef(projects: Project[], ref: string): Resolved | null {
  let parts = ref
    .replace(/\.tsx$/, '')
    .split('/')
    .filter(Boolean)

  const first = parts[0]
  const month = first !== undefined && MONTH_RE.test(first) ? first : null
  if (month !== null) parts = parts.slice(1)

  const slug = parts[0]
  if (slug === undefined) return null
  parts = parts.slice(1)

  // discover() sorts newest first, so the most recent reuse of a slug wins.
  const project = projects.find((p) => p.slug === slug && (month === null || p.month === month))
  if (project === undefined) return null

  const named = parts[0]
  let version = project.latest
  if (named !== undefined && VERSION_RE.test(named)) {
    parts = parts.slice(1)
    const found = project.versions.find((v) => v.name === named)
    if (found === undefined) return { project, version: null, variant: null, missing: named }
    version = found
  }

  const variantName = parts[0]
  if (variantName === undefined) return { project, version, variant: null, missing: null }

  const variant = version.variants.find((v) => v.name === variantName)
  if (variant === undefined) return { project, version, variant: null, missing: variantName }

  return { project, version, variant, missing: null }
}

/**
 * The next round of a project: `name` is what it is called, `dir` is where it
 * goes. They differ because the directory carries the day it was made, and only
 * the directory should — see VERSION_RE.
 */
export function nextVersion(
  project: Project | undefined,
  now: Date = new Date(),
): { name: string; dir: string } {
  const name = `v${project === undefined ? 1 : project.latest.n + 1}`
  return { name, dir: `${currentDay(now)}-${name}` }
}

/**
 * The round a command should write into, as a directory.
 *
 * A directory rather than a `Version` because `discover` only reports rounds
 * that already hold a design, and setting a round up *first* is a
 * reasonable way to start a closed-space one: bring the subject in, or wire the
 * injection, and then write the designs around it.
 * So a ref that discovery cannot see is looked for on disk before giving up.
 */
export function roundDirFrom(dir: string, projects: Project[], ref: string | undefined): string {
  if (ref !== undefined) {
    const found = resolveRef(projects, ref)
    if (found !== null && found.missing === null) return found.version.dir

    const onDisk = emptyRoundDir(dir, slugify(ref.split('/')[0] ?? ref))
    if (onDisk !== null) return onDisk
    throw new Error(`no project or round matching "${ref}"`)
  }

  const newest = projects[0]
  if (newest === undefined) throw new Error('no projects yet — run `atelier new <project>` first')
  return newest.latest.dir
}

/** The newest round of a project that `discover` skipped because it holds no designs yet. */
function emptyRoundDir(dir: string, slug: string): string | null {
  const months = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{4}-\d{2}$/.test(entry.name))
    .map((entry) => entry.name)
    .toSorted()
    .toReversed()

  for (const month of months) {
    const project = path.join(dir, month, slug)
    if (!fs.existsSync(project)) continue
    const rounds = fs
      .readdirSync(project, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /v\d+$/.test(entry.name))
      .map((entry) => entry.name)
      .toSorted()
    const latest = rounds.at(-1)
    if (latest !== undefined) return path.join(project, latest)
  }
  return null
}
