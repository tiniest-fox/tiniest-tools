import fs from 'node:fs'
import path from 'node:path'
import { asString, parseArgs } from '../lib/args.ts'
import { importSpecifier, type Specifier } from '../lib/hostConfig.ts'
import { discover, requireAtelierDir, roundDirFrom, TEMPLATES } from '../lib/paths.ts'

/**
 * Wires a round up to change one component inside another, without copying
 * either of them.
 *
 * `atelier adopt` answers where the code you are editing comes from. This
 * answers the other half — how it reaches the composition. Adopting a card so
 * you can restyle the button inside it means adopting the card, and whatever the
 * card reaches through, all the way up; the round fills with copies of code
 * nobody is designing and every copy is a chance to drift from the real thing.
 *
 * So: `atelier inject src/ui/Button.tsx src/ui/Card.tsx` seeds each design in the
 * round with the real `Card` imported live, `Button` imported for its identity,
 * and a rule between them. What the agent writes is the replacement.
 *
 * With one path — `atelier inject src/ui/Card.tsx` — there is nothing to replace
 * and the seed is additive instead: design a new part, splice it into the card's
 * own tree. That is the same argument pointed at a component that does not exist
 * yet, and it is the stronger case for this over `adopt`, because a new footer
 * looks right or wrong against the real card and a recreated one cannot say
 * which.
 *
 * The two compose rather than competing — `atelier adopt src/ui/Button.tsx`
 * first, and the injected replacement can be that copy, opened up and hung with
 * knobs.
 */
export function inject(argv: string[], cwd: string): void {
  const { flags, positional } = parseArgs(argv, {})
  const [first, second] = positional
  if (first === undefined) {
    throw new Error('usage: atelier inject [<target>] <host> [--round <ref>]')
  }

  const dir = requireAtelierDir(cwd)
  const roundDir = roundDirFrom(dir, discover(dir), asString(flags['round']))

  // One path is the host on its own: nothing to replace, so the seed adds.
  const adding = second === undefined
  const host = path.resolve(cwd, adding ? first : second)
  const target = adding ? null : path.resolve(cwd, first)
  for (const file of target === null ? [host] : [target, host]) {
    if (!fs.existsSync(file)) throw new Error(`no such file: ${path.relative(cwd, file)}`)
  }

  const hostSpec = importSpecifier(host, roundDir, dir)
  const hostName = mainExport(host)
  const targetSpec = target === null ? null : importSpecifier(target, roundDir, dir)
  const targetName = target === null ? null : mainExport(target)

  const seedFile = adding ? 'variant-inject-add.tsx' : 'variant-inject.tsx'
  const template = fs.readFileSync(path.join(TEMPLATES, seedFile), 'utf8')
  const seed = fs.readFileSync(path.join(TEMPLATES, 'variant.tsx'), 'utf8')
  const project = path.basename(path.dirname(roundDir))

  const wired: string[] = []
  const skipped: string[] = []

  for (const file of variantsIn(roundDir)) {
    const stem = path.basename(file, '.tsx')
    const display = titleOf(fs.readFileSync(file, 'utf8')) ?? stem
    /*
     * Only a file that is still the untouched seed is rewritten. Anything else
     * gets the block printed for it instead: silently overwriting a design the
     * agent has already written is the one unrecoverable thing this command
     * could do, and the byte-compare is the same trick `ensureInit` uses to
     * decide whether a generated file is still generated.
     */
    if (!isPristine(fs.readFileSync(file, 'utf8'), seed, stem, display, project)) {
      skipped.push(path.relative(cwd, file))
      continue
    }
    fs.writeFileSync(
      file,
      template
        .replaceAll('__NAME__', display)
        .replaceAll('__VARIANT__', stem)
        .replaceAll('__PROJECT__', project)
        .replaceAll('__HOST_IMPORT__', hostSpec.text)
        .replaceAll('__TARGET_IMPORT__', targetSpec?.text ?? '')
        .replaceAll('__ADDITION__', pascal(stem))
        .replaceAll('__REPLACEMENT__', `${pascal(stem)}${targetName ?? ''}`)
        .replaceAll('__HOST__', hostName)
        .replaceAll('__TARGET__', targetName ?? ''),
    )
    wired.push(path.relative(cwd, file))
  }

  report({ roundDir, dir, wired, skipped, hostName, hostSpec, targetName, targetSpec })
}

