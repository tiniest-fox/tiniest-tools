import fs from 'node:fs'
import path from 'node:path'
import { asList, parseArgs } from '../lib/args.js'
import {
  currentMonth,
  discover,
  findAtelierDir,
  nextVersion,
  slugify,
  TEMPLATES,
  writeCreated,
} from '../lib/paths.js'
import { ensureInit } from './init.js'

const NAMES = 'abcdefghijklmnopqrstuvwxyz'

/** "quiet-ledger" → "Quiet ledger". Mirrors titleCase in app/lib/controls.ts. */
function titleCase(text) {
  return text.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase())
}

export async function newProject(argv, cwd) {
  const { flags, positional } = parseArgs(argv, { booleans: ['empty'] })
  const raw = positional[0]
  if (!raw) {
    throw new Error('usage: atelier new <project-name> [--count 3 | --names a,b,c] [--empty]')
  }

  const slug = slugify(raw)
  if (!slug) throw new Error(`"${raw}" does not reduce to a usable name`)

  // Init is idempotent, so `atelier new` in a fresh repo is a single step — and
  // running it unconditionally means an existing repo also picks up a newer
  // atelier.ts and SKILL.md rather than keeping whatever it was set up with.
  const existing = findAtelierDir(cwd)
  const { dir } = ensureInit(existing ? path.dirname(existing) : cwd)

  // Running `new` against a name that already exists *is* the "another round"
  // gesture — there is nothing else it could sensibly mean, and a mistyped name
  // makes a new project rather than colliding with one.
  const existingProject = discover(dir).find((p) => p.slug === slug)
  const month = existingProject?.month ?? currentMonth()
  const version = nextVersion(existingProject)
  const versionDir = path.join(dir, month, slug, version)

  if (fs.existsSync(versionDir)) {
    throw new Error(`${month}/${slug}/${version} already exists — add files to it directly`)
  }
  fs.mkdirSync(versionDir, { recursive: true })

  // Before the variants, so the round has a creation time even if writing the
  // designs fails halfway — a round that exists and cannot say when it was made
  // falls back to guessing at mtimes.
  writeCreated(versionDir)

  // Designs have names now, so their files should too. `--names` supersedes
  // `--count`; without it the a/b/c behaviour is unchanged. The filename gets
  // slugified, but `meta.name` keeps whatever capitalisation was typed —
  // "Quiet Ledger" is the design's name, quiet-ledger.tsx is just where it lives.
  const named = asList(flags.names)
    .flatMap((entry) => String(entry).split(','))
    .map((entry) => ({ stem: slugify(entry), display: String(entry).trim() }))
    .filter((entry) => entry.stem)

  const count = Math.max(1, Math.min(NAMES.length, Number(flags.count ?? 1)))
  const seeds =
    named.length > 0
      ? named
      : NAMES.slice(0, count)
          .split('')
          .map((letter) => ({ stem: letter, display: titleCase(letter) }))
  const created = []

  if (!flags.empty) {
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

  const opening = existingProject
    ? `round ${version} of ${slug}, alongside ${existingProject.versions.map((v) => v.name).join(', ')}`
    : `${slug} ${version}`
  console.log(`\n  ${opening}`)
  console.log(`  ${path.relative(path.dirname(dir), versionDir)}\n`)
  for (const file of created) console.log(`    ${path.basename(file)}`)
  console.log(`\n  Edit those, then:  atelier dev\n`)

  return { versionDir, created }
}
