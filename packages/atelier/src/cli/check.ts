import path from 'node:path'
import {
  type Diagnostic,
  diagnostics,
  json,
  formatReport,
  summary,
  table,
} from '@tiniestfox/kit/report'
import type { Browser, Page } from 'playwright'
import { parseArgs } from '@tiniestfox/kit/args'
import { isObject } from '@tiniestfox/kit/json'
import {
  discover,
  requireAtelierDir,
  resolveRef,
  withProof,
  type Design,
  type Round,
} from '../lib/paths.ts'
import { findRunning } from '../lib/running.ts'
import { startServer } from '../vite/server.ts'
import { launch, watchPage } from './manifest.ts'
import { problemsOf } from './problems.ts'

/**
 * Is anything actually broken? The one command here that fails.
 *
 * `atelier read` reports and `atelier shot` shows; neither rules on anything, and
 * that is right for questions with taste in them — contrast, clipping, whether a
 * layout is any good. It is wrong for questions with an answer. A design that
 * throws, a manifest that no longer matches the harness, a knob wired to nothing:
 * none of those are judgement calls, and none of them announce themselves. This is
 * where they fail.
 *
 * **Ordered, and it stops at the first stage that fails.** That is the whole
 * design, not a detail of it. Both were found the same afternoon in this repo's own
 * `.atelier/`: a round that renders a `TypeError` reports *every* knob as dead,
 * because nothing is on screen for a knob to move; a round whose manifest predates
 * the current control types reports every knob as dead for the same reason one step
 * up. Swept blind, one root cause becomes twenty findings — and a wall of findings
 * with one real cause is exactly how a gate earns a reputation for crying wolf and
 * gets switched off.
 *
 * So: did it render, then is the manifest valid, then do the knobs do anything. Each
 * stage is only asked when the one before it passed.
 */

/** What one design was found to be wrong with, in the order the stages run. */
type Verdict = {
  design: Design
  stage: 'render' | 'manifest' | 'knobs' | 'ok'
  problems: string[]
  /** Knobs that moved nothing anywhere, when the sweep got to run. */
  dead: string[]
  /** How many knobs were swept, for saying what the silence covers. */
  swept: number
}

export async function check(argv: string[], cwd: string): Promise<void> {
  const { flags, positional } = parseArgs(argv, { booleans: ['json'] })
  const dir = requireAtelierDir(cwd)

  // Appended, so `studies[0]` still means the newest real round and a bare
  // `atelier check` still checks what you are working in.
  const studies = withProof(dir, discover(dir))
  const newest = studies[0]
  if (newest === undefined) throw new Error('no designs found — run `atelier new <study>` first')

  const targets = targetsOf(studies, positional[0], newest.latest)

  const running = await findRunning(dir)
  const booted = running === null ? await startServer({ dir, port: 0 }) : null
  const baseUrl = running ?? booted?.url ?? ''

  let browser: Browser | undefined
  const verdicts: Verdict[] = []

  try {
    // A gallery that was already running brought its host up long ago; one
    // booted here has a host that may still be starting, and a page opened
    // before it answers would spend the ready timeout waiting on the wrong thing.
    // A host that did not come up is not this command's failure: the designs
    // that render a `RemoteComponent` fail at the render stage with the reason,
    // and the rest are checked as they would be with no host configured.
    await booted?.host.up.catch(() => {})
    browser = await launch()
    for (const design of targets) {
      // oxlint-disable-next-line eslint/no-await-in-loop
      verdicts.push(await checkDesign(browser, baseUrl, design))
    }
  } finally {
    await browser?.close()
    await booted?.server.close()
  }

  const found = verdicts.flatMap(diagnosticsOf)
  if (flags['json'] === true) {
    const designs = verdicts.map(({ design, ...rest }) => ({ id: design.id, ...rest }))
    console.log(json({ designs, diagnostics: found }))
  } else {
    print(verdicts, found)
  }

  // The point of the command. Anything that is not `ok` is determinate and wrong.
  if (verdicts.some((verdict) => verdict.stage !== 'ok')) process.exitCode = 1
}

