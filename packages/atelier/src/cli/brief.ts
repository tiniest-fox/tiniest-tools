import fs from 'node:fs'
import path from 'node:path'
import type { Browser } from 'playwright'
import { parseArgs } from '../lib/args.ts'
import { isRecord } from '../lib/json.ts'
import { discover, requireAtelierDir, resolveRef, type Version } from '../lib/paths.ts'
import { startServer } from '../vite/server.ts'
import { launch, readManifest, type VariantManifest } from './manifest.ts'

/**
 * What a round is, in the smallest number of tokens that still lets you carry on.
 *
 * A round on disk is ~140 KB, and reading it back after a context clear costs
 * more than writing the designs did. Almost none of that is the argument: the
 * argument is each design's claim, the knobs still in question, what the user
 * settled on, and what they said about it. That fits in a page, and this prints
 * exactly that page.
 *
 * Every line is read off disk or out of the running variant, so a brief cannot
 * drift from the round the way a remembered one would.
 */
type Design = VariantManifest & {
  variant: string
  saved: Record<string, unknown> | null
  lines: number
}

export async function brief(argv: string[], cwd: string): Promise<void> {
  const { flags, positional } = parseArgs(argv, { booleans: ['json'] })
  const dir = requireAtelierDir(cwd)
  const projects = discover(dir)

  const newest = projects[0]
  if (newest === undefined) throw new Error('no projects yet — run `atelier new <project>`')

  const ref = positional[0]
  const { version, slug, asked } = roundFrom(projects, ref)

  const { server, url } = await startServer({ dir, port: 0 })
  let browser: Browser | undefined
  const designs: Design[] = []

  try {
    browser = await launch()
    for (const variant of version.variants) {
      // Serial for the same reason `shot` is: one browser, and nothing here is
      // waiting on a human.
      // oxlint-disable-next-line eslint/no-await-in-loop
      const manifest = await readManifest(browser, url, variant.id)
      designs.push({
        ...manifest,
        variant: variant.name,
        saved: savedValues(version, variant.name),
        lines: fs.readFileSync(variant.file, 'utf8').split('\n').length,
      })
    }
  } finally {
    await browser?.close()
    await server.close()
  }

  if (flags['json'] === true) {
    const report = { round: version.id, asked, notes: notesOf(version), designs }
    console.log(JSON.stringify(report, null, 2))
    return
  }

  printBrief(slug, version, designs, asked)
}

/**
 * A ref always resolves to a round, and naming a variant marks it rather than
 * narrowing to it.
 *
 * Because the siblings are usually the point. In a round of thin variants the
 * alternatives *are* the design question, and they cost almost nothing to carry
 * — seven of them brief in about 1,500 tokens, so dropping six to save 1,300 is
 * trading the comparison for half a screenshot. What naming a variant should buy
 * is attention, not omission: `asked` says which one the question was about, and
 * the round is still there when the answer turns out to depend on it.
 */
function roundFrom(
  projects: ReturnType<typeof discover>,
  ref: string | undefined,
): { version: Version; slug: string; asked: string | null } {
  const newest = projects[0]
  if (newest === undefined) throw new Error('no projects yet — run `atelier new <project>`')
  if (ref === undefined) return { version: newest.latest, slug: newest.slug, asked: null }

  const found = resolveRef(projects, ref)
  if (found === null) throw new Error(`no project or variant matching "${ref}"`)
  if (found.missing !== null) {
    throw new Error(`"${found.missing}" is not in ${found.version?.id ?? found.project.id}`)
  }
  return { version: found.version, slug: found.project.slug, asked: found.variant?.name ?? null }
}

function savedValues(version: Version, name: string): Record<string, unknown> | null {
  const file = path.join(version.savedDir, `${name}.json`)
  if (!fs.existsSync(file)) return null
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (!isRecord(parsed)) return null
  // Saves written before the envelope existed are a bare values object. Both
  // shapes are on disk, and an old round is exactly the one needing a brief.
  const values = parsed['values']
  return isRecord(values) ? values : parsed
}

export function notesFile(version: Version): string {
  return path.join(version.dir, 'notes.md')
}

function notesOf(version: Version): string[] {
  const file = notesFile(version)
  if (!fs.existsSync(file)) return []
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
}

/** A scope's values read better as `{ size: 38 }` than as `[object Object]`. */
function show(value: unknown): string {
  if (isRecord(value)) {
    const pairs = Object.entries(value).map(([key, inner]) => `${key}: ${String(inner)}`)
    return `{ ${pairs.join(', ')} }`
  }
  return String(value)
}

function printBrief(slug: string, version: Version, designs: Design[], asked: string | null): void {
  const notes = notesOf(version)
  const count = `${designs.length} design${designs.length === 1 ? '' : 's'}`
  console.log(`\n  ${slug} / ${version.name}   ${count}`)
  // Said once at the top rather than only marked in the list, because the point
  // of naming a variant is to aim the next question at it.
  if (asked !== null) {
    const named = designs.find((design) => design.variant === asked)
    const title = typeof named?.meta['name'] === 'string' ? named.meta['name'] : asked
    console.log(`  asked about ${title} — the rest of the round is here for comparison`)
  }
  console.log()

  for (const design of designs) {
    const { meta } = design
    const title = typeof meta['name'] === 'string' ? meta['name'] : design.variant
    const mark = design.variant === asked ? '→ ' : asked === null ? '' : '  '
    console.log(`  ${mark}${title}  —  ${design.variant}.tsx, ${design.lines} lines`)
    if (typeof meta['claim'] === 'string') console.log(`    ${meta['claim']}`)
    if (typeof meta['why'] === 'string') console.log(`    ${meta['why']}`)

    const knobs = Object.entries(design.knobs)
    if (knobs.length === 0) {
      console.log(`    no knobs — nothing here is still in question`)
    } else {
      const saved = design.saved
      console.log(`    knobs${saved === null ? '' : '   (← what the user saved)'}`)
      for (const [key, knob] of knobs) {
        const chosen = saved?.[base(key)]
        const value = chosen === undefined ? undefined : reach(chosen, key)
        const moved = value !== undefined && show(value) !== show(knob.default)
        console.log(
          `      ${key.padEnd(20)} ${knob.type.padEnd(7)} ${show(knob.default)}${moved ? `   ← ${show(value)}` : ''}`,
        )
      }
    }

    if (design.injections.length > 0) {
      console.log(`    injects`)
      for (const rule of design.injections) {
        const landed = rule.hits === 0 ? 'never fired' : `${rule.hits}×`
        console.log(`      ${rule.label.padEnd(40)} ${landed}`)
      }
    }

    for (const issue of design.lint) console.log(`    ! ${issue}`)
    console.log()
  }

  if (notes.length > 0) {
    console.log(`  notes`)
    for (const line of notes) console.log(`    ${line}`)
    console.log()
  }
}

const base = (key: string): string => key.split('.')[0] ?? key

/** Saved values keep the manifest's shape, so a dotted knob reads one level in. */
function reach(saved: unknown, key: string): unknown {
  const dot = key.indexOf('.')
  if (dot < 0) return saved
  return isRecord(saved) ? saved[key.slice(dot + 1)] : undefined
}
