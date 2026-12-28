import fs from 'node:fs'
import { messageOf, UsageError } from '@tiniestfox/kit/errors'
import path from 'node:path'
import type { Browser } from 'playwright'
import { asList, asString, parseArgs } from '@tiniestfox/kit/args'
import { overridesFrom, type ScalarValue, type Wire } from '../lib/encode.ts'
import { isObject } from '@tiniestfox/kit/json'
import { GENERATED } from '../lib/notes.ts'
import { currentDay, requireAtelierDir, resolveRef, discover } from '../lib/paths.ts'
import { readUserConfig } from '../lib/hostConfig.ts'
import { archiveStudy, type Outside } from './archive.ts'
import { startServer } from '../vite/server.ts'
import { type Knob, launch, readManifest, readResolved } from './manifest.ts'
import { readDesign, type ReadReport } from './read.ts'

/**
 * The design that was chosen, written out with its knobs replaced by the values
 * that were chosen for them.
 *
 * A round argues; this is what it settled. Every knob becomes a module constant
 * holding the value the component was actually handed, the `controls` export
 * goes, and the panel has nothing left to offer — so the file renders one fixed
 * state and reads top to bottom with no cross-referencing. That is the whole
 * point: `saved/<design>.json` says `split: 40` and the meaning of 40 is a line
 * in a 250-line file, so anyone implementing from the pair does the join by hand
 * and does it every time.
 *
 * **It is derived, and it is not the record.** The round and its `saved/` are —
 * regenerate this rather than editing it. It goes in a round of its own so it can
 * be looked at in the gallery like anything else, which was the other half of the
 * ask: the user sees the settled thing directly instead of a design plus a
 * description of how it differs.
 *
 * What it does not do is make the design an implementation. The fixtures are
 * still invented, there is still no data layer and no error handling, and the
 * structure still argues rather than being built to be maintained. The header it
 * writes says so, because a file this tidy invites being pasted.
 */
export async function pick(argv: string[], cwd: string, outside: Outside = {}): Promise<void> {
  const { flags, positional } = parseArgs(argv, { booleans: ['add'] })
  const dir = requireAtelierDir(cwd)
  const studies = discover(dir)

  const ref = positional[0]
  if (ref === undefined)
    throw new UsageError(
      'usage: atelier pick <design> [--specimen <name>] [--add] [--values <file>] [--set k=v]',
    )

  const found = resolveRef(studies, ref)
  if (found === null) throw new Error(`no study or design matching "${ref}"`)
  if (found.missing !== null) {
    throw new Error(`"${found.missing}" is not in ${found.round?.id ?? found.study.id}`)
  }

  const { study, round, design } = found
  if (design === null) {
    const names = round.designs.map((entry) => entry.name).join(', ')
    throw new Error(`"${ref}" is a round — picking is per design: ${names}`)
  }

  const { values, source: valueSource } = valuesFor(round.savedDir, design.name, flags)
  const source = fs.readFileSync(design.file, 'utf8').split('\n')
  refuseUnsupported(source, design.basename)

  const { server, url, host } = await startServer({ dir, port: 0 })
  let browser: Browser | undefined
  let manifest
  let resolved: Record<string, unknown>
  try {
    // Not this command's failure when it rejects — see `check`: a design that
    // needs the host fails at the render stage with the reason, the rest run.
    await host.up.catch(() => {})
    browser = await launch()
    manifest = await readManifest(browser, url, design.id)
    resolved = await readResolved(browser, url, design.id, values)
  } finally {
    await browser?.close()
    await server.close()
  }

  /*
   * One specimen off a bench, and the knobs that came with it.
   *
   * A set may be an inventory or a comparison and the harness cannot tell them
   * apart — `docs/terms.md` says `scopes` is the only thing that does. So which
   * you want is a judgement, made here by asking: no flag freezes the whole set,
   * which is right when every state ships; `--specimen` takes the candidate that
   * won, which is right when they were competing.
   */
  const only = asString(flags['specimen']) ?? null
  if (only !== null && !manifest.specimens.includes(only)) {
    throw new Error(
      manifest.specimens.length === 0
        ? `${design.name} draws one widget and exports no specimens.`
        : `--specimen ${only}: ${design.name} has ${manifest.specimens.join(', ')}`,
    )
  }

  const kept = only === null ? resolved : narrow(resolved, manifest.scopes, only)
  const dropped = Object.keys(resolved).filter((key) => !(key in kept))
  const saved = chosenNames(manifest.knobs, values)

  /*
   * A specimen sheet freezes its state knobs with the rest, and that is the one
   * place the rule bends. Its `render` bodies are left as written and called with
   * a module constant, so there is no component body to hold a `useState` — and a
   * state knob nothing writes is frozen without loss, because nothing moves it.
   * One that *is* written is refused above, by `refuseUnsupported`.
   */
  const { frozen, live } = drawsSpecimens(source)
    ? { frozen: kept, live: [] }
    : splitState(kept, saved, manifest.knobs, writtenBy(source, design.basename, manifest.knobs))

  const written = write(design.basename, source, frozen, {
    dir,
    study,
    sourceDir: round.dir,
    sourceRound: round.id,
    add: flags['add'] === true,
    saved,
    live,
    only,
    settled: valueSource !== null,
    from: `${round.id}/${design.basename}`,
    designName: design.name,
  })

  /*
   * Check the copy against the original before saying it worked.
   *
   * This command rewrites source, and a source-to-source transform that quietly
   * renders something else is precisely the failure `notes/2026-07/silent-failure.md`
   * records: the design keeps drawing, degraded, and nothing prints. The census
   * is what makes the check cheap — every distinct type size, weight, family,
   * colour, radius and spacing on the page, which is a fingerprint of the render
   * rather than a picture of it.
   *
   * A second server rather than the one above, because the manifest is built when
   * the server starts and the picked design did not exist then.
   */
  const drift = await compare(dir, design.id, written.designId, values, only)

  report(cwd, written, {
    design: design.name,
    knobs: manifest.knobs,
    kept,
    live,
    only,
    dropped,
    from: `${round.id}/${design.basename}`,
    valueSource,
  })

  if (drift.length > 0) {
    console.log()
    console.log(`  ! it does not render what the design rendered — ${drift.length} differences:`)
    for (const line of drift) console.log(`      ${line}`)
    console.log(`    The file is written. Read it before trusting it.`)
  }
  await archivePicked(dir, study.id, outside)
  console.log()
}

/**
 * Archives the study just settled, when this repository names an archive.
 *
 * Read off the disk again, because the final round is new since `pick` looked. A failure is
 * said and not thrown: the pick is done, and being offline must not undo a decision.
 */
async function archivePicked(dir: string, id: string, outside: Outside): Promise<void> {
  if (readUserConfig(dir).archive === null) return
  console.log()
  try {
    const study = discover(dir).find((one) => one.id === id)
    if (study === undefined) throw new Error(`${id} is no longer here`)
    await archiveStudy(dir, study, outside)
  } catch (err) {
    console.log(`  ! not archived — ${messageOf(err)}`)
    console.log(`    The pick is written and kept. To archive it:  atelier archive ${id}`)
  }
}

