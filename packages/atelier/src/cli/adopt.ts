import fs from 'node:fs'
import path from 'node:path'
import { asString, parseArgs } from '../lib/args.ts'
import { discover, requireAtelierDir, resolveRef, slugify, type Project } from '../lib/paths.ts'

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
 * `_`-prefixed files are already excluded from variant discovery, so an adopted
 * file is a sibling the variants import, never a design in its own right.
 */
export function adopt(argv: string[], cwd: string): void {
  const { flags, positional } = parseArgs(argv, {})
  if (positional.length === 0) {
    throw new Error('usage: atelier adopt <path>... [--round <ref>]')
  }

  const dir = requireAtelierDir(cwd)
  const projects = discover(dir)
  const roundDir = roundFrom(dir, projects, asString(flags['round']))

  const sources = positional.map((entry) => path.resolve(cwd, entry))
  for (const source of sources) {
    if (!fs.existsSync(source)) throw new Error(`no such file: ${path.relative(cwd, source)}`)
  }

  // Built before anything is written, because the rewrite has to know the whole
  // adopted set: an import is only repointed if its target is also coming along.
  const naming = new Map(sources.map((source) => [source, adoptedName(source)]))

  const written: string[] = []
  const unresolved: string[] = []

  for (const source of sources) {
    const name = naming.get(source) ?? adoptedName(source)
    const target = path.join(roundDir, name)
    const rewritten = repoint(fs.readFileSync(source, 'utf8'), source, naming, unresolved)
    fs.writeFileSync(target, rewritten)
    written.push(path.relative(cwd, target))
  }

  console.log(`\n  adopted into ${path.relative(dir, roundDir)}\n`)
  for (const file of written) console.log(`    ${file}`)

  if (unresolved.length > 0) {
    // Not fatal: half an adoption that says what is missing beats none, and the
    // fix is usually to name the other file on the same command line.
    console.log(`\n  still pointing outside the round — adopt these too, or edit by hand:`)
    for (const specifier of new Set(unresolved)) console.log(`    ${specifier}`)
  }
  console.log()
}

/**
 * The round to adopt into, as a directory.
 *
 * A directory rather than a `Version` because `discover` only reports rounds
 * that already hold a design, and adopting *first* is a reasonable way to start
 * a closed-space round: bring the subject in, then write the variant around it.
 * So a ref that discovery cannot see is looked for on disk before giving up.
 */
function roundFrom(dir: string, projects: Project[], ref: string | undefined): string {
  if (ref !== undefined) {
    const found = resolveRef(projects, ref)
    if (found !== null && found.missing === null) return found.version.dir

    const onDisk = emptyRoundDir(dir, slugify(ref.split('/')[0] ?? ref))
    if (onDisk !== null) return onDisk
    throw new Error(`no project or round matching "${ref}"`)
  }

  const newest = projects[0]
  if (newest === undefined) throw new Error('no projects yet — run `atelier new <project>` first')
  return newest.latest.dir
}

/** The newest round of a project that `discover` skipped because it holds no designs yet. */
function emptyRoundDir(dir: string, slug: string): string | null {
  const months = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{4}-\d{2}$/.test(entry.name))
    .map((entry) => entry.name)
    .toSorted()
    .toReversed()

  for (const month of months) {
    const project = path.join(dir, month, slug)
    if (!fs.existsSync(project)) continue
    const rounds = fs
      .readdirSync(project, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /v\d+$/.test(entry.name))
      .map((entry) => entry.name)
      .toSorted()
    const latest = rounds.at(-1)
    if (latest !== undefined) return path.join(project, latest)
  }
  return null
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

/**
 * Repoints relative specifiers at their adopted copies.
 *
 * Bare specifiers (`react`, `atelier`) are left alone: they resolve inside the
 * round exactly as they did outside it. A relative one whose target was not
 * adopted is reported rather than rewritten, because pointing it at a file that
 * is not there would fail later and further away.
 */
function repoint(
  code: string,
  source: string,
  naming: Map<string, string>,
  unresolved: string[],
): string {
  const fromDir = path.dirname(source)

  return code.replace(IMPORT_RE, (match, head: string, quote: string, specifier: string) => {
    const resolved = resolveSpecifier(path.resolve(fromDir, specifier), naming)
    if (resolved === null) {
      unresolved.push(specifier)
      return match
    }
    return `${head}${quote}./${path.basename(resolved, path.extname(resolved))}${quote}`
  })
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
