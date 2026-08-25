/**
 * Loose refs in the address bar.
 *
 * Every ref the CLI takes is loose — `checkout`, `checkout/v1`, `checkout/b` —
 * and the chrome is documented as addressable, so an agent is told to reach a
 * screen with a `goto` rather than a sequence of clicks. But the ids in `?p=` and
 * `?d=` are the full ones a manifest carries, `2026-08/checkout/v1/quiet-ledger`,
 * and anything shorter used to match nothing and fall through to the study
 * screen — then get written *back* to the address bar, so a wrong URL persisted
 * for the session and into any link copied out of it.
 *
 * So the same grammar as `resolveRef` in src/lib/paths.ts, resolved here instead.
 * It is a deliberate second copy rather than a shared module: that one reaches the
 * filesystem, and reads a `latest` the browser manifest does not carry. What has
 * to stay true of both is the shape of a ref — if the segments change there, they
 * change here.
 */
import type { ManifestStudy } from 'virtual:atelier-manifest'

const MONTH_RE = /^\d{4}-\d{2}$/
/**
 * What the round `atelier pick` writes is called. Exported because the chrome
 * has to recognise it in two places — this grammar, and the rounds rail, which
 * sets a word differently from a version number.
 */
export const SETTLED = 'final'

// `final` alongside `vN`: see VERSION_RE in `src/lib/paths.ts` for why the
// settled round sits outside the numbering. The two grammars move together.
const VERSION_RE = new RegExp(`^(?:v\\d+|${SETTLED})$`)

type Parts = {
  month: string | null
  slug: string
  round: string | null
  design: string | null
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
  const round = named !== undefined && VERSION_RE.test(named) ? named : null
  if (round !== null) parts = parts.slice(1)

  return { month, slug, round, design: parts[0] ?? null }
}

/**
 * The round a ref names. A ref without a round names the newest one, which is
 * what "the study" means everywhere else in the tool.
 */
function roundOf(studies: readonly ManifestStudy[], parts: Parts) {
  const study = studies.find(
    (p) => p.slug === parts.slug && (parts.month === null || p.month === parts.month),
  )
  if (study === undefined) return null
  return (
    (parts.round === null
      ? study.rounds.at(-1)
      : study.rounds.find((v) => v.name === parts.round)) ?? null
  )
}

/** Full round id, or null. An id that is already full resolves to itself. */
export function resolveRound(ref: string | null, studies: readonly ManifestStudy[]): string | null {
  if (ref === null) return null
  if (studies.some((p) => p.rounds.some((v) => v.id === ref))) return ref

  const parts = parse(ref)
  return parts === null ? null : (roundOf(studies, parts)?.id ?? null)
}

/**
 * Full design id, or null.
 *
 * A bare `?d=ledger` is the form worth getting right — it is what anyone types —
 * and it needs somewhere to look. The round from `?p=` if there is one, and
 * otherwise every round newest-first, because `studies` arrives in that order and
 * the newest reuse of a name is the one you meant.
 */
export function resolveDesign(
  ref: string | null,
  studies: readonly ManifestStudy[],
  roundId: string | null,
): string | null {
  if (ref === null) return null
  const all = studies.flatMap((p) => p.rounds)
  if (all.some((v) => v.designs.some((d) => d.id === ref))) return ref

  const parts = parse(ref)
  if (parts === null) return null

  // Two or more segments name a study, so read it as one and take the design.
  if (parts.design !== null || parts.round !== null || parts.month !== null) {
    const round = roundOf(studies, parts)
    if (round === null) return null
    const name = parts.design
    if (name === null) return null
    return round.designs.find((d) => d.name === name)?.id ?? null
  }

  // One segment: a design's name, looked for in the round we are already on.
  const named = parts.slug
  const here = all.find((v) => v.id === roundId)
  const inRound = here?.designs.find((d) => d.name === named)
  if (inRound !== undefined) return inRound.id

  for (const round of all) {
    const found = round.designs.find((d) => d.name === named)
    if (found !== undefined) return found.id
  }
  return null
}