/** What was written and what became of each knob, printed for the person who ran it. */
function report(
  cwd: string,
  written: Written,
  about: {
    design: string
    knobs: Record<string, Knob>
    kept: Record<string, unknown>
    live: Live[]
    only: string | null
    dropped: string[]
    from: string
    valueSource: string | null
  },
): void {
  const { live, only, dropped } = about
  console.log()
  console.log(`  picked ${about.design} — ${path.relative(cwd, written.file)}`)
  console.log()
  // Knobs, not entries. `Object.keys(kept)` counts a scope once, so a design with
  // 29 knobs under 9 scopes reported "9 knobs became constants" — a number that
  // was wrong in the same direction every time and looked plausible.
  const froze = Object.entries(about.knobs).filter(
    ([key, knob]) => !knob.state && (key.split('.')[0] ?? key) in about.kept,
  ).length
  console.log(
    `  ${froze} ${froze === 1 ? 'knob became a constant' : 'knobs became constants'};` +
      ` the panel has nothing left to offer.`,
  )
  if (live.length > 0) {
    console.log(
      `  ${live.length} state ${live.length === 1 ? 'knob is' : 'knobs are'} live — ` +
        `useState from the saved value: ${live.map((knob) => knob.path).join(', ')}.`,
    )
  }
  if (only !== null) {
    console.log(
      `  Kept the ${only} specimen alone` +
        (dropped.length === 0
          ? '.'
          : `, and dropped ${dropped.join(', ')} — scoped to the others.`),
    )
  }
  if (written.dropped.length > 0) {
    console.log(
      `  Replaced ${written.dropped.join(', ')} — a study settles on one design most of the time.\n` +
        `  Pass --add to keep what is already there.`,
    )
    console.log()
  }
  console.log(`  Look at it:  atelier dev  →  ?d=${written.designId}`)
  console.log()
  console.log(
    about.valueSource === null
      ? `  Derived from ${about.from}, at the manifest defaults —\n` +
          `  nothing was saved for this design, so no value here was chosen by anyone.`
      : `  Derived from ${about.from} and ${path.relative(cwd, about.valueSource)}.`,
  )
  console.log(`  Regenerate it rather than editing it.`)
}

/**
 * Where the picked file's render differs from the design's, as a list of lines.
 *
 * Empty is the answer that matters, and it is the one this has produced on every
 * design tried so far. What it cannot see is anything the census does not count —
 * text, order, and geometry — so a silent difference is narrower than it was
 * rather than impossible.
 */
async function compare(
  dir: string,
  sourceId: string,
  pickedId: string,
  values: Record<string, unknown>,
  only: string | null,
): Promise<string[]> {
  const { server, url, host } = await startServer({ dir, port: 0 })
  let browser: Browser | undefined
  try {
    // Not this command's failure when it rejects — see `check`: a design that
    // needs the host fails at the render stage with the reason, the rest run.
    await host.up.catch(() => {})
    browser = await launch()
    /*
     * Both sides restricted to the same specimen when one was picked. Without it
     * the source draws the whole bench and the copy draws one member, so every
     * count differs by the size of the set and the check reports a difference it
     * created itself.
     */
    const ask = { scope: null, specimen: only, css: [], census: true }
    const before = await readDesign(browser, url, sourceId, { ...ask, values: scalarsOf(values) })
    const after = await readDesign(browser, url, pickedId, { ...ask, values: {} })
    return censusDiff(before.report, after.report)
  } finally {
    await browser?.close()
    await server.close()
  }
}

/**
 * The saved values narrowed to what the frame's `?s=` can carry.
 *
 * A saved file is JSON and could hold anything; a knob value is a scalar, `null`
 * for a knob deliberately not sent, or a scope of those. Anything else was never
 * a knob, so dropping it loses nothing and keeps the comparison honest about what
 * it drove the design with. `null` goes through on purpose: an earlier version
 * dropped it, so the design was compared at the knob's *default* while the
 * picked copy correctly started with the knob absent, and the census reported a
 * difference the file did not have.
 */
function scalarsOf(values: Record<string, unknown>): Wire {
  const out: Wire = {}
  for (const [key, value] of Object.entries(values)) {
    if (isScalar(value) || value === null) out[key] = value
    else if (isObject(value)) out[key] = scopeOf(value)
  }
  return out
}

function scopeOf(value: Record<string, unknown>): Record<string, ScalarValue | null> {
  const scope: Record<string, ScalarValue | null> = {}
  for (const [inner, held] of Object.entries(value)) {
    if (isScalar(held) || held === null) scope[inner] = held
  }
  return scope
}

const isScalar = (value: unknown): value is ScalarValue =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'

function censusDiff(before: ReadReport | null, after: ReadReport | null): string[] {
  if (before === null || after === null) return ['one of the two did not render']
  const groups = new Set([...Object.keys(before.census ?? {}), ...Object.keys(after.census ?? {})])

  const lines: string[] = []
  for (const group of groups) {
    const was = show(before.census?.[group] ?? [])
    const now = show(after.census?.[group] ?? [])
    if (was !== now) lines.push(`${group.padEnd(9)} was ${was}\n      ${' '.repeat(10)}now ${now}`)
  }
  return lines
}

const show = (entries: { value: string; count: number }[]): string =>
  entries.map((entry) => `${entry.value}×${entry.count}`).join('  ')

/**
 * The *name* behind every resolved value, saved or defaulted.
 *
 * `saved/` only records what the user moved, so annotating from it alone leaves
 * every untouched enum and colour as a bare resolved value — `'#96938a'` with
 * nothing saying it is `faint`. The manifest's own default is the name for those,
 * which makes the generated file describe all of its values rather than the
 * handful that were changed.
 */
function chosenNames(
  knobs: Record<string, { default: unknown }>,
  saved: Record<string, unknown>,
): Record<string, unknown> {
  const names: Record<string, unknown> = {}
  for (const [key, knob] of Object.entries(knobs)) {
    const [head, inner] = key.split('.')
    if (head === undefined) continue
    if (inner === undefined) {
      names[head] = saved[head] ?? knob.default
      continue
    }
    const held = isObject(saved[head]) ? saved[head] : {}
    const scope = isObject(names[head]) ? names[head] : {}
    names[head] = { ...scope, [inner]: held[inner] ?? knob.default }
  }
  return names
}

/**
 * The saved file by default, another JSON file with `--values`, and `--set` over
 * the top of whichever it was. The default is what the user settled on in the
 * panel; the flag is for the case where the chosen set came from somewhere else.
 */
function valuesFor(
  savedDir: string,
  name: string,
  flags: ReturnType<typeof parseArgs>['flags'],
): { values: Record<string, unknown>; source: string | null } {
  const explicit = asString(flags['values'])
  const file = explicit ?? path.join(savedDir, `${name}.json`)

  let base: Record<string, unknown> = {}
  let source: string | null = null
  if (fs.existsSync(file)) {
    source = file
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
    // A saved file wraps its values; a hand-written set may not bother.
    const held = isObject(parsed) ? (parsed['values'] ?? parsed) : {}
    base = isObject(held) ? held : {}
  } else if (explicit !== undefined) {
    throw new Error(`no such file: ${file}`)
  }

  const overrides = overridesFrom(asList(flags['set']).map((pair) => String(pair)))
  const merged: Record<string, unknown> = { ...base }
  for (const [key, value] of Object.entries(overrides)) {
    const held = merged[key]
    merged[key] = isObject(held) && isObject(value) ? { ...held, ...value } : value
  }
  return { values: merged, source }
}

