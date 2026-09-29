import fs from 'node:fs'
import { UsageError } from '@tiniestfox/kit/errors'
import path from 'node:path'
import { asString, parseArgs } from '@tiniestfox/kit/args'
import { importSpecifier, type Specifier } from '../lib/hostConfig.ts'
import { discover, requireAtelierDir, roundDirFrom } from '../lib/paths.ts'

/**
 * Copies real components into a round, frozen, with their imports repointed.
 *
 * The rule the skill already states is "copy the subject, import its
 * neighbours", and the reason is that designing a change to a component means
 * reaching inside it — you cannot add a knob to something you imported. What the
 * skill does not say is how the copy gets there, so it gets retyped from
 * memory, and a mockup of a component nobody has looked at lately is a mockup of
 * the wrong component.
 *
 * So: `atelier adopt app/ui/Field.tsx app/lib/controls.ts` puts `_field.tsx` and
 * `_controls.ts` in the round and rewrites the relative import between them.
 * Precise, because it is the real file; frozen, because it is a copy and the
 * round stays the record of what things looked like when the decision was made.
 *
 * Everything the copy imports that was *not* adopted is repointed at the real
 * file instead — via the alias in `.atelier/atelier.config.json` where one covers
 * it. That is the split the command exists for: the subject is frozen so you can
 * open it up, and its neighbours stay live so they are today's neighbours.
 *
 * `_`-prefixed files are already excluded from design discovery, so an adopted
 * file is a sibling the designs import, never a design in its own right.
 */
export function adopt(argv: string[], cwd: string): void {
  const { flags, positional } = parseArgs(argv, {})
  if (positional.length === 0) {
    throw new UsageError('usage: atelier adopt <path>... [--round <ref>]')
  }

  const dir = requireAtelierDir(cwd)
  const studies = discover(dir)
  const roundDir = roundDirFrom(dir, studies, asString(flags['round']))

  const named = positional.map((entry) => path.resolve(cwd, entry))
  for (const source of named) {
    if (!fs.existsSync(source)) throw new Error(`no such file: ${path.relative(cwd, source)}`)
  }
  const sources = withStyles(named)

  // Built before anything is written, because the rewrite has to know the whole
  // adopted set: an import is only repointed if its target is also coming along.
  const naming = new Map(sources.map((source) => [source, adoptedName(source)]))

  const written: string[] = []
  const live: Live[] = []
  const stranded: string[] = []

  for (const source of sources) {
    const name = naming.get(source) ?? adoptedName(source)
    const target = path.join(roundDir, name)
    const rewritten = repoint(fs.readFileSync(source, 'utf8'), source, naming, {
      dir,
      roundDir,
      live,
      stranded,
    })
    fs.writeFileSync(target, rewritten)
    written.push(path.relative(cwd, target))
  }

  console.log(`\n  adopted into ${path.relative(dir, roundDir)}\n`)
  for (const file of written) console.log(`    ${file}`)

  if (live.length > 0) {
    // The neighbours. Repointed at the real files rather than at copies, which is
    // the split the whole command is built on: the subject is frozen, the things
    // around it stay live and are free to move.
    console.log(`\n  left live`)
    const seen = new Set<string>()
    for (const { from, to } of live) {
      if (seen.has(from)) continue
      seen.add(from)
      console.log(`    ${from.padEnd(28)} ${to.text}`)
    }
  }

  // Says the same thing `inject` says, for the same reason: a relative import out
  // of a round works and quietly couples it to a directory layout free to move.
  if (live.some(({ to }) => !to.aliased)) {
    console.log(
      `\n  no alias covers these — add one to .atelier/atelier.config.json,\n` +
        `  e.g. { "alias": { "@": "src" } }, and the imports become "@/ui/…"`,
    )
  }

  if (stranded.length > 0) {
    // Not fatal: half an adoption that says what is missing beats none, and the
    // fix is usually to name the other file on the same command line.
    console.log(`\n  still pointing outside the round — adopt these too, or edit by hand:`)
    for (const specifier of new Set(stranded)) console.log(`    ${specifier}`)
  }
  console.log()
}

/**
 * `app/ui/fields/Colour.tsx` → `_colour.tsx`.
 *
 * Flattened and lowercased, which is the convention the rounds that did this by
 * hand already settled on. Flattening can collide — two `index.ts` would — and
 * that is worth an error rather than a silent overwrite.
 */
function adoptedName(source: string): string {
  const ext = path.extname(source)
  return `_${path.basename(source, ext).toLowerCase()}${ext}`
}

