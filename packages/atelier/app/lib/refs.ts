/**
 * Loose refs in the address bar.
 *
 * Every ref the CLI takes is loose — `checkout`, `checkout/v1`, `checkout/b` —
 * and the chrome is documented as addressable, so an agent is told to reach a
 * screen with a `goto` rather than a sequence of clicks. But the ids in `?p=` and
 * `?v=` are the full ones a manifest carries, `2026-08/checkout/v1/quiet-ledger`,
 * and anything shorter used to match nothing and fall through to the exploration
 * screen — then get written *back* to the address bar, so a wrong URL persisted
 * for the session and into any link copied out of it.
 *
 * So the same grammar as `resolveRef` in src/lib/paths.ts, resolved here instead.
 * It is a deliberate second copy rather than a shared module: that one reaches the
 * filesystem, and reads a `latest` the browser manifest does not carry. What has
 * to stay true of both is the shape of a ref — if the segments change there, they
 * change here.
 */
import type { ManifestProject } from 'virtual:atelier-manifest'

const MONTH_RE = /^\d{4}-\d{2}$/
const VERSION_RE = /^v\d+$/

type Parts = {
  month: string | null
  slug: string
  version: string | null
  variant: string | null
}

/** `2026-08/checkout/v1/b` — every segment optional except the slug. */
function parse(ref: string): Parts | null {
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

  const named = parts[0]
  const version = named !== undefined && VERSION_RE.test(named) ? named : null
  if (version !== null) parts = parts.slice(1)

  return { month, slug, version, variant: parts[0] ?? null }
}

/**
 * The round a ref names. A ref without a round names the newest one, which is
 * what "the exploration" means everywhere else in the tool.
 */
function versionOf(projects: readonly ManifestProject[], parts: Parts) {
  const project = projects.find(
    (p) => p.slug === parts.slug && (parts.month === null || p.month === parts.month),
  )
  if (project === undefined) return null
  return (
    (parts.version === null
      ? project.versions.at(-1)
      : project.versions.find((v) => v.name === parts.version)) ?? null
  )
}

/** Full round id, or null. An id that is already full resolves to itself. */
export function resolveRound(
  ref: string | null,
  projects: readonly ManifestProject[],
): string | null {
  if (ref === null) return null
  if (projects.some((p) => p.versions.some((v) => v.id === ref))) return ref

  const parts = parse(ref)
  return parts === null ? null : (versionOf(projects, parts)?.id ?? null)
}

/**
 * Full design id, or null.
 *
 * A bare `?v=ledger` is the form worth getting right — it is what anyone types —
 * and it needs somewhere to look. The round from `?p=` if there is one, and
 * otherwise every round newest-first, because `projects` arrives in that order and
 * the newest reuse of a name is the one you meant.
 */
export function resolveVariant(
  ref: string | null,
  projects: readonly ManifestProject[],
  roundId: string | null,
): string | null {
  if (ref === null) return null
  const all = projects.flatMap((p) => p.versions)
  if (all.some((v) => v.variants.some((d) => d.id === ref))) return ref

  const parts = parse(ref)
  if (parts === null) return null

  // Two or more segments name a project, so read it as one and take the design.
  if (parts.variant !== null || parts.version !== null || parts.month !== null) {
    const version = versionOf(projects, parts)
    if (version === null) return null
    const name = parts.variant
    if (name === null) return null
    return version.variants.find((d) => d.name === name)?.id ?? null
  }

  // One segment: a design's name, looked for in the round we are already on.
  const named = parts.slug
  const here = all.find((v) => v.id === roundId)
  const inRound = here?.variants.find((d) => d.name === named)
  if (inRound !== undefined) return inRound.id

  for (const version of all) {
    const found = version.variants.find((d) => d.name === named)
    if (found !== undefined) return found.id
  }
  return null
}