/**
 * The shapes this cannot freeze, refused by name rather than mangled.
 *
 * Every one of them is a control that would keep drawing and stop moving — the
 * failure `notes/2026-07/silent-failure.md` records, and worth an error rather
 * than a note in the header. What can be refused before the design is rendered
 * is refused here; a `useTweak` call in a design that draws one thing needs the
 * manifest to say which knob it writes, and `writtenBy` judges those.
 */
function refuseUnsupported(lines: string[], basename: string): void {
  /*
   * The wireframe kit's parts write their knobs themselves — `WirePicker` calls
   * `useTweak(`${scope}.value`)` inside `app/lib/wire.tsx` — so the design's
   * source never names the path and nothing here can hand the part a setter.
   * `references/prototype.md` already says not to pick a prototype; this is the
   * error that says why, on the design that tries.
   */
  const parts = importedFrom(lines, 'atelier').filter((name) => WRITING_PARTS.test(name))
  if (parts.length > 0) {
    throw new Error(
      `${basename} draws ${parts.join(', ')}, which ${parts.length === 1 ? 'writes' : 'write'} a knob from inside the kit.\n` +
        `  Freezing it would leave a control that renders and does not move.`,
    )
  }
  if (drawsSpecimens(lines)) {
    if (calls(lines).length > 0) {
      throw new Error(
        `${basename} calls useTweak inside a specimen sheet.\n` +
          `  A specimen's render is called with a frozen constant, so there is nowhere for a live knob to go.`,
      )
    }
    defaultExportOf(lines, basename)
    return
  }
  if (!lines.some((line) => /^export default function\s+\w+/.test(line))) {
    throw new Error(
      `${basename} has neither \`specimens\` nor an \`export default function\` to rewrite.`,
    )
  }
}

/** The kit parts that write a knob themselves, by the names a design imports. */
const WRITING_PARTS = /^Wire(?:Overlay|Steps|Picker|Check)$/

/**
 * The names a design imports from one module, however many lines the statement
 * takes — a kit import lists a dozen parts and the formatter breaks it one per
 * line, so a single-line match sees `import {` and nothing else.
 */
function importedFrom(lines: string[], module: string): string[] {
  const names: string[] = []
  let statement: string[] | null = null
  for (const line of lines) {
    if (statement === null && /^import\b/.test(line)) statement = []
    if (statement === null) continue
    statement.push(line)
    const from = /\bfrom\s+'([^']*)'/.exec(line)
    if (from === null && !/^import\s+'[^']*'/.test(line)) continue
    if (from?.[1] === module) {
      const inner = /\{([^}]*)\}/.exec(statement.join(' '))?.[1] ?? ''
      names.push(
        ...inner
          .split(',')
          .map((part) =>
            part
              .trim()
              .replace(/^type\s+/, '')
              .replace(/\s+as\s+\w+$/, ''),
          )
          .filter((part) => part !== ''),
      )
    }
    statement = null
  }
  return names
}