function targetsOf(
  studies: ReturnType<typeof discover>,
  ref: string | undefined,
  fallback: Round,
): Design[] {
  if (ref === undefined) return fallback.designs

  const found = resolveRef(studies, ref)
  if (found === null) throw new Error(`no study or design matching "${ref}"`)
  if (found.missing !== null) {
    throw new Error(`"${found.missing}" is not in ${found.round?.id ?? found.study.id}`)
  }
  return found.design === null ? found.round.designs : [found.design]
}

declare const window: {
  __atelierErrors?: string[]
  __atelierLint?: string[]
  __atelierManifest?: { controls?: unknown }
  __atelierInject?: { missed?: string[] }
  __atelierSet?: (values: unknown) => void
  __atelierSettle?: () => Promise<void>
  __atelierFingerprint?: () => number
}

async function checkDesign(browser: Browser, baseUrl: string, design: Design): Promise<Verdict> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const watched = watchPage(page)
  const verdict: Verdict = { design, stage: 'ok', problems: [], dead: [], swept: 0 }

  try {
    await page.goto(`${baseUrl}/frame.html?d=${encodeURIComponent(design.id)}`, {
      waitUntil: 'load',
    })
    const ready = await page
      .waitForSelector('html[data-atelier-ready]', { timeout: 15_000 })
      .then(() => true)
      .catch(() => false)
    await page.waitForTimeout(150)

    const found = await page
      .evaluate(() => ({
        errors: window.__atelierErrors ?? [],
        lint: window.__atelierLint ?? [],
        missed: window.__atelierInject?.missed ?? [],
        controls: window.__atelierManifest?.controls ?? null,
      }))
      .catch(() => ({ errors: [], lint: [], missed: [], controls: null }))

    /*
     * Stages 1 and 2 — is anything on screen, and does the manifest still mean
     * anything. Both are `problemsOf`, which every command that renders a design
     * shares so that all three say the same thing about the same page.
     */
    const problems = problemsOf({
      ready,
      errors: found.errors,
      lint: found.lint,
      missed: found.missed,
      watched,
    })
    if (problems.stage !== 'ok') {
      return { ...verdict, stage: problems.stage, problems: problems.lines }
    }

    /*
     * Stage 3 — does each knob move anything, anywhere.
     *
     * The check this tool has wanted since a round recorded a value silently
     * failing to apply. Every knob is set off its default and the whole render is
     * fingerprinted; one that comes back identical did nothing at all.
     *
     * "Anywhere" is the standard, and it is deliberately weak — a knob that only
     * moves one specimen of seven is doing its job, so the sweep runs against the
     * design's whole document rather than per specimen.
     */
    const { dead, swept, broke } = await sweep(page, found.controls)
    if (broke !== null) {
      // The render stage again, through the same ordering, so the message reads
      // as it would had the design failed on load — plus which value did it.
      const failed = problemsOf({
        ready: true,
        errors: broke.errors,
        lint: [],
        missed: [],
        watched,
      })
      const at =
        broke.value === null ? `enabling "${broke.knob}"` : `"${broke.knob}" = ${broke.value}`
      return {
        ...verdict,
        stage: 'render',
        problems: [`with ${at}, the design stopped rendering:`, ...failed.lines],
      }
    }
    if (dead.length > 0) {
      return {
        ...verdict,
        stage: 'knobs',
        swept,
        dead,
        problems: dead.map(
          (knob) =>
            `knob "${knob}" moves nothing anywhere — read it in the design, or drop it from \`controls\``,
        ),
      }
    }
    return { ...verdict, swept }
  } finally {
    await page.close()
  }
}

/**
 * `broke` is the knob whose value made the design stop rendering, with what the
 * frame said about it. A knob is judged only against a design that is on screen:
 * a host answering an error for `size=sm` is a render failure at that value, and
 * calling it a dead knob would bury the one sentence that names the server.
 */
