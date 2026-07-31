import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const PKG_ROOT = path.resolve(fileURLToPath(import.meta.url), '../../..')
export const APP_ROOT = path.join(PKG_ROOT, 'app')
export const TEMPLATES = path.join(PKG_ROOT, 'templates')

export const DIR = '.atelier'

/** Absolute path to the host repo's .atelier directory. */
export function atelierDir(cwd = process.cwd()) {
  return path.join(cwd, DIR)
}

/**
 * Walk up from cwd looking for an existing .atelier directory, so the CLI works
 * from a subdirectory of the host repo the same way git does.
 */
export function findAtelierDir(from = process.cwd()) {
  let dir = path.resolve(from)
  for (;;) {
    const candidate = path.join(dir, DIR)
    if (fs.existsSync(candidate)) return candidate
    const parent = path.dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

export function requireAtelierDir(from = process.cwd()) {
  const dir = findAtelierDir(from)
  if (!dir) {
    throw new Error(`no ${DIR}/ found here or in any parent. Run \`atelier init\` first.`)
  }
  return dir
}

/** The repo root that owns a given .atelier directory. */
export function hostRoot(dir) {
  return path.dirname(dir)
}

const MONTH_RE = /^\d{4}-\d{2}$/
const VERSION_RE = /^v(\d+)$/
const IGNORED_VARIANT = /^(_|shared\.|\.)/

/** Written into a round when it is scaffolded; see `readCreated`. */
export const ROUND_META = 'round.json'

export function currentMonth(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

export function slugify(name) {
  return String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function safeReaddir(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

/**
 * When a round was made, in ms, or 0 if it never said.
 *
 * `atelier new` records this at scaffold time because mtime cannot answer the
 * question: git rewrites files it checks out, so switching branches silently
 * restamps every design in the round as if you had just drawn it. The record is
 * the only creation time that survives the repo being used normally.
 *
 * There is deliberately no mtime fallback. Guessing from mtime is the behaviour
 * this replaced, and leaving it in as a backstop would mean a round quietly
 * drifts up the index instead of visibly having no date.
 */
function readCreated(versionDir) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(versionDir, ROUND_META), 'utf8'))
    const at = Date.parse(raw?.created)
    if (Number.isFinite(at)) return at
  } catch {
    /* absent, unreadable or malformed all mean the same thing: no record */
  }
  return 0
}

/** Record a round's creation time. Called once, when the round is scaffolded. */
export function writeCreated(versionDir, when = new Date()) {
  const file = path.join(versionDir, ROUND_META)
  fs.writeFileSync(file, JSON.stringify({ created: when.toISOString() }, null, 2) + '\n')
  return file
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
export function discover(dir) {
  const projects = []

  for (const monthEnt of safeReaddir(dir)) {
    if (!monthEnt.isDirectory() || !MONTH_RE.test(monthEnt.name)) continue
    const month = monthEnt.name

    for (const projEnt of safeReaddir(path.join(dir, month))) {
      if (!projEnt.isDirectory() || projEnt.name.startsWith('.')) continue
      const slug = projEnt.name
      const projectDir = path.join(dir, month, slug)
      const projectId = `${month}/${slug}`

      const versions = []
      for (const verEnt of safeReaddir(projectDir)) {
        if (!verEnt.isDirectory()) continue
        const match = VERSION_RE.exec(verEnt.name)
        if (!match) continue

        const versionDir = path.join(projectDir, verEnt.name)
        const versionId = `${projectId}/${verEnt.name}`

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
          .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))

        if (variants.length === 0) continue

        versions.push({
          id: versionId,
          name: verEnt.name,
          n: Number(match[1]),
          // A round is self-contained: its own designs, its own saved state,
          // its own shots. Nothing at the project level to keep in step.
          dir: versionDir,
          savedDir: path.join(versionDir, 'saved'),
          shotsDir: path.join(versionDir, '.shots'),
          created: readCreated(versionDir),
          variants,
        })
      }

      if (versions.length === 0) continue
      versions.sort((a, b) => a.n - b.n)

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
        latest: versions[versions.length - 1],
      })
    }
  }

  // Newest first, because the thing you just made is the thing you came back
  // for. Slug only breaks ties — two rounds scaffolded in the same millisecond.
  return projects.sort((a, b) => b.created - a.created || a.slug.localeCompare(b.slug))
}

/**
 * Look up a variant by its exact id.
 *
 * Ids are constructed in exactly one place — `discover` — so they should be
 * resolved in exactly one place too. Rebuilding a path by splitting the string
 * is how a save ends up in the wrong directory and still reports success.
 */
export function findVariant(projects, id) {
  for (const project of projects) {
    for (const version of project.versions) {
      const variant = version.variants.find((v) => v.id === id)
      if (variant) return { project, version, variant }
    }
  }
  return null
}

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
export function resolveRef(projects, ref) {
  if (!ref) return null
  const parts = ref.replace(/\.tsx$/, '').split('/').filter(Boolean)
  if (parts.length === 0) return null

  const month = MONTH_RE.test(parts[0]) ? parts.shift() : null
  const slug = parts.shift()
  if (!slug) return null

  // discover() sorts newest first, so the most recent reuse of a slug wins.
  const project = projects.find((p) => p.slug === slug && (!month || p.month === month))
  if (!project) return null

  let version = project.latest
  if (parts[0] && VERSION_RE.test(parts[0])) {
    const name = parts.shift()
    version = project.versions.find((v) => v.name === name)
    if (!version) return { project, version: null, variant: null, missing: name }
  }

  const variantName = parts.shift() ?? null
  const variant = variantName ? version.variants.find((v) => v.name === variantName) : null
  if (variantName && !variant) return { project, version, variant: null, missing: variantName }

  return { project, version, variant }
}

/** The directory the next round of a project would live in. */
export function nextVersion(project) {
  return project ? `v${project.latest.n + 1}` : 'v1'
}