/** A `useTweak(` call, however its argument is written. */
const CALL_RE = /\buseTweak\s*\(/

/** A call whose argument is one string literal — the only kind that names its knob. */
const LITERAL_CALL_RE = /\buseTweak\s*\(\s*(['"])([^'"]*)\1\s*\)/g

/** Every line that calls `useTweak` as code, rather than mentioning it in a comment. */
function calls(lines: string[]): { line: number; text: string }[] {
  return lines
    .map((text, line) => ({ text, line }))
    .filter(({ text }) => CALL_RE.test(text) && !/^\s*(?:\*|\/\/)/.test(text))
}

/**
 * The knobs the design writes, refusing any `useTweak` call this cannot turn
 * into a setter.
 *
 * Read statically, because `pick` never clicks. Which knob a call names is only
 * knowable at runtime when the argument is built there, so a call whose argument
 * is not one string literal is refused rather than guessed at — and refused with
 * its own message, because *assuming* it is state is how a frozen output knob
 * would ship under a control that still looks live. A written knob has to be a
 * state knob, since freezing an output knob under a switch that writes it is the
 * dead control this command exists to refuse; and the call has to sit in the
 * default export, because that is the only body the setter is declared in.
 */
function writtenBy(source: string[], basename: string, knobs: Record<string, Knob>): string[] {
  const [sigStart, sigEnd] = signatureRange(source)
  const end = bodyEnd(source, sigEnd)
  const written = new Set<string>()
  for (const { line, text } of calls(source)) {
    const at = `${basename}:${line + 1}`
    if (CALL_RE.test(text.replace(LITERAL_CALL_RE, ''))) {
      throw new Error(
        `${at} calls useTweak with something other than a string literal,\n` +
          `  so pick cannot tell which knob it writes. Name the path in the call.`,
      )
    }
    if (line < sigStart || line > end) {
      throw new Error(
        `${at} calls useTweak outside the design's default export.\n` +
          `  The setter is declared in the design's own body — call it there and pass the setter down.`,
      )
    }
    for (const match of text.matchAll(LITERAL_CALL_RE)) {
      const key = match[2] ?? ''
      const knob = knobs[key]
      if (knob === undefined) {
        throw new Error(`${at} writes ${key}, which names no knob in the manifest.`)
      }
      if (!knob.state) {
        throw new Error(
          `${basename} writes ${key} through useTweak, and ${key} is an output knob.\n` +
            `  Freezing it would leave a control that renders and does not move. If it is where\n` +
            `  you were standing rather than a decision, mark it \`state: true\` in the manifest.`,
        )
      }
      written.add(key)
    }
  }
  return [...written]
}

/**
 * The line closing the default export's body, counted from the brace after its
 * parameters — `closes` cannot start on the signature's last line, because a
 * destructured parameter list closes a brace there before the body opens one.
 */
function bodyEnd(source: string[], sigEnd: number): number {
  const head = source[sigEnd] ?? ''
  let depth = 0
  for (let i = sigEnd; i < source.length; i += 1) {
    const text = i === sigEnd ? head.slice(head.lastIndexOf(')') + 1) : (source[i] ?? '')
    for (const ch of stripStrings(text)) {
      if (ch === '{') depth += 1
      else if (ch === '}') depth -= 1
    }
    if (depth <= 0 && i > sigEnd) return i
  }
  return source.length - 1
}

/** A state knob as the picked file holds it: live, starting from the name saved for it. */
type Live = {
  path: string
  /** What state records — an option's *name* for a control that has options. */
  name: unknown
  /** Name → what the component receives, when the two differ for any option. */
  options: Record<string, unknown> | null
  /** A palette that admits a colour outside its options, which then resolves to itself. */
  free: boolean
  /** Whether a `useTweak` in the design writes it — the setter is only declared when one does. */
  written: boolean
  /**
   * Whether the design was handed a value at all. `propsOf` leaves an `optional`
   * knob stored `null` off the props entirely, so the live copy starts at `null`
   * and leaves its key out of the object until something writes it — the same
   * absence the design was rendering with, never a default it was not.
   */
  sent: boolean
}

/**
 * The resolved values with the state knobs taken out, and those knobs by name.
 *
 * An output knob freezes as a constant; a state knob is where the design was left
 * standing, and it stays live in the picked file whether or not anything writes
 * it — a panel-only spine is still a spine. A scope left with nothing goes with
 * its knobs, so the frozen object never carries an empty scope.
 *
 * **Every state knob in the manifest is live, sent or not.** An earlier version
 * skipped one the resolved props left out, and `writtenBy` had already accepted
 * its `useTweak` call — so the call stayed in the generated file with the import
 * stripped, and only the census drift said so. A knob the design writes has to
 * come out of here, whatever kept it off the props.
 */
function splitState(
  kept: Record<string, unknown>,
  saved: Record<string, unknown>,
  knobs: Record<string, Knob>,
  written: string[],
): { frozen: Record<string, unknown>; live: Live[] } {
  const state = new Set(Object.keys(knobs).filter((key) => knobs[key]?.state === true))

  const frozen: Record<string, unknown> = {}
  for (const [head, value] of Object.entries(kept)) {
    if (state.has(head)) continue
    if (!isObject(value)) {
      frozen[head] = value
      continue
    }
    const scope = Object.fromEntries(
      Object.entries(value).filter(([inner]) => !state.has(`${head}.${inner}`)),
    )
    if (Object.keys(scope).length > 0) frozen[head] = scope
  }

  const live: Live[] = []
  for (const key of state) {
    const [head, inner] = key.split('.')
    if (head === undefined) continue
    const held =
      inner === undefined ? saved[head] : isObject(saved[head]) ? saved[head][inner] : null
    const resolved = kept[head]
    const sent = inner === undefined ? head in kept : isObject(resolved) && inner in resolved
    const knob = knobs[key]
    live.push({
      path: key,
      name: sent ? (held ?? null) : null,
      options: differing(knob?.options ?? null),
      free: knob?.free === true,
      written: written.includes(key),
      sent,
    })
  }
  return { frozen, live }
}

/** The options map, when an option's name is not already what it resolves to. */
function differing(options: Record<string, unknown> | null): Record<string, unknown> | null {
  if (options === null) return null
  return Object.entries(options).some(([name, value]) => name !== value) ? options : null
}

/**
 * One specimen's values: the unscoped globals, plus any scope nobody claims,
 * plus its own.
 *
 * `references/specimens.md` fixes that rule and the chrome already applies it on
 * a caption's `json` action; this is the same rule reaching the CLI. A set that
 * declares no `scopes` owns nothing, so nothing is dropped — which is correct
 * rather than a fallback: with no declaration there is no claim that a knob
 * belongs to one candidate, and guessing from the render is the thing the
 * vocabulary says cannot be done.
 */
function narrow(
  resolved: Record<string, unknown>,
  scopes: Record<string, string[]>,
  only: string,
): Record<string, unknown> {
  const owner = new Map<string, string>()
  for (const [specimen, claimed] of Object.entries(scopes)) {
    for (const scope of claimed) owner.set(scope, specimen)
  }

  const kept: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(resolved)) {
    const claimedBy = owner.get(key)
    if (claimedBy === undefined || claimedBy === only) kept[key] = value
  }
  return kept
}

/** The same, for the preamble above a copied round's notes. */
const COPIED = 'copied from'

/** Every note in the study except the settled round's own, for spotting copies. */
function studyNotes(studyDir: string, except: string): Set<string> {
  const lines = new Set<string>()
  for (const entry of fs.readdirSync(studyDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const dir = path.join(studyDir, entry.name)
    if (dir === except) continue
    for (const line of notesOf(path.join(dir, 'notes.md'))) lines.add(line)
  }
  return lines
}

/** The directory holding a round, whose name carries a date its id does not. */
function roundDirOf(studyDir: string, id: string): string {
  const name = id.split('/').at(-1) ?? id
  const found = fs
    .readdirSync(studyDir, { withFileTypes: true })
    .find((entry) => entry.isDirectory() && new RegExp(`(?:^|-)${name}$`).test(entry.name))
  return path.join(studyDir, found?.name ?? name)
}

/** The `- ` lines of a notes file, which is what a note is. */
function notesOf(file: string): string[] {
  if (!fs.existsSync(file)) return []
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.startsWith('- '))
}

type Written = { file: string; designId: string; dropped: string[] }

function write(
  basename: string,
  source: string[],
  resolved: Record<string, unknown>,
  place: {
    dir: string
    study: { month: string; slug: string; dir: string }
    sourceDir: string
    sourceRound: string
    only: string | null
    add: boolean
    saved: Record<string, unknown>
    live: Live[]
    settled: boolean
    from: string
    designName: string
  },
): Written {
  /*
   * One settled round per study, called `final`, added to rather than replaced.
   *
   * A study accumulating `final-2`, `final-3` would be a study with several
   * conclusions, which is not a thing. But **a study may settle on more than one
   * design**, and the first version of this wiped the round on every run, so
   * picking a second design silently deleted the first. `name-claim-why` is
   * exactly that case — its notes say the grid and the sheet are "tuned
   * SEPARATELY (user's call)", so both ship. `--add` is for that.
   *
   * The default is a swap, because one pick is what a study usually has and
   * picking again usually means changing your mind rather than adding a second
   * answer. What that costs is bounded: the round is derived, so anything it
   * drops comes back with one command. It is still **printed rather than
   * silent** — a design disappearing without a word is the failure the seeded
   * examples already record.
   *
   * `notes.md` survives either way. A person may have written on it, and nothing
   * here regenerates that.
   *
   * The directory keeps whatever day it was first written. That day is what the
   * index sorts by, and re-picking is not the study settling again.
   */
  const roundDir =
    settledRounds(place.study.dir)[0] ?? path.join(place.study.dir, `${currentDay()}-final`)
  const round = { name: 'final' }
  const body = transform(source, {
    resolved,
    saved: place.saved,
    live: place.live,
    from: place.from,
    settled: place.settled,
    only: place.only,
  })
  fs.mkdirSync(roundDir, { recursive: true })

  // The designs this run is dropping — everything already there that is not the
  // one being written, unless `--add` says to keep them.
  const dropped = place.add
    ? []
    : fs
        .readdirSync(roundDir)
        .filter((entry) => entry.endsWith('.tsx') && entry !== basename)
        .filter((entry) => !/^(_|shared\.)/.test(entry))
  for (const entry of dropped) fs.rmSync(path.join(roundDir, entry))

  /*
   * Anything a person wrote, plus the generation lines for designs that are
   * still here.
   *
   * One line per design rather than one per round: with `--add` a round holds
   * several, and the first version of this dropped every previous line, so the
   * second pick erased the record of the first. A line goes when its design goes
   * — this one because it is about to be rewritten, the others because they were
   * just deleted.
   */
  const spent = [basename, ...dropped]

  /*
   * The round's own notes, copied across.
   *
   * The values are only half of what was settled. The rest is in the notes and
   * cannot be expressed as a value at all — a CSS fix that has to happen in the
   * app, a question the round left open, a bug it found in the mechanism. A
   * builder reading only the file would re-decide those by accident, and a
   * builder reading only this round would never see them, because until now the
   * settled round's notes held one generated line and nothing else.
   *
   * Copied rather than referenced so `atelier brief <study>/final` and an export
   * of it both carry the argument. It is a copy of a record rather than a second
   * record: the round it came from is the original, this is refreshed on every
   * regeneration, and the preamble says so.
   */
  const elsewhere = studyNotes(place.study.dir, roundDir)
  const existing = path.join(roundDir, 'notes.md')
  const carried = fs.existsSync(existing)
    ? fs
        .readFileSync(existing, 'utf8')
        .split('\n')
        .filter((line) => line.trim() !== '')
        // This design's generated line and any dropped design's, because both are
        // about to be rewritten or have just been deleted.
        .filter((line) => !(line.includes(GENERATED) && spent.some((n) => line.includes(n))))
        // Every copied block, preamble and notes alike. They are rebuilt below for
        // the rounds still represented here, which is what stops a swapped-out
        // design leaving its round's argument behind with nothing to explain it.
        // Matched against the other rounds' own files rather than a marker, so a
        // note somebody wrote here is never mistaken for a copy.
        .filter((line) => !line.includes(COPIED))
        .filter((line) => !elsewhere.has(line))
        .map((line) => `${line}\n`)
        .join('')
    : ''

  // The rounds this settled round still draws on: whatever the surviving designs
  // were picked from, plus the one being picked now.
  const sources = new Set([place.sourceRound])
  for (const line of carried.split('\n')) {
    const match = line.includes(GENERATED) ? /from ([\w-]+\/[\w-]+\/[\w-]+)\//.exec(line) : null
    if (match?.[1] !== undefined) sources.add(match[1])
  }

  const argument = [...sources]
    .map((id) => ({ id, notes: notesOf(path.join(roundDirOf(place.study.dir, id), 'notes.md')) }))
    .filter((entry) => entry.notes.length > 0)
    .map(
      ({ id, notes }) =>
        `- ${currentDay()}  The notes below are ${COPIED} ${id}, where these designs were ` +
        `argued. That round is the record; this copy is refreshed whenever a design is ` +
        `picked again.\n${notes.join('\n')}\n`,
    )
    .join('')

  /*
   * The fixtures come too. A design reads `./shared` and its adopted `_` files,
   * and a round that cannot resolve its own imports does not render — which
   * would make this a file to read rather than a design to look at, and looking
   * at it is half the reason it exists.
   */
  for (const entry of fs.readdirSync(place.sourceDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue
    if (!/^(_|shared\.)/.test(entry.name)) continue
    fs.copyFileSync(path.join(place.sourceDir, entry.name), path.join(roundDir, entry.name))
  }

  const file = path.join(roundDir, basename)
  fs.writeFileSync(file, body)
  fs.writeFileSync(
    path.join(roundDir, 'notes.md'),
    carried +
      argument +
      `- ${currentDay()}  ${round.name} ${GENERATED} from ${place.from}. ` +
      `It is the settled state of ${place.designName} with every knob replaced by the value chosen for it. ` +
      `Derived, not argued — the round it came from holds the reasoning, and this is regenerated rather than edited.\n`,
  )

  return {
    dropped,
    file,
    designId: `${place.study.month}/${place.study.slug}/${round.name}/${basename.replace(/\.tsx$/, '')}`,
  }
}

/** Any settled round already in the study, whatever day it was written. */
function settledRounds(studyDir: string): string[] {
  return fs
    .readdirSync(studyDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /(?:^|-)final$/.test(entry.name))
    .map((entry) => path.join(studyDir, entry.name))
}

/** The `controls` export, which declares the knobs this is about to remove. */
function manifestRange(lines: string[]): [number, number] | null {
  const start = lines.findIndex((line) => /^export const controls\b/.test(line))
  if (start < 0) return null
  let depth = 0
  for (let i = start; i < lines.length; i += 1) {
    for (const ch of stripStrings(lines[i] ?? '')) {
      if (ch === '{') depth += 1
      else if (ch === '}') depth -= 1
    }
    if (depth <= 0) return [start, i]
  }
  return [start, lines.length - 1]
}

/** The default export's signature, from `export default function` to its `) {`. */
function signatureRange(lines: string[]): [number, number, string] {
  const start = lines.findIndex((line) => /^export default function\s+\w+/.test(line))
  const name = /^export default function\s+(\w+)/.exec(lines[start] ?? '')?.[1] ?? 'Design'
  let depth = 0
  for (let i = start; i < lines.length; i += 1) {
    for (const ch of stripStrings(lines[i] ?? '')) {
      if (ch === '(') depth += 1
      else if (ch === ')') depth -= 1
    }
    if (depth <= 0) return [start, i, name]
  }
  return [start, start, name]
}

/**
 * String literals emptied, so a brace or paren inside prose does not move the
 * counters above. Template interpolations are kept because they hold real code.
 */
function stripStrings(line: string): string {
  return line
    .replace(/'[^']*'/g, "''")
    .replace(/"[^"]*"/g, '""')
    .replace(/`([^`]*)`/g, (_whole, inner: string) => (inner.match(/\$\{[^}]*\}/g) ?? []).join(' '))
}

/** Everything the rewrite needs that is not the source itself. */
type Rewrite = {
  resolved: Record<string, unknown>
  /** The option names behind the resolved values, for the comments. */
  saved: Record<string, unknown>
  /** The state knobs, which stay live rather than freezing. */
  live: Live[]
  from: string
  settled: boolean
  only: string | null
}

export function transform(
  source: string[],
  { resolved, saved, live, from, settled, only }: Rewrite,
): string {
  const skip = manifestRange(source)

  /*
   * One named object, rather than a `const` per knob.
   *
   * The alternative read as loose numbers and could collide: a scope called
   * `meta` clashes with the design's own `meta` export. A single name has
   * neither problem, and it says what the block *is* at the point somebody opens
   * the file.
   */
  const held = settled ? 'chosenValues' : 'defaultValues'
  const object = [
    settled
      ? `/** What was settled on, as the component received it. */`
      : `/** The manifest defaults — nothing was saved for this design. */`,
    `const ${held} = {`,
    ...Object.entries(resolved).map(
      ([key, value]) =>
        `  ${ident(key)}: ${literal(value, saved[key], '  ')},${note(value, saved[key])}`,
    ),
    `}`,
  ]

  const body = drawsSpecimens(source)
    ? specimenBody(source, skip, object, held, only)
    : defaultBody(source, skip, object, held, { live, frozen: Object.keys(resolved) })

  return `${header(from, settled, held, neighbours(source), live)}\n${collapse(body).join('\n')}`
}

/**
 * A design that draws one thing: the object goes above it and its own parameter
 * list is what reads from it.
 *
 * Reusing the parameter list verbatim is what makes it faithful. A design that
 * destructures `meta: foot` because `meta` is already taken keeps doing exactly
 * that, and so does one with a nested pattern or a default — none of which this
 * has to understand, because it is not rewriting them.
 *
 * A state knob is the one thing that does not freeze. It becomes a `useState`
 * at the top of the body, starting from the saved name, and the parameter list
 * reads from the frozen object with that knob laid over it — so a control that
 * wrote the knob through `useTweak` now calls the setter, and one that nobody
 * writes still holds where the design was left standing.
 */
function defaultBody(
  source: string[],
  skip: Span,
  object: string[],
  held: string,
  state: { live: Live[]; frozen: string[] },
): string[] {
  const { live } = state
  const [sigStart, sigEnd, name] = signatureRange(source)
  const pattern = destructure(source.slice(sigStart, sigEnd + 1).join('\n'))
  const block = [
    ...object,
    ...live.flatMap((knob) => optionsBlock(knob)),
    ``,
    `export default function ${name}() {`,
    ...(live.length === 0
      ? [`  const ${pattern} = ${held}`]
      : liveBlock(pattern, held, live, state.frozen)),
  ]

  const out: string[] = []
  for (let i = 0; i < source.length; i += 1) {
    if (skip !== null && i >= skip[0] && i <= skip[1]) continue
    if (i === sigStart) {
      out.push(...block, '')
      i = sigEnd
      continue
    }
    out.push(
      shrinkImport(source[i] ?? '').replace(LITERAL_CALL_RE, (whole, _quote, key: string) =>
        live.some((knob) => knob.path === key) ? setterOf(key) : whole,
      ),
    )
  }
  return live.length === 0 ? out : withUseState(out)
}

/** `nav.section` → `navSection`, the stem every name for a live knob is built on. */
function stem(key: string): string {
  return key
    .split(/[^A-Za-z0-9]+/)
    .filter((part) => part !== '')
    .map((part, i) => (i === 0 ? part : part[0]?.toUpperCase() + part.slice(1)))
    .join('')
}

/** The state variable, suffixed so it cannot shadow the knob the design already reads by name. */
const stateOf = (key: string): string => `${stem(key)}State`
const setterOf = (key: string): string =>
  `set${stem(key)[0]?.toUpperCase() ?? ''}${stem(key).slice(1)}State`
const optionsOf = (key: string): string => `${stem(key)}Options`

/**
 * The name → value map for a live knob whose options do not resolve to their
 * own names. State records the name and the component receives the value, the
 * same split `useTweak` documents — so the map is what keeps a click writing
 * `pricing` while the page reads `Pricing`.
 */
function optionsBlock(knob: Live): string[] {
  if (knob.options === null) return []
  return [
    ``,
    `/** What \`${knob.path}\` hands the component for each name it can hold. */`,
    `const ${optionsOf(knob.path)} = ${literal(knob.options, undefined, '')}`,
  ]
}

/** The top of the body: one `useState` per live knob, then the parameter list over the frozen object. */
function liveBlock(pattern: string, held: string, live: Live[], frozen: string[]): string[] {
  const lines = [
    `  // State knobs — where the design was left standing rather than what was`,
    `  // settled. Held in \`useState\` from the saved value rather than frozen, so a`,
    `  // control in the design can still move them.`,
    ...live.map(
      (knob) =>
        `  const [${stateOf(knob.path)}${knob.written ? `, ${setterOf(knob.path)}` : ''}] = ` +
        `useState(${literal(knob.name, undefined, '  ')})`,
    ),
    `  const ${pattern} = {`,
    `    ...${held},`,
  ]

  const byHead = new Map<string, Live[]>()
  for (const knob of live) {
    const head = knob.path.split('.')[0] ?? knob.path
    byHead.set(head, [...(byHead.get(head) ?? []), knob])
  }
  for (const [head, knobs] of byHead) {
    const root = knobs.find((knob) => knob.path === head)
    if (root !== undefined) {
      lines.push(`    ${entryOf(root, head)},`)
      continue
    }
    const spread = frozen.includes(head) ? `...${held}.${head}, ` : ''
    const inner = knobs.map((knob) => entryOf(knob, knob.path.split('.')[1] ?? '')).join(', ')
    lines.push(`    ${ident(head)}: { ${spread}${inner} },`)
  }
  lines.push(`  }`)
  return lines
}

/**
 * One live knob's entry in the object the design reads.
 *
 * **A knob that was not sent has no key**, rather than a key holding `undefined`
 * or `null`. `propsOf` leaves an `optional` knob stored `null` off the props
 * entirely, and `ControlBase.optional` says that is the difference `'key' in
 * props` reads — so a plain-name signature would see a key the design never had,
 * and a `free` palette would resolve `null` to itself and paint the panel's
 * fallback over the design's own default. The state starts at `null` only when
 * nothing was sent and leaves it on the first write, which is exactly when the
 * key should appear.
 */
function entryOf(knob: Live, key: string): string {
  const entry = `${ident(key)}: ${valueOf(knob)}`
  return knob.sent ? entry : `...(${stateOf(knob.path)} === null ? {} : { ${entry} })`
}

/** The expression a live knob's current name resolves to, as the component reads it. */
function valueOf(knob: Live): string {
  const state = stateOf(knob.path)
  if (knob.options === null) return state
  const looked = `${optionsOf(knob.path)}[${state}]`
  return knob.free ? `${looked} ?? ${state}` : looked
}

/**
 * `useState` imported, alongside whatever the design already takes from React.
 * Merged into an existing named import where there is one, so the file does not
 * import React twice; added above the first import otherwise.
 */
function withUseState(lines: string[]): string[] {
  const named = /^import\s+(?:\w+\s*,\s*)?\{([^}]*)\}\s+from\s+'react'/
  const at = lines.findIndex((line) => named.test(line))
  if (at >= 0) {
    const line = lines[at] ?? ''
    const names = (named.exec(line)?.[1] ?? '').split(',').map((part) => part.trim())
    if (names.includes('useState')) return lines
    return lines.map((held, i) =>
      i === at
        ? held.replace(
            /\{[^}]*\}/,
            `{ ${[...names.filter((n) => n !== ''), 'useState'].join(', ')} }`,
          )
        : held,
    )
  }
  const first = lines.findIndex((line) => /^import\b/.test(line))
  const out = [...lines]
  out.splice(first < 0 ? 0 : first, 0, `import { useState } from 'react'`)
  return out
}

/**
 * A design that draws a set: every specimen keeps drawing, at the settled values.
 *
 * **A set is not narrowed to a winner here, and that is deliberate.** An
 * inventory has no winner — `docs/terms.md` calls the whole set the deliverable,
 * and the states a handoff misses are exactly the ones an inventory exists to
 * pin down. A comparison does have one, but which knobs belong to which
 * candidate lives in `scopes` and those do not cross the manifest wire; freezing
 * the whole bench is the honest answer until they do.
 *
 * **The values go in where the sheet leaves the file, not where each render
 * takes them.** The sheet is renamed, and the `specimens` export becomes the same
 * entries with every `render` called with the frozen object — so nothing inside
 * a render, or inside whatever built the sheet, is touched or has to be
 * understood. An earlier version bound each `render: (v) =>` parameter to a
 * module constant instead, and matched that parameter with a regex: a typed
 * `(v: V)`, a destructured one, a method, a sheet a helper built and a spread
 * all slipped past it, and the final handed them the gallery's `{}`.
 *
 * `defineSpecimens` takes `{}` for its first argument, however the call is
 * broken across lines, because it only ever wanted the type. The `controls`
 * declaration goes unless something else still reads it — a helper handed it,
 * say — and then it stays, unexported: what the helper builds from it is what it
 * built before, and without the export there is still no panel.
 *
 * A default export beside the sheet is fed the same way, since the gallery calls
 * it with `{}` too and a sheet built from it — `boards(Design)` from a file this
 * cannot rewrite — draws whatever it draws.
 */
function specimenBody(
  source: string[],
  skip: Span,
  object: string[],
  held: string,
  only: string | null,
): string[] {
  const cut = only === null ? [] : unpicked(source, only)
  const dropped = (i: number): boolean => cut.some(([from, to]) => i >= from && i <= to)
  const inManifest = (i: number): boolean => skip !== null && i >= skip[0] && i <= skip[1]

  const rest = source
    .filter((_, i) => !inManifest(i) && !dropped(i))
    .join('\n')
    .replace(FIRST_ARG_RE, 'defineSpecimens({},')
    .split('\n')
  const readsManifest = skip !== null && rest.some((line) => READS_CONTROLS.test(codeOf(line)))
  const design = defaultExportOf(source)

  const out: string[] = []
  for (let i = 0; i < source.length; i += 1) {
    if (dropped(i)) continue
    const line = source[i] ?? ''
    if (inManifest(i)) {
      if (readsManifest) out.push(line.replace(/^export const controls\b/, 'const controls'))
      continue
    }
    if (design !== null && i === design.line) {
      // A bare `export default Design` goes; the wrapper below exports it.
      if (design.form === 'function') out.push(line.replace(/^export default function/, 'function'))
      continue
    }
    if (/^export const specimens\b/.test(line)) {
      out.push(...object, '', line.replace(/^export const specimens\b/, `const ${SHEET}`))
      continue
    }
    out.push(shrinkImport(line, readsManifest))
  }

  const keep = only === null ? '' : `\n    .filter(([key]) => key === ${quoted(only)})`
  return [
    ...out.join('\n').replace(FIRST_ARG_RE, 'defineSpecimens({},').split('\n'),
    ``,
    `/** The sheet above, every specimen drawn at \`${held}\` whatever the gallery hands it. */`,
    `export const specimens = Object.fromEntries(`,
    `  Object.entries(${SHEET})${keep}`,
    `    .map(([key, { scopes: _scopes, ...specimen }]) => [`,
    `      key,`,
    `      { ...specimen, render: () => specimen.render(${held}) },`,
    `    ]),`,
    `)`,
    ...(design === null
      ? []
      : [
          ``,
          `/** \`${design.name}\` at \`${held}\`, with anything it is handed laid over them. */`,
          `export default function Settled${design.name}(`,
          `  props: Partial<Parameters<typeof ${design.name}>[0]>,`,
          `) {`,
          `  return <${design.name} {...${held}} {...props} />`,
          `}`,
        ]),
  ]
}

/**
 * The name the sheet is held under once `specimens` is the frozen copy of it —
 * long enough that no design has already spent it.
 */
const SHEET = 'designedSpecimens'

/** `defineSpecimens(` up to its first argument's comma, wherever the formatter broke it. */
const FIRST_ARG_RE = /defineSpecimens\(\s*controls\s*,/g

/**
 * Anything that could be a read of `controls`. A property called `controls` is
 * not one, and an object key is let through as one: keeping a declaration
 * nothing reads costs a line, and dropping one something reads is the
 * `controls is not defined` this exists to stop.
 */
const READS_CONTROLS = /(?<![.\w$])controls\b/

/** A line with its strings and comments taken out, as far as one line can tell. */
function codeOf(line: string): string {
  if (/^\s*(?:\*|\/\*|\/\/)/.test(line)) return ''
  return stripStrings(line).replace(/\/\/.*$/, '')
}

/**
 * The default export, in one of the two shapes the rewrite can wrap, or `null`
 * for a design with none.
 *
 * Any other shape — an anonymous function, an arrow, `export { X as default }` —
 * is refused by its line rather than written out: the gallery would still call
 * it with `{}`, and a final that draws nothing is the failure this exists to stop.
 */
function defaultExportOf(
  lines: string[],
  basename = 'the design',
): { line: number; name: string; form: 'function' | 'name' } | null {
  for (const [line, text] of lines.entries()) {
    const fn = /^export default function\s+([A-Za-z_$][\w$]*)/.exec(text)
    if (fn?.[1] !== undefined) return { line, name: fn[1], form: 'function' }
    const bare = /^export default ([A-Za-z_$][\w$]*)\s*;?\s*$/.exec(text)
    if (bare?.[1] !== undefined) return { line, name: bare[1], form: 'name' }
    if (/^export default\b/.test(text) || /^export\s*\{[^}]*\bas\s+default\b/.test(text)) {
      throw new Error(
        `${basename}:${line + 1} exports its default in a shape pick cannot feed values to.\n` +
          `  Write it as \`export default function Name(props)\` so the settled file can wrap it.`,
      )
    }
  }
  return null
}

/**
 * The line ranges of every specimen except the one being kept.
 *
 * Brace-counted from each entry's own key, which is enough because a specimen is
 * a value in one object literal and the file was written by the harness's own
 * template. A `render` body may contain braces of its own and they balance, so
 * the count reaches the entry's end rather than stopping inside it.
 */
function unpicked(source: string[], only: string): [number, number][] {
  const start = source.findIndex((line) => /^export const specimens\b/.test(line))
  if (start < 0) return []

  const cut: [number, number][] = []
  for (let i = start + 1; i < source.length; i += 1) {
    const key = /^\s{2}(\w+):\s*\{/.exec(source[i] ?? '')?.[1]
    if (key === undefined) continue
    const end = closes(source, i)
    if (key !== only) cut.push([i, end])
    i = end
  }
  return cut
}

/** The line closing the block a line opens, by brace count. */
function closes(source: string[], from: number): number {
  let depth = 0
  for (let i = from; i < source.length; i += 1) {
    for (const ch of stripStrings(source[i] ?? '')) {
      if (ch === '{') depth += 1
      else if (ch === '}') depth -= 1
    }
    if (depth <= 0) return i
  }
  return source.length - 1
}

/**
 * What the design imports from the files beside it, as one line per import.
 *
 * The file is complete about its *values* and not about its *code*, and nothing
 * in it said so. `FIXTURES` is invented data to throw away and `PagePreview` may
 * be worth porting, and a builder cannot tell which is which without opening
 * `shared.tsx` — so the header at least says the file is there and what came
 * from it. A pointer rather than a classification: telling a fixture from a
 * helper means reading that file, which is the thing this deliberately does not
 * do.
 */
function neighbours(source: string[]): string[] {
  const found: string[] = []
  for (const line of source) {
    const match = /^import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+'(\.[^']*)'/.exec(line)
    if (match === null) continue
    const names = (match[1] ?? '')
      .split(',')
      .map((part) => part.trim().replace(/^type\s+/, ''))
      .filter((part) => part !== '')
    if (names.length > 0) found.push(`${names.join(', ')} — from ${match[2] ?? ''}`)
  }
  return found
}

const drawsSpecimens = (source: string[]): boolean =>
  source.some((line) => /^export const specimens\b/.test(line))

type Span = [number, number] | null

/**
 * The design's parameter list, as written, minus its type annotation.
 *
 * Taken verbatim rather than rebuilt from the manifest: whatever the design does
 * in there — renaming a knob away from a name it has already spent, reaching into
 * a scope, giving something a default — keeps working, and none of it has to be
 * understood here.
 */
function destructure(signature: string): string {
  // A plain name — `Design(v: PageValues)` — is its own pattern. Looked for
  // before the brace, because the brace that follows it belongs to the body or
  // to the type, and neither is a pattern.
  const plain = /^\(\s*([A-Za-z_$][\w$]*)\s*(?::|\))/.exec(signature.slice(signature.indexOf('(')))
  if (plain?.[1] !== undefined) return plain[1]

  const open = signature.indexOf('{')
  if (open < 0) throw new Error('the design takes no parameters — there is nothing to feed')

  let depth = 0
  for (let i = open; i < signature.length; i += 1) {
    const ch = signature[i]
    if (ch === '{') depth += 1
    if (ch === '}') depth -= 1
    if (depth === 0) {
      return (
        signature
          .slice(open, i + 1)
          .split('\n')
          .map((line) => line.trim())
          .filter((line) => line !== '')
          .join(' ')
          // The pattern arrives as written, which for a multi-line one means a
          // trailing comma before the brace. Harmless, and it reads as a slip in a
          // file whose whole claim is that it was written carefully.
          .replace(/,\s*\}$/, ' }')
      )
    }
  }
  throw new Error("could not find the end of the design's parameter list")
}