type Report = {
  roundDir: string
  dir: string
  wired: string[]
  skipped: string[]
  hostName: string
  hostSpec: Specifier
  targetName: string | null
  targetSpec: Specifier | null
}

function report({ roundDir, dir, wired, skipped, ...names }: Report): void {
  const what =
    names.targetName === null
      ? `a new part inside ${names.hostName}`
      : `${names.targetName} inside ${names.hostName}`
  console.log(`\n  ${what} — ${path.relative(dir, roundDir)}\n`)
  for (const file of wired) console.log(`    ${file}`)
  if (wired.length === 0) console.log(`    nothing seeded`)

  console.log(`\n  imports`)
  console.log(`    ${names.hostName.padEnd(20)} ${names.hostSpec.text}`)
  if (names.targetName !== null && names.targetSpec !== null) {
    console.log(`    ${names.targetName.padEnd(20)} ${names.targetSpec.text}`)
  }

  // A relative import out of a round works and quietly couples it to a directory
  // layout that is free to move. The config entry is the intended fix, and it is
  // one line, so it is worth saying rather than leaving to be discovered.
  if (!names.hostSpec.aliased || names.targetSpec?.aliased === false) {
    console.log(
      `\n  no alias covers these — add one to .atelier/atelier.config.json,\n` +
        `  e.g. { "alias": { "@": "src" } }, and the imports become "@/ui/…"`,
    )
  }

  if (skipped.length > 0) {
    console.log(`\n  already written, so left alone — add the rule by hand:`)
    for (const file of skipped) console.log(`    ${file}`)
    const rule =
      names.targetName === null || names.targetSpec === null
        ? `    inject([[${names.hostName}, inside((tree) => append(tree, <Mine />))]])`
        : `    import { ${names.targetName} } from '${names.targetSpec.text}'\n` +
          `    inject([[${names.targetName}, (p) => <Mine {...p} />]])`
    console.log(`\n${rule}`)
  }
  console.log()
}

/** `_`-prefixed and `shared.*` are not designs — the same rule discovery uses. */
function variantsIn(roundDir: string): string[] {
  return fs
    .readdirSync(roundDir)
    .filter((name) => name.endsWith('.tsx') && !/^(_|shared\.|\.)/.test(name))
    .toSorted()
    .map((name) => path.join(roundDir, name))
}

const isPristine = (
  code: string,
  seed: string,
  stem: string,
  display: string,
  project: string,
): boolean =>
  code ===
  seed
    .replaceAll('__NAME__', display)
    .replaceAll('__VARIANT__', stem)
    .replaceAll('__PROJECT__', project)

/** `meta.name` as written, so re-seeding keeps whatever the round was called. */
function titleOf(code: string): string | null {
  return /name:\s*'([^']*)'/.exec(code)?.[1] ?? /name:\s*"([^"]*)"/.exec(code)?.[1] ?? null
}

/**
 * The component a file is about.
 *
 * A regex, and it is worth being honest that regex-parsing TypeScript is how you
 * get subtly wrong output. It is acceptable only because the failure is loud and
 * immediate — a binding error in the frame the moment the server renders it —
 * and because the guess is printed, so a wrong one is visible before anyone
 * opens a browser.
 */
function mainExport(file: string): string {
  const code = fs.readFileSync(file, 'utf8')
  const named =
    /export\s+default\s+function\s+([A-Z]\w*)/.exec(code)?.[1] ??
    /export\s+(?:function|const|class)\s+([A-Z]\w*)/.exec(code)?.[1]
  return named ?? pascal(path.basename(file, path.extname(file)))
}

function pascal(value: string): string {
  return value
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('')
}
