import fs from 'node:fs'
import path from 'node:path'
import type { Browser } from 'playwright'
import { parseArgs } from '../lib/args.ts'
import { isRecord } from '../lib/json.ts'
import { discover, requireAtelierDir, resolveRef, type Round } from '../lib/paths.ts'
import { noteLines } from '../lib/notes.ts'
import { startServer } from '../vite/server.ts'
import { launch, readManifest, type DesignManifest } from './manifest.ts'

/**
 * What a round is, in the smallest number of tokens that still lets you carry on.
 *
 * A round on disk is ~140 KB, and reading it back after a context clear costs
 * more than writing the designs did. Almost none of that is the argument: the
 * argument is each design's claim, the knobs still in question, what the user
 * settled on, and what they said about it. That fits in a page, and this prints
 * exactly that page.
 *
 * Every line is read off disk or out of the running design, so a brief cannot
 * drift from the round the way a remembered one would.
 */
type Design = DesignManifest & {
  design: string
  saved: Record<string, unknown> | null
  lines: number
}

export async function brief(argv: string[], cwd: string): Promise<void> {
  const { flags, positional } = parseArgs(argv, { booleans: ['json'] })
  const dir = requireAtelierDir(cwd)
  const studies = discover(dir)

  const newest = studies[0]
  if (newest === undefined) throw new Error('no studies yet — run `atelier new <study>`')

  const ref = positional[0]
  const { round, slug, asked } = roundFrom(studies, ref)

  const { server, url, host } = await startServer({ dir, port: 0 })
  let browser: Browser | undefined
  const designs: Design[] = []

  try {
    // Not this command's failure when it rejects — see `check`: a design that
    // needs the host fails at the render stage with the reason, the rest run.
    await host.up.catch(() => {})
    browser = await launch()
    for (const design of round.designs) {
      // Serial for the same reason `shot` is: one browser, and nothing here is
      // waiting on a human.
      // oxlint-disable-next-line eslint/no-await-in-loop
      const manifest = await readManifest(browser, url, design.id)
      designs.push({
        ...manifest,
        design: design.name,
        saved: savedValues(round, design.name),
        lines: fs.readFileSync(design.file, 'utf8').split('\n').length,
      })
    }
  } finally {
    await browser?.close()
    await server.close()
  }

  if (flags['json'] === true) {
    const report = { round: round.id, asked, notes: notesOf(round), designs }
    console.log(JSON.stringify(report, null, 2))
    return
  }

  printBrief(slug, round, designs, asked)
}

/**
 * A ref always resolves to a round, and naming a design marks it rather than
 * narrowing to it.
 *
 * Because the siblings are usually the point. In a round of thin designs the
 * alternatives *are* the design question, and they cost almost nothing to carry
 * — seven of them brief in about 1,500 tokens, so dropping six to save 1,300 is
 * trading the comparison for half a screenshot. What naming a design should buy
 * is attention, not omission: `asked` says which one the question was about, and
 * the round is still there when the answer turns out to depend on it.
 */
function roundFrom(
  studies: ReturnType<typeof discover>,
  ref: string | undefined,
): { round: Round; slug: string; asked: string | null } {
  const newest = studies[0]
  if (newest === undefined) throw new Error('no studies yet — run `atelier new <study>`')
  if (ref === undefined) return { round: newest.latest, slug: newest.slug, asked: null }

  const found = resolveRef(studies, ref)
  if (found === null) throw new Error(`no study or design matching "${ref}"`)
  if (found.missing !== null) {
    throw new Error(`"${found.missing}" is not in ${found.round?.id ?? found.study.id}`)
  }
  return { round: found.round, slug: found.study.slug, asked: found.design?.name ?? null }
}

/**
 * What the user settled on, tolerant of both shapes ever written to disk.
 *
 * Shared with `atelier export`, which bakes these into the file it emits so the
 * designs open at the state that was chosen rather than at their defaults. One
 * reader of the envelope, so the two cannot disagree about what a save is.
 */
export function savedValues(round: Round, name: string): Record<string, unknown> | null {
  const file = path.join(round.savedDir, `${name}.json`)
  if (!fs.existsSync(file)) return null
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (!isRecord(parsed)) return null
  // Saves written before the envelope existed are a bare values object. Both
  // shapes are on disk, and an old round is exactly the one needing a brief.
  const values = parsed['values']
  return isRecord(values) ? values : parsed
}

/*
 * The same definition of "a note" the panel uses, rather than a second one here.
 *
 * This read the file as lines and called each a note, which is how a round with a
 * markdown document in its `notes.md` briefed as fifty. `src/lib/notes.ts` owns the
 * answer now — a note begins at `- ` and runs until the next one does — so the
 * brief and the panel cannot disagree about how many there are.
 */
const notesOf = noteLines

/** A scope's values read better as `{ size: 38 }` than as `[object Object]`. */
function show(value: unknown): string {
  if (isRecord(value)) {
    const pairs = Object.entries(value).map(([key, inner]) => `${key}: ${String(inner)}`)
    return `{ ${pairs.join(', ')} }`
  }
  return String(value)
}

/**
 * `meta.frame`, as one line — or null for a page, which is the default and the
 * thing a brief would be padding itself by saying six times.
 *
 * Read off the raw `meta` rather than through `frameOf`: that lives in `app/`
 * and `src/` may not import across the seam, and a second copy of a three-line
 * resolver is cheaper than the coupling. It only has to describe, not resolve.
 */
function frameLine(frame: unknown): string | null {
  if (frame === undefined || frame === 'page') return null
  if (frame === 'widget') return 'widget · 360 wide'
  if (!isRecord(frame)) return 'widget'
  const width = typeof frame['width'] === 'number' ? frame['width'] : 360
  const ground = typeof frame['ground'] === 'string' ? `, on ${frame['ground']}` : ''
  return `widget · ${width} wide${ground}`
}

function printBrief(slug: string, round: Round, designs: Design[], asked: string | null): void {
  const notes = notesOf(round)
  const count = `${designs.length} design${designs.length === 1 ? '' : 's'}`
  console.log(`\n  ${slug} / ${round.name}   ${count}`)
  // Said once at the top rather than only marked in the list, because the point
  // of naming a design is to aim the next question at it.
  if (asked !== null) {
    const named = designs.find((design) => design.design === asked)
    const title = typeof named?.meta['name'] === 'string' ? named.meta['name'] : asked
    console.log(`  asked about ${title} — the rest of the round is here for comparison`)
  }
  console.log()

  for (const design of designs) {
    const { meta } = design
    const title = typeof meta['name'] === 'string' ? meta['name'] : design.design
    const mark = design.design === asked ? '→ ' : asked === null ? '' : '  '
    console.log(`  ${mark}${title}  —  ${design.design}.tsx, ${design.lines} lines`)
    if (typeof meta['claim'] === 'string') console.log(`    ${meta['claim']}`)
    if (typeof meta['why'] === 'string') console.log(`    ${meta['why']}`)

    /*
     * The scale, and how many specimens it produces. Both are structural facts
     * about the round that are otherwise only visible by opening the file —
     * which is the thing a cleared session is trying not to do, the same
     * argument as `injections`. A brief that lists six designs without saying
     * which are pages and which are widgets describes the wrong round.
     */
    const shape = frameLine(meta['frame'])
    if (shape !== null) console.log(`    ${shape}`)
    if (design.specimens.length > 0) {
      console.log(`    ${design.specimens.length} specimens: ${design.specimens.join(', ')}`)
    }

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