/**
 * `defineControls` and `Props` describe knobs, and there are none left — unless
 * a sheet's helper still reads the declaration, which keeps `defineControls`; every
 * `useTweak` call became a setter. Left in place they are an unused import in a
 * file whose whole claim is that nothing here is adjustable.
 */
function shrinkImport(line: string, keepsManifest = false): string {
  if (!/^import .*from 'atelier'/.test(line)) return line
  const gone = keepsManifest ? /^(type Props|useTweak)$/ : /^(defineControls|type Props|useTweak)$/
  const kept = (/^import\s*\{([^}]*)\}/.exec(line)?.[1] ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '' && !gone.test(part))
  return kept.length === 0 ? '' : `import { ${kept.join(', ')} } from 'atelier'`
}

/** Runs of blank lines left by the removals, closed up. */
function collapse(lines: string[]): string[] {
  const out: string[] = []
  for (const line of lines) {
    if (line.trim() === '' && (out.at(-1) ?? '').trim() === '') continue
    out.push(line)
  }
  return out
}

/**
 * A value as it would be written by hand, with the option's *name* alongside it
 * wherever the two differ.
 *
 * `ink: '#96938a'` is what the component receives; `faint` is what somebody
 * chose. `references/controls.md` makes the point that the saved file speaks the
 * design system's vocabulary rather than repeating resolved values — and
 * resolving is exactly what this file has to do, so the name comes along as a
 * comment rather than being lost.
 */
