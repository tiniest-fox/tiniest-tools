import fs from 'node:fs'
import {
  type Diagnostic,
  diagnostics,
  fields,
  formatReport,
  heading,
  json,
  list,
  section,
  summary,
  table,
  WIDTH,
  wrap,
} from '@tiniestfox/kit/report'
import type { Browser } from 'playwright'
import { parseArgs } from '@tiniestfox/kit/args'
import { isObject } from '@tiniestfox/kit/json'
import { discover, requireAtelierDir, resolveRef, type Round } from '../lib/paths.ts'
import { noteLines } from '../lib/notes.ts'
import { savedValues } from '../lib/saved.ts'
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
    const report = {
      round: round.id,
      asked,
      notes: notesOf(round),
      designs,
      diagnostics: lintOf(designs),
    }
    console.log(json(report))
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
  if (isObject(value)) {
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
  if (!isObject(frame)) return 'widget'
  const width = typeof frame['width'] === 'number' ? frame['width'] : 360
  const ground = typeof frame['ground'] === 'string' ? `, on ${frame['ground']}` : ''
  return `widget · ${width} wide${ground}`
}

/** What a design's manifest said is wrong with it, as warnings at the design. */
const lintOf = (designs: Design[]): Diagnostic[] =>
  designs.flatMap((d) =>
    d.lint.map((message): Diagnostic => ({ level: 'warning', where: d.design, message })),
  )

function designSection(design: Design, asked: string | null): string[] {
  const { meta } = design
  const title = typeof meta['name'] === 'string' ? meta['name'] : design.design
  const body: string[] = []
  for (const said of [meta['claim'], meta['why']]) {
    if (typeof said === 'string') body.push(...wrap(said, WIDTH - 6))
  }
  /*
   * The scale, and how many specimens it produces. Both are structural facts about the
   * round that are otherwise only visible by opening the file — which is the thing a
   * cleared session is trying not to do, the same argument as `injections`. A brief that
   * lists six designs without saying which are pages and which are widgets describes the
   * wrong round.
   */
  const rows: [string, string][] = []
  if (design.specimens.length > 0) {
    rows.push(['specimens', `${design.specimens.length}: ${design.specimens.join(', ')}`])
  }
  if (rows.length > 0) body.push('', ...fields(rows))

  const knobs = Object.entries(design.knobs)
  if (knobs.length === 0) {
    body.push('', 'no knobs — nothing here is still in question')
  } else {
    // Saved values in a column of their own, only where the user moved one.
    const saved = design.saved
    const knobRows = knobs.map(([key, knob]) => {
      const chosen = saved?.[base(key)]
      const value = chosen === undefined ? undefined : reach(chosen, key)
      const moved = value !== undefined && show(value) !== show(knob.default)
      return [key, knob.type, show(knob.default), moved ? show(value) : '']
    })
    const header = ['knob', 'type', 'default', saved === null ? '' : 'saved']
    body.push('', ...table(header, knobRows))
  }
  if (design.injections.length > 0) {
    const rules = design.injections.map((rule) => [
      rule.label,
      rule.hits === 0 ? 'never fired' : `${rule.hits}×`,
    ])
    body.push('', ...table(['injects', 'landed'], rules))
  }
  return section(
    title,
    [
      design.design === asked ? 'asked about' : null,
      `${design.design}.tsx, ${design.lines} lines`,
      frameLine(meta['frame']),
    ],
    body,
  )
}

function printBrief(slug: string, round: Round, designs: Design[], asked: string | null): void {
  const count = `${designs.length} design${designs.length === 1 ? '' : 's'}`
  // Said once at the top as well as on its section, because the point of naming a design
  // is to aim the next question at it.
  const lines = [
    heading(
      `${slug} / ${round.name}`,
      count,
      asked === null ? null : `asked about ${asked}; the rest of the round is here for comparison`,
    ),
  ]
  for (const design of designs) lines.push(...designSection(design, asked))

  const notes = notesOf(round).map((line) => line.replace(/^- /, ''))
  if (notes.length > 0) lines.push(...section('notes', [], list(notes)))

  const found = lintOf(designs)
  if (found.length > 0) lines.push('', ...diagnostics(found))
  lines.push('', summary(`${slug} / ${round.name}`, found))
  console.log(formatReport(lines))
}

const base = (key: string): string => key.split('.')[0] ?? key

/** Saved values keep the manifest's shape, so a dotted knob reads one level in. */
function reach(saved: unknown, key: string): unknown {
  const dot = key.indexOf('.')
  if (dot < 0) return saved
  return isObject(saved) ? saved[key.slice(dot + 1)] : undefined
}
