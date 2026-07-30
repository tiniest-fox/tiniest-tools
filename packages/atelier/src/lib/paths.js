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
const IGNORED_VARIANT = /^(_|shared\.|\.)/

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
 * Discover every project and variant under .atelier.
 *
 * Shape: .atelier/<YYYY-MM>/<project>/<variant>.tsx
 * Returns projects newest-month-first, then alphabetical by project slug.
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

      const variants = safeReaddir(projectDir)
        .filter((f) => f.isFile() && f.name.endsWith('.tsx') && !IGNORED_VARIANT.test(f.name))
        .map((f) => {
          const name = f.name.replace(/\.tsx$/, '')
          return {
            name,
            basename: f.name,
            id: `${month}/${slug}/${name}`,
            file: path.join(projectDir, f.name),
          }
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))

      if (variants.length === 0) continue

      projects.push({
        id: `${month}/${slug}`,
        month,
        slug,
        title: slug.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()),
        dir: projectDir,
        savedDir: path.join(projectDir, 'saved'),
        // When you open the tool you almost always want what you were last
        // working on, which is a question about mtime rather than about the
        // alphabet. Missing stats sort oldest rather than throwing.
        updated: variants.reduce((newest, v) => {
          try {
            return Math.max(newest, fs.statSync(v.file).mtimeMs)
          } catch {
            return newest
          }
        }, 0),
        variants,
      })
    }
  }

  return projects.sort((a, b) => b.month.localeCompare(a.month) || a.slug.localeCompare(b.slug))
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
    const variant = project.variants.find((v) => v.id === id)
    if (variant) return { project, variant }
  }
  return null
}

/** Resolve a loose user reference ("checkout", "checkout/b", "2026-07/checkout/b"). */
export function resolveRef(projects, ref) {
  if (!ref) return null
  const parts = ref.replace(/\.tsx$/, '').split('/').filter(Boolean)

  const matchProject = (p) => {
    if (parts.length >= 3) return p.id === `${parts[0]}/${parts[1]}`
    if (parts.length === 2 && MONTH_RE.test(parts[0])) return p.id === ref
    return p.slug === parts[0]
  }

  const candidates = projects.filter(matchProject)
  if (candidates.length === 0) return null
  // Most recent month wins when a slug was reused across months.
  const project = candidates[0]

  let variantName = null
  if (parts.length >= 3) variantName = parts[2]
  else if (parts.length === 2 && !MONTH_RE.test(parts[0])) variantName = parts[1]

  const variant = variantName
    ? project.variants.find((v) => v.name === variantName)
    : null

  if (variantName && !variant) return { project, variant: null, missing: variantName }
  return { project, variant }
}
