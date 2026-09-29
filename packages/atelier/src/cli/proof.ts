import fs from 'node:fs'
import path from 'node:path'
import { asString, parseArgs } from '@tiniestfox/kit/args'
import { importSpecifier } from '../lib/hostConfig.ts'
import { proofDir, proofStudy, requireAtelierDir, slugify, TEMPLATES } from '../lib/paths.ts'
import { importLine, mainExport } from './inject.ts'

/**
 * Seeds a look at a component that already exists.
 *
 * `adopt` and `inject` both answer a question about a *round* — where the code
 * being redesigned comes from, and how it reaches the composition it lives in.
 * This answers a question with no round behind it: the component is built, it
 * is in the source tree, and you want to see it. Nothing is being chosen, so
 * there is no study to open and nothing to keep afterwards.
 *
 * What it writes is one file in `.atelier/proof/`, importing the real component
 * live. Live rather than copied, which is the opposite of `adopt`'s rule and
 * for the opposite reason: a proof is worthless if it drifts from the thing it
 * claims to be showing, and there is no record here for a copy to protect.
 *
 * The command is a convenience over the directory, not a gate on it — anything
 * dropped in `.atelier/proof/` is served. What it buys is the import specifier
 * resolved the same way the dev server will resolve it, and a wrapper that
 * takes no props, which is the one part of a proof that fails silently when it
 * is got wrong.
 */
export function proof(argv: string[], cwd: string): void {
  const { flags, positional } = parseArgs(argv, {})
  const dir = requireAtelierDir(cwd)
  const root = proofDir(dir)

  const first = positional[0]
  if (first === undefined) return report(dir, root, cwd)

  const target = path.resolve(cwd, first)
  if (!fs.existsSync(target)) throw new Error(`no such file: ${path.relative(cwd, target)}`)

  const name = slugify(asString(flags['as']) ?? path.basename(target, path.extname(target)))
  if (name === '') throw new Error(`"${first}" does not reduce to a usable name`)

  const file = path.join(root, `${name}.tsx`)
  // Never overwrite. A proof is hand-written and the only copy of whatever
  // fixture is in it; `--as` is one word, and re-running the command against
  // the same component is a likelier accident than wanting it blank again.
  if (fs.existsSync(file)) {
    throw new Error(
      `${path.relative(cwd, file)} already exists — edit it, delete it, or pass --as <name>`,
    )
  }

  fs.mkdirSync(root, { recursive: true })
  const main = mainExport(target)
  const spec = importSpecifier(target, root, dir)

  fs.writeFileSync(
    file,
    fs
      .readFileSync(path.join(TEMPLATES, 'proof.tsx'), 'utf8')
      .replaceAll('__IMPORT_LINE__', importLine(main, spec.text))
      .replaceAll('__COMPONENT__', main.name)
      .replaceAll('__NAME__', titleCase(name)),
  )

  console.log(`\n  ${main.name} on the proof — ${path.relative(cwd, file)}\n`)
  // The component is a regex guess (see `mainExport`), so print it: a wrong one
  // binds `undefined` and renders blank, and this is the cheapest place to
  // notice before a browser is involved.
  console.log(`    ${importLine(main, spec.text)}`)

  if (!spec.aliased) {
    console.log(
      `\n  no alias covers that — add one to .atelier/atelier.config.json,\n` +
        `  e.g. { "alias": { "@": "src" } }, and the import becomes "@/…"`,
    )
  }

  console.log(`\n  Give it realistic props, then:  atelier read proof/${name}`)
  console.log(`  Done with it:                   rm ${path.relative(cwd, file)}\n`)
}

/** What is on the proof, and how to clear it — the bare `atelier proof`. */
function report(dir: string, root: string, cwd: string): void {
  const study = proofStudy(dir)
  if (study === null) {
    console.log(`\n  nothing on the proof`)
    console.log(`  atelier proof <path>   a look at a component that already exists\n`)
    return
  }

  console.log(`\n  ${path.relative(cwd, root)}\n`)
  for (const design of study.latest.designs) {
    console.log(`    ${design.basename.padEnd(28)} proof/${design.name}`)
  }
  // A proof outlives its usefulness silently — it still renders, so nothing
  // else will ever mention it again. Saying how to clear it is the whole reason
  // this listing exists.
  console.log(`\n  Done with them:  rm -rf ${path.relative(cwd, root)}\n`)
}

/** "user-card" → "User card". Mirrors the one in `new.ts`. */
function titleCase(text: string): string {
  return text.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase())
}
