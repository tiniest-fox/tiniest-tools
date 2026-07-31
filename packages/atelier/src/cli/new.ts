import fs from 'node:fs'
import path from 'node:path'
import { asList, asString, parseArgs } from '../lib/args.ts'
import {
  currentMonth,
  discover,
  findAtelierDir,
  nextVersion,
  slugify,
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

export function newProject(argv: string[], cwd: string): void {
  const { flags, positional } = parseArgs(argv, { booleans: ['empty'] })
  const raw = positional[0]
  if (raw === undefined) {
    throw new Error('usage: atelier new <project-name> [--count 3 | --names a,b,c] [--empty]')
  }

  const slug = slugify(raw)
  if (slug === '') throw new Error(`"${raw}" does not reduce to a usable name`)

  // Init is idempotent, so `atelier new` in a fresh repo is a single step — and
  // running it unconditionally means an existing repo also picks up a newer
  // atelier.ts and SKILL.md rather than keeping whatever it was set up with.
  const existing = findAtelierDir(cwd)
  const { dir } = ensureInit(existing === null ? cwd : path.dirname(existing))

  // Running `new` against a name that already exists *is* the "another round"
  // gesture — there is nothing else it could sensibly mean, and a mistyped name
  // makes a new project rather than colliding with one.
  const existingProject = discover(dir).find((p) => p.slug === slug)
  const month = existingProject?.month ?? currentMonth()
  const version = nextVersion(existingProject)
  const versionDir = path.join(dir, month, slug, version.dir)

  if (fs.existsSync(versionDir)) {
    throw new Error(`${month}/${slug}/${version.dir} already exists — add files to it directly`)
  }
  fs.mkdirSync(versionDir, { recursive: true })

  const seeds = seedsFrom(
    asList(flags['names']).map((entry) => String(entry)),
    asString(flags['count']),
  )
  const created: string[] = []

  if (flags['empty'] !== true) {
    const template = fs.readFileSync(path.join(TEMPLATES, 'variant.tsx'), 'utf8')
    for (const { stem, display } of seeds) {
      const file = path.join(versionDir, `${stem}.tsx`)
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
    existingProject === undefined
      ? `${slug} ${version.name}`
      : `round ${version.name} of ${slug}, alongside ${existingProject.versions.map((v) => v.name).join(', ')}`

  console.log(`\n  ${opening}`)
  console.log(`  ${path.relative(path.dirname(dir), versionDir)}\n`)
  for (const file of created) console.log(`    ${path.basename(file)}`)
  console.log(`\n  Edit those, then:  atelier dev\n`)
}