type Broke = { knob: string; value: string | null; errors: string[] }
type Swept = { dead: string[]; swept: number; broke: Broke | null }

/**
 * Set every knob off its default and see whether the render changes.
 *
 * **One `evaluate`, not one per knob.** The frame exposes `__atelierSet`, which
 * flushes synchronously, so setting and measuring is a straight loop inside the
 * page with no navigation and no frame to wait for. Measured on the widest design
 * in this repo — 27 knobs — this is about 60 ms. Doing it by reloading with `?s=`
 * was 5.1 seconds, and that number is why the sweep was nearly cut for being
 * expensive.
 *
 * **And `__atelierSettle` after every set.** A `RemoteComponent` answers a knob
 * with a round trip to the host's server, so the DOM `flushSync` leaves behind is
 * the one from *before* the answer — measuring it would read every such knob as
 * dead when the old HTML stays, or as live when a placeholder replaces it, and
 * neither is what the server did with the parameter. The wait resolves in the
 * same tick for a design with nothing in flight, so the number above holds.
 */
async function sweep(page: Page, controls: unknown): Promise<Swept> {
  const empty: Swept = { dead: [], swept: 0, broke: null }
  if (!isObject(controls)) return empty

  /*
   * Everything below runs *in the browser*: `page.evaluate` serialises this
   * function and the page executes it, so nothing here can be hoisted to module
   * scope, import a helper, or close over anything from this file. That is what the
   * three rules below would otherwise ask for, and each would break it.
   */
  /* oxlint-disable unicorn/consistent-function-scoping -- serialised into the page; cannot be hoisted */
  /* oxlint-disable typescript/no-unsafe-type-assertion -- no validator reachable inside the page */
  return page
    .evaluate(async (raw: Record<string, unknown>) => {
      const apply = window.__atelierSet
      const measure = window.__atelierFingerprint
      const settle = window.__atelierSettle ?? (() => Promise.resolve())
      if (apply === undefined || measure === undefined) return { dead: [], swept: 0, broke: null }
      /*
       * Stage 1 has already read `__atelierErrors` and found nothing, so anything
       * on it after a settle arrived with the value just set. Read from the
       * window each time rather than held: `report` replaces nothing, it pushes.
       */
      const seen = window.__atelierErrors?.length ?? 0
      const broken = (knob: string, value: string | null): Broke | null => {
        const errors = window.__atelierErrors ?? []
        return errors.length > seen ? { knob, value, errors: errors.slice(seen) } : null
      }

      type Knob = { path: string; control: Record<string, unknown> }

      /**
       * A manifest entry that is a control, or null for a scope holding them.
       *
       * The shape says which is which and nothing declares it — a root entry naming
       * a `type` is a control, anything else is a scope. Same rule as `flatten` in
       * `src/cli/manifest.ts`, restated because nothing outside this page is
       * reachable from inside it.
       */
      const asControl = (node: unknown): Record<string, unknown> | null => {
        if (typeof node !== 'object' || node === null) return null
        const record: Record<string, unknown> = Object.fromEntries(Object.entries(node))
        return typeof record['type'] === 'string' ? record : null
      }

      const knobs: Knob[] = []
      for (const [key, node] of Object.entries(raw)) {
        const own = asControl(node)
        if (own !== null) {
          knobs.push({ path: key, control: own })
          continue
        }
        if (typeof node !== 'object' || node === null) continue
        for (const [inner, child] of Object.entries(node)) {
          const control = asControl(child)
          if (control !== null) knobs.push({ path: `${key}.${inner}`, control })
        }
      }

      /** A value this knob is not already set to, or null if it has no second one. */
      const other = (control: Record<string, unknown>): unknown => {
        const now = control['default']
        if (control['type'] === 'toggle') return now !== true
        const options = control['options']
        if (typeof options === 'object' && options !== null) {
          return Object.keys(options).find((name) => name !== String(now)) ?? null
        }
        if (control['type'] === 'range') {
          const min = Number(control['min'])
          const max = Number(control['max'])
          return min === max ? null : now === max ? min : max
        }
        if (control['type'] === 'color') {
          return String(now).toLowerCase() === '#ff00ff' ? '#00ff00' : '#ff00ff'
        }
        return String(now) === 'atelier' ? 'atelier-2' : 'atelier'
      }

      /** One knob's value, in the nested shape the manifest uses. */
      const at = (knob: string, value: unknown): Record<string, unknown> => {
        const dot = knob.indexOf('.')
        if (dot < 0) return { [knob]: value }
        return { [knob.slice(0, dot)]: { [knob.slice(dot + 1)]: value } }
      }

      /** Whatever this knob's `when` needs, so a gated knob is able to act at all. */
      const enable = (control: Record<string, unknown>): Record<string, unknown> => {
        const when = control['when']
        if (typeof when !== 'object' || when === null) return {}
        const values: Record<string, unknown> = {}
        for (const [target, wanted] of Object.entries(when))
          Object.assign(values, at(target, wanted))
        return values
      }

      const dead: string[] = []
      let swept = 0
      /* oxlint-disable eslint/no-await-in-loop -- each knob is measured against the one before it */
      for (const { path: knob, control } of knobs) {
        const value = other(control)
        // A knob with only one possible value cannot be shown to do anything, and
        // calling it dead would be a lie about a range whose min is its max.
        if (value === null) continue

        /*
         * A gated knob is compared against a baseline where its gate is *satisfied*,
         * never against the defaults. Otherwise every knob declaring `when` reads as
         * dead — it genuinely does nothing at defaults, which is the entire point of
         * having declared the dependency.
         */
        const gate = enable(control)
        apply(gate)
        await settle()
        const gated = broken(knob, null)
        if (gated !== null) return { dead, swept, broke: gated }
        const before = measure()
        apply({ ...gate, ...at(knob, value) })
        await settle()
        const broke = broken(knob, JSON.stringify(value))
        if (broke !== null) return { dead, swept, broke }
        if (measure() === before) dead.push(knob)
        swept++
      }
      /* oxlint-enable eslint/no-await-in-loop */
      apply({})
      return { dead, swept, broke: null }
    }, controls)
    .catch(() => empty)
  /* oxlint-enable typescript/no-unsafe-type-assertion */
  /* oxlint-enable unicorn/consistent-function-scoping */
}

