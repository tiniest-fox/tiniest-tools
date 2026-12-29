import fs from 'node:fs'
import { UsageError } from '@tiniestfox/kit/errors'
import path from 'node:path'
import { asList, asString, parseArgs } from '@tiniestfox/kit/args'
import {
  currentMonth,
  discover,
  findAtelierDir,
  nextRound,
  PROOF,
  slugify,
  type Study,
  TEMPLATES,
} from '../lib/paths.ts'
import { ensureInit } from './init.ts'

const NAMES = 'abcdefghijklmnopqrstuvwxyz'

/** A design's file stem and the name it keeps in `meta`. */
type Seed = { stem: string; display: string }

/** "quiet-ledger" → "Quiet ledger". Mirrors titleCase in app/lib/controls.ts. */
function titleCase(text: string): string {
  return text.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase())
}

/**
 * Designs have names now, so their files should too. `--names` supersedes
 * `--count`; without it the a/b/c behaviour is unchanged. The filename gets
 * slugified, but the display name keeps whatever capitalisation was typed —
 * "Quiet Ledger" is the design's name, quiet-ledger.tsx is just where it lives.
 */
function seedsFrom(names: string[], count: string | undefined): Seed[] {
  const named = names
    .flatMap((entry) => entry.split(','))
    .map((entry) => ({ stem: slugify(entry), display: entry.trim() }))
    .filter((entry) => entry.stem !== '')

  if (named.length > 0) return named

  const n = Math.max(1, Math.min(NAMES.length, Number(count ?? 1)))
  return NAMES.slice(0, n)
    .split('')
    .map((letter) => ({ stem: letter, display: titleCase(letter) }))
}

/** What a study already holds: its rounds by name, and its references counted. */
function beside({ rounds, references }: Study): string {
  const held = references.length === 1 ? '1 reference' : `${references.length} references`
  const all = [...rounds.map(({ name }) => name), ...(references.length === 0 ? [] : [held])]
  return all.length === 0 ? 'a set with no references left' : all.join(', ')
}

export function newStudy(argv: string[], cwd: string): void {
  const { flags, positional } = parseArgs(argv, { booleans: ['empty'] })
  const raw = positional[0]
  if (raw === undefined) {
    throw new UsageError('usage: atelier new <study-name> [--count 3 | --names a,b,c] [--empty]')
  }

  const slug = slugify(raw)
  if (slug === '') throw new Error(`"${raw}" does not reduce to a usable name`)
  // `proof` already names the flat directory, and a study taking the slug would
  // shadow it in every loose ref — `proof/field` would resolve to one or the
  // other depending on which sorted first, and both would look right.
  if (slug === PROOF) {
    throw new Error(
      `"${PROOF}" is reserved — it names .atelier/${PROOF}/.\n` +
        `  A look at a component that already exists is \`atelier proof <path>\`.`,
    )
  }

  // Init is idempotent, so `atelier new` in a fresh repo is a single step — and
  // running it unconditionally means an existing repo also picks up a newer
  // atelier.ts and SKILL.md rather than keeping whatever it was set up with.
  const existing = findAtelierDir(cwd)
  const { dir } = ensureInit(existing === null ? cwd : path.dirname(existing))

  // Running `new` against a name that already exists *is* the "another round"
  // gesture — there is nothing else it could sensibly mean, and a mistyped name
  // makes a new study rather than colliding with one.
  const existingStudy = discover(dir).find((p) => p.slug === slug)
  const month = existingStudy?.month ?? currentMonth()
  const round = nextRound(existingStudy)
  const roundDir = path.join(dir, month, slug, round.dir)

  if (fs.existsSync(roundDir)) {
    throw new Error(`${month}/${slug}/${round.dir} already exists — add files to it directly`)
  }
  fs.mkdirSync(roundDir, { recursive: true })

  const seeds = seedsFrom(
    asList(flags['names']).map((entry) => String(entry)),
    asString(flags['count']),
  )
  const created: string[] = []

  if (flags['empty'] !== true) {
    const template = fs.readFileSync(path.join(TEMPLATES, 'design.tsx'), 'utf8')
    for (const { stem, display } of seeds) {
      const file = path.join(roundDir, `${stem}.tsx`)
      fs.writeFileSync(
        file,
        template
          .replaceAll('__NAME__', display)
          .replaceAll('__VARIANT__', stem)
          .replaceAll('__PROJECT__', raw),
      )
      created.push(file)
    }
  }

  const opening =
    existingStudy === undefined
      ? `${slug} ${round.name}`
      : `round ${round.name} of ${slug}, alongside ${beside(existingStudy)}`

  console.log(`\n  ${opening}`)
  console.log(`  ${path.relative(path.dirname(dir), roundDir)}\n`)
  for (const file of created) console.log(`    ${path.basename(file)}`)
  console.log(`\n  Edit those, then:  atelier dev\n`)
}
