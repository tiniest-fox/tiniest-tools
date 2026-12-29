import fs from 'node:fs'
import path from 'node:path'
import { discover, findAtelierDir, proofStudy, type Study } from '../lib/paths.ts'

/** Local calendar day as `YYYY-MM-DD`. Mirrors dayKey in app/ui/Index.tsx. */
function dayKey(ms: number): string {
  const date = new Date(ms)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, '0')}`
}

const DORMANT_DAYS = 90

/**
 * How much of this has not been touched in a season — and only here.
 *
 * **It says nothing about whether any of it should go.** Age is a bad predicate
 * for that: a round's value does not decay on a schedule, and the ones worth
 * keeping longest are the ones a shipped comment points at, which a calendar
 * would cut first. Ninety days is a rough number and nothing depends on it being
 * the right one, which is exactly why it is safe to print — a hint costs nothing
 * when it is wrong, and a deletion does not.
 *
 * **It lives in `list` rather than on every command**, which was the decision
 * worth making. A standing line appended to `shot` and `read` and `check` becomes
 * wallpaper inside a week, and the channel it devalues is the one real findings
 * print on. Here the whole set is already on screen and the reader came to look
 * at it, so a closing count is context rather than an interruption.
 *
 * `created` is the *newest* round of a study, so this counts studies nobody has
 * opened since — not studies that were started long ago and are still live.
 */
function dormantLine(studies: Study[]): string | null {
  const cutoff = Date.now() - DORMANT_DAYS * 24 * 60 * 60 * 1000
  const n = studies.filter((s) => s.created > 0 && s.created < cutoff).length
  if (n === 0) return null
  return `  ${n} of ${studies.length} studies untouched for ${DORMANT_DAYS} days — see \`atelier prune\``
}

export function list(_argv: string[], cwd: string): void {
  const dir = findAtelierDir(cwd)
  if (dir === null) {
    console.log('\n  no .atelier here — run `atelier new <study>` to start one\n')
    return
  }

  const studies = discover(dir)
  const proof = proofStudy(dir)
  if (studies.length === 0 && proof === null) {
    console.log(`\n  ${path.relative(cwd, dir) || dir} is empty — run \`atelier new <study>\`\n`)
    return
  }

  console.log()
  const today = dayKey(Date.now())
  let day: string | null = null
  for (const study of studies) {
    // discover() returns newest-created-first, so each day appears once and in
    // order — the same grouping the index draws, in the same sequence.
    const key = dayKey(study.created)
    if (key !== day) {
      day = key
      console.log(`  ${key}${key === today ? '  today' : ''}`)
    }
    console.log(`    ${study.slug}`)
    if (study.references.length > 0) {
      console.log(
        `      inspiration  ${study.references.length} — atelier inspiration read ${study.slug}`,
      )
    }
    for (const round of study.rounds) {
      // The round you would get from a bare ref, called out so the default is
      // visible rather than something you have to know.
      const latest = round === study.latest && study.rounds.length > 1 ? '  ←' : ''
      console.log(`      ${round.name}${latest}`)
      for (const design of round.designs) {
        const saved = path.join(round.savedDir, `${design.name}.json`)
        const mark = fs.existsSync(saved) ? '  saved' : ''
        console.log(`        ${design.name}${mark}`)
      }
    }
  }

  /*
   * A trailing block of its own, deliberately outside the day loop above: a
   * proof records no day, and `dayKey(0)` is "1970-01-01" — a heading that
   * would be read as a bug rather than as "undated".
   *
   * It is listed at all because this is the only *command* that would ever
   * mention a proof again — the gallery has a Proofs entry in its spine with a
   * count on it, and that is the whole of the rest. One left behind still
   * renders, and "what exists" is the question this command answers.
   */
  if (proof !== null) {
    console.log(`  proof`)
    for (const design of proof.latest.designs) {
      console.log(`    ${design.name}`)
    }
  }

  const dormant = dormantLine(studies)
  if (dormant !== null) console.log(`\n${dormant}`)
  console.log()
}