/**
 * A verdict's problems as errors at the design's file — every one is fixed by opening that
 * file, and a design's name is not what it is called on disk — and, where the sweep never
 * ran, a note saying so once, since repeating the finding per stage would read as three.
 */
function diagnosticsOf(verdict: Verdict): Diagnostic[] {
  const where = path.relative(process.cwd(), verdict.design.file)
  const found: Diagnostic[] = verdict.problems.map((message) => ({
    level: 'error',
    where,
    message,
  }))
  if (verdict.stage !== 'ok' && verdict.stage !== 'knobs') {
    found.push({ level: 'note', where, message: 'knobs not swept — fix the above first' })
  }
  return found
}

const resultOf = (verdict: Verdict): string => {
  if (verdict.stage !== 'ok') return LABEL[verdict.stage]
  const swept =
    verdict.swept === 0 ? 'no knobs' : `${verdict.swept} knob${verdict.swept === 1 ? '' : 's'}`
  return `ok — renders, manifest clean, ${swept} live`
}

function print(verdicts: Verdict[], found: Diagnostic[]): void {
  const lines = table(
    ['design', 'result'],
    verdicts.map((verdict) => [verdict.design.name, resultOf(verdict)]),
  )
  if (found.length > 0) lines.push('', ...diagnostics(found))
  const subject = `${verdicts.length} design${verdicts.length === 1 ? '' : 's'}`
  lines.push('', summary(subject, found))
  console.log(formatReport(lines))
}

const LABEL: Record<Exclude<Verdict['stage'], 'ok'>, string> = {
  render: 'not rendering cleanly',
  manifest: 'manifest does not match the harness',
  knobs: 'knobs wired to nothing',
}