function literal(value: unknown, chosen: unknown, indent: string): string {
  if (isObject(value)) {
    const held = isObject(chosen) ? chosen : {}
    const inner = Object.entries(value).map(
      ([key, entry]) =>
        `${indent}  ${ident(key)}: ${literal(entry, held[key], `${indent}  `)},${note(entry, held[key])}`,
    )
    return `{\n${inner.join('\n')}\n${indent}}`
  }
  // `propsOf` leaves a not-sent knob out of the object entirely rather than
  // setting it to undefined, so every value that reaches here stringifies.
  return typeof value === 'string' ? quoted(value) : JSON.stringify(value)
}

/**
 * A string in single quotes, the way the rest of a design is written.
 *
 * Swapping JSON's outer quotes for single ones is not enough: JSON leaves `'`
 * bare, so a knob holding `it's` wrote a file that does not parse. The escapes
 * are walked as pairs so a `\\` is never mistaken for the start of a `\"`.
 */
function quoted(value: string): string {
  const inner = JSON.stringify(value)
    .slice(1, -1)
    .replace(/\\.|'/g, (match) => (match === '\\"' ? '"' : match === "'" ? "\\'" : match))
  return `'${inner}'`
}

/** The option's name, where it differs from what the option resolved to. */
function note(value: unknown, chosen: unknown): string {
  return typeof chosen === 'string' && chosen !== value ? `  // ${chosen}` : ''
}

/** `size` bare, anything else quoted — a generated file should read as written. */
function ident(key: string): string {
  return /^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key)
}

