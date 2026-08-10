/**
 * `atelier catalogue list` — what the repo declares, and what its types imply.
 *
 * The first thing the catalogue can do, and deliberately the one with no browser in it.
 * It answers the question that decides whether any of the rest is worth building in a
 * given repo: how many components does this actually reach, and what stops the ones it
 * does not. Text, so it is cheap to run and cheap to read.
 *
 * It prints three things and they are not the same question. **Ready** entries render
 * with nothing written by hand. **Needs a preview** entries have a required prop no type
 * can supply — a domain object, an array, a tagged union — and the fix is one
 * `<Component>.preview.tsx` beside the component. **Skipped** entries take no props at
 * all, which sounds like the easy case and is the hard one: they are routed pages that
 * want a router and a query client, and nothing about a props type touches that.
 */

import path from 'node:path'
import { componentFiles, nearestTsconfig, survey, type Entry } from '../lib/catalogue.ts'
import { readUserConfig } from '../lib/hostConfig.ts'
import { findAtelierDir, hostRoot } from '../lib/paths.ts'

export async function catalogue(argv: string[], cwd: string): Promise<void> {
  const sub = argv[0] ?? 'list'
  if (sub !== 'list')
    throw new Error(`unknown catalogue command: ${sub}\n  try: atelier catalogue list`)

  const dir = findAtelierDir(cwd)
  if (dir === null) throw new Error('no .atelier here — run `atelier init` first')

  const root = hostRoot(dir)
  const config = readUserConfig(dir)
  if (config.catalogue === null) {
    console.log(`
  no catalogue configured

  Add one to ${path.relative(cwd, path.join(dir, 'atelier.config.json')) || 'atelier.config.json'}:

    { "catalogue": { "include": ["src/components"] } }

  Nothing lists the components — the paths are walked and every exported one is an
  entry. Use "exclude" for the ones that should not be.
`)
    return
  }

  const tsconfig = nearestTsconfig(root, config.catalogue.include)
  if (tsconfig === null) {
    throw new Error(
      `no tsconfig.json found above ${config.catalogue.include[0]}\n` +
        `  the catalogue reads your props types, so it needs the project that types them`,
    )
  }

  const files = componentFiles(root, config.catalogue.include, config.catalogue.exclude)
  if (files.length === 0) {
    console.log(`\n  nothing under ${config.catalogue.include.join(', ')}\n`)
    return
  }

  const { entries, skipped, ms } = await survey(root, tsconfig, files)
  const ready = entries.filter((entry) => entry.blockedBy === null)
  const blocked = entries.filter((entry) => entry.blockedBy !== null)

  console.log(`\n  ${files.length} files · ${entries.length} entries · ${ms}ms`)
  console.log(`  ${path.relative(root, tsconfig)}\n`)

  if (ready.length > 0) {
    console.log('  ready — no preview needed')
    for (const entry of ready) console.log(`    ${line(entry)}`)
  }

  if (blocked.length > 0) {
    console.log('\n  needs a preview')
    for (const entry of blocked) {
      console.log(`    ${entry.id.padEnd(38)} ${entry.blockedBy} cannot come from a type`)
    }
  }

  if (skipped.length > 0) {
    console.log('\n  skipped')
    for (const entry of skipped) console.log(`    ${entry.id.padEnd(38)} ${entry.why}`)
  }

  const knobs = ready.reduce((total, entry) => total + entry.knobs.length, 0)
  /*
   * "not blocked", never "render".
   *
   * This is static analysis and it has not drawn anything. A component whose props all
   * resolve can still throw for want of a router or a query client, and saying it renders
   * is a claim nothing here has checked — the kind of confident wrong answer the rest of
   * this file is written to avoid.
   */
  console.log(
    `\n  ${ready.length} of ${entries.length + skipped.length} not blocked, ${knobs} knobs derived\n`,
  )
}

/** `name  7 knobs (2 optional) · 1 callback stubbed` */
function line(entry: Entry): string {
  const optional = entry.knobs.filter((knob) => knob.optional).length
  const parts = [`${entry.knobs.length} knob${entry.knobs.length === 1 ? '' : 's'}`]
  if (optional > 0) parts.push(`${optional} optional`)
  if (entry.fixed.length > 0) parts.push(`${entry.fixed.length} fixed`)
  return `${entry.id.padEnd(38)} ${parts.join(' · ')}`
}