const IMPORT_RE = /(from\s+|import\s+|require\()(['"])(\.[^'"]*)\2/g

/** One neighbour that stayed live: what it said, and what the copy says instead. */
type Live = { from: string; to: Specifier }

type Repoint = { dir: string; roundDir: string; live: Live[]; stranded: string[] }

/**
 * Repoints relative specifiers — at the adopted copy if there is one, otherwise
 * at the real file.
 *
 * Bare specifiers (`react`, `atelier`) are left alone: they resolve inside the
 * round exactly as they did outside it. So are ones that already carry an alias,
 * which the regex cannot see and which already work, because `createViteConfig`
 * installs the host's aliases into the dev server.
 *
 * A relative specifier whose target was *not* adopted used to be reported and
 * left alone, which meant every adoption of a file with neighbours came out with
 * broken imports: `../../format/ids` resolves to nothing from a round's depth.
 * It is now written the way the round would have to write it by hand — aliased
 * if the config covers it — which is the same answer `atelier inject` gives, from
 * the same function.
 *
 * Stylesheets are the exception. `IMPORT_RE` also matches a CSS `@import './x.css'`
 * via its `import\s+` branch, and `withStyles` has already pulled every relative
 * stylesheet into the round, so anything left unresolved there is a file that does
 * not exist. Rewriting that to an alias would turn a missing file into a
 * plausible-looking one.
 */
function repoint(
  code: string,
  source: string,
  naming: Map<string, string>,
  { dir, roundDir, live, stranded }: Repoint,
): string {
  // The directory the *original* sits in, which is what an incoming specifier is
  // relative to. Not where the copy is going — that is `roundDir`, and confusing
  // the two writes a specifier that resolves from the wrong place.
  const sourceDir = path.dirname(source)
  const isStyle = STYLE_RE.test(source)

  return code.replace(IMPORT_RE, (match, head: string, quote: string, specifier: string) => {
    const target = path.resolve(sourceDir, specifier)

    const adopted = resolveSpecifier(target, naming)
    if (adopted !== null) return `${head}${quote}./${adoptedSpecifier(adopted)}${quote}`

    if (isStyle) {
      stranded.push(specifier)
      return match
    }

    const spec = importSpecifier(target, roundDir, dir)
    live.push({ from: specifier, to: spec })
    return `${head}${quote}${spec.text}${quote}`
  })
}

const MODULE_EXT = new Set(['.ts', '.tsx', '.js', '.jsx'])
const STYLE_RE = /\.(?:css|scss|sass|less)$/
const CSS_IMPORT_RE = /@import\s+(['"])(\.[^'"]*)\1/g

/**
 * How the rewritten import should name the copy.
 *
 * A module drops its extension, because that is how it was written and how Vite
 * resolves it. A stylesheet keeps it: `./tab.css` shortened to `./tab` resolves
 * to nothing, and the failure lands at render time as an unstyled component
 * rather than at adopt time as a missing file.
 */
function adoptedSpecifier(resolved: string): string {
  const ext = path.extname(resolved)
  return MODULE_EXT.has(ext) ? path.basename(resolved, ext) : path.basename(resolved)
}

/**
 * A component's own stylesheet comes with it.
 *
 * `import './tab.css'` is not a dependency you might reasonably want to leave
 * live — it is part of the component, and a copy without it is a copy that does
 * not look like the thing. So adopting `Tab.tsx` adopts `tab.css`, and any
 * `@import` that stylesheet makes of its own, without anyone having to name
 * them on the command line.
 *
 * Only stylesheets, and only relative ones. A sibling *component* is a real
 * choice — adopt it and it is yours to change, leave it and it stays live — and
 * that choice is the point of naming sources explicitly.
 */
function withStyles(sources: string[]): string[] {
  const found = new Set(sources)
  const queue = [...sources]

  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    let code: string
    try {
      code = fs.readFileSync(file, 'utf8')
    } catch {
      continue
    }
    const dir = path.dirname(file)
    const pattern = STYLE_RE.test(file) ? CSS_IMPORT_RE : IMPORT_RE
    pattern.lastIndex = 0

    for (const match of code.matchAll(pattern)) {
      const specifier = match[STYLE_RE.test(file) ? 2 : 3]
      if (specifier === undefined || !STYLE_RE.test(specifier)) continue
      const target = path.resolve(dir, specifier)
      if (found.has(target) || !fs.existsSync(target)) continue
      found.add(target)
      queue.push(target)
    }
  }

  return [...found]
}

/** Import specifiers usually drop the extension, so the lookup has to add it back. */
function resolveSpecifier(target: string, naming: Map<string, string>): string | null {
  const direct = naming.get(target)
  if (direct !== undefined) return direct

  for (const [source, name] of naming) {
    const ext = path.extname(source)
    if (source === `${target}${ext}` || source === path.join(target, `index${ext}`)) return name
  }
  return null
}