function header(
  from: string,
  settled: boolean,
  held: string,
  imports: string[],
  live: Live[],
): string {
  const every = live.length === 0 ? 'every knob' : 'every output knob'
  const values = settled
    ? ` * \`${held}\` below holds ${every} at the value that was chosen for it.`
    : ` * \`${held}\` below holds ${every} — but NOTHING WAS SAVED for this design, so\n` +
      ` * those are the manifest defaults rather than anybody's decision.`
  const state =
    live.length === 0
      ? ''
      : ` * ${live.map((knob) => `\`${knob.path}\``).join(', ')} ${live.length === 1 ? 'is a state knob' : 'are state knobs'} — where the design was left\n` +
        ` * standing rather than a decision about it — so ${live.length === 1 ? 'it is' : 'they are'} \`useState\` in the body,\n` +
        ` * starting from the saved value, and a control in the design can still move ${live.length === 1 ? 'it' : 'them'}.\n`

  return `/**
 * Settled — generated by \`atelier pick\` from ${from}.
 *
${values}
${state} * There is no \`controls\` export and no panel: this renders one fixed state, and
 * it reads top to bottom with nothing to cross-reference against a JSON file.
 *
 * DERIVED. The round it came from is the record and holds the reasoning;
 * regenerate this rather than editing it.
 *
 * Adopting it: this is still a design. The data is invented, nothing fetches,
 * nothing fails, and the structure was chosen to make an argument rather than to
 * be maintained. What carries over is the layout, the values below, and the
 * relationships between them.
 *
 * The reasoning is in \`notes.md\` beside this file, copied from the round —
 * including anything the round left open, which no value here can tell you.
 *
${imports.length === 0 ? ' * Nothing is imported from beside this file.' : ` * Complete about its values, not about its code. It also imports:\n${imports.map((line) => ` *   ${line}`).join('\n')}\n * Those files are copied beside it. Invented fixtures go no further than the\n * mockup; helpers may be worth porting. You have to open them to tell which.`}
 */
`
}
