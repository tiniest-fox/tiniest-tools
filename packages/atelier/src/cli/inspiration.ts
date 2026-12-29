// # `atelier inspiration`
//
// The agent's side of a study's references: adding websites and pictures, recording what the
// person said about them in chat, clearing out the ones nobody reacted to, and reading it all
// back. The person's side is the gallery, and both write through `src/lib/inspiration.ts`.

import fs from 'node:fs'
import path from 'node:path'
import { asString, type Flags, parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import { formatReport, heading, json } from '@tiniestfox/kit/report'
import {
  addReference,
  keptBecause,
  type Reference,
  referencesOf,
  removeReference,
  replacePicture,
  setApproval,
} from '../lib/inspiration.ts'
import {
  currentMonth,
  discover,
  findAtelierDir,
  PROOF,
  requireAtelierDir,
  slugify,
  type Study,
  studyNamed,
} from '../lib/paths.ts'
import { ensureInit } from './init.ts'
import { launch } from './manifest.ts'
import { retakeOf, setReport, setSections } from './references.ts'
import { type Captured, captureWebsite } from './website.ts'

const USAGE = `usage: atelier inspiration add <study> <url> --line "<what to look at>" [--name <name>] [--at "<words on the page>"|<n>%] [--image <file>]
       atelier inspiration add <study> --image <file> --line "<what to look at>" [--name <name>]
       atelier inspiration picture <study> <n> [<file>] [--at …]
       atelier inspiration approve <study> <n>... [--undo]
       atelier inspiration remove <study> <n>...
       atelier inspiration read <study> [--json]`

/** Takes a page's picture. A test hands in its own. */
export type Capture = (url: string, words: string | null) => Promise<Captured>

/** Does what the first word asks. */
export async function inspiration(
  argv: string[],
  cwd: string,
  capture: Capture = captureOnce,
): Promise<void> {
  const { flags, positional } = parseArgs(argv, { booleans: ['json', 'undo'] })
  const [verb, ref, ...rest] = positional
  if (verb === undefined || ref === undefined) throw new UsageError(USAGE)
  switch (verb) {
    case 'add':
      return add(ref, rest, flags, { cwd, capture })
    case 'picture':
      return picture(ref, rest, flags, { cwd, capture })
    case 'approve':
      return approve(studyFor(ref, cwd), rest, flags['undo'] !== true)
    case 'remove':
      return remove(studyFor(ref, cwd), rest)
    case 'read':
      return read(studyFor(ref, cwd), flags['json'] === true, cwd)
    default:
      throw new UsageError(USAGE)
  }
}

/** Where a command runs, and what takes its pictures. */
type Outside = { cwd: string; capture: Capture }

/** One page in a browser of its own. */
async function captureOnce(url: string, words: string | null): Promise<Captured> {
  const browser = await launch()
  try {
    return await captureWebsite(browser, url, words)
  } finally {
    await browser.close()
  }
}

// ## Naming things

/** The study a ref names. */
function studyFor(ref: string, cwd: string): Study {
  const study = studyNamed(discover(requireAtelierDir(cwd)), ref)
  if (study === null) {
    throw new Error(`no study called "${ref}" — references belong to a study, not to a round of it`)
  }
  return study
}

/** The references these numbers name, or an error before anything is changed. */
function numbered(study: Study, numbers: string[]): Reference[] {
  if (numbers.length === 0) throw new UsageError(USAGE)
  const all = referencesOf(study)
  return numbers.map((said) => {
    const found = all.find(({ n }) => String(n) === said)
    if (found !== undefined) return found
    const names = all.map(({ n }) => n).join(', ')
    throw new Error(
      `${study.id} has no reference ${said} — it has ${names === '' ? 'none' : names}`,
    )
  })
}

/** The study to add to, which adding starts when there is none, as `atelier new` would. */
function studyToFill(ref: string, cwd: string): { id: string; dir: string; slug: string } {
  const existing = findAtelierDir(cwd)
  const { dir } = ensureInit(existing === null ? cwd : path.dirname(existing))
  const found = studyNamed(discover(dir), ref)
  if (found !== null) return found
  const slug = slugify(ref)
  if (slug === '' || slug === PROOF || ref.includes('/')) {
    throw new Error(`"${ref}" is not a study here, nor a name for a new one`)
  }
  const month = currentMonth()
  return { id: `${month}/${slug}`, dir: path.join(dir, month, slug), slug }
}

// ## Adding

/** Adds one reference. Several of these may run at once. */
async function add(ref: string, rest: string[], flags: Flags, outside: Outside): Promise<void> {
  const [address, extra] = rest
  const line = asString(flags['line'])?.trim() ?? ''
  const name = asString(flags['name'])?.trim() ?? ''
  const image = asString(flags['image'])
  if (extra !== undefined || (address === undefined && image === undefined)) {
    throw new UsageError(USAGE)
  }
  if (line === '') throw new UsageError(`--line says what to look at, and is needed\n${USAGE}`)
  const url = address === undefined ? null : websiteAt(address)
  const place = placeFrom(flags)
  const supplied = image === undefined ? null : supply(image, outside.cwd)

  const study = studyToFill(ref, outside.cwd)
  const taken = supplied ?? (await outside.capture(url?.href ?? '', place.words))
  const n = addReference(study, {
    name: name === '' ? nameFor(url, image) : name,
    url: url?.href ?? null,
    line,
    addedBy: 'agent',
    at: place.at ?? (taken.picture === null ? null : taken.at),
    picture: taken.picture,
    words: place.words,
    problem: taken.problem,
    covered: taken.picture === null ? null : taken.covered,
  })

  console.log(`\n  ${study.id}  reference ${n}`)
  sayTaken(taken, place, retakeOf(study, n))
  console.log()
}

/** What to call a reference nobody named: its site, or its file. */
const nameFor = (url: URL | null, image: string | undefined): string =>
  url === null ? path.parse(image ?? '').name : url.hostname.replace(/^www\./, '')

/** A web address, and nothing else a browser would open: `file:` would put a disk on screen. */
function websiteAt(address: string): URL {
  const url = URL.canParse(address) ? new URL(address) : null
  if (url === null || !['http:', 'https:'].includes(url.protocol)) {
    throw new Error(`"${address}" is not a web address — it starts with https://`)
  }
  return url
}

/** A picture somebody already has, as though it had just been taken. */
function supply(file: string, cwd: string): Captured {
  const at = path.resolve(cwd, file)
  if (!fs.existsSync(at)) throw new Error(`no such file: ${file}`)
  return { picture: fs.readFileSync(at), problem: null, at: null, cut: false, covered: null }
}

/** Where on the page the line is about: some words to find, a share of the way down, or neither. */
type Place = { words: string | null; at: number | null }

/** Reads `--at`: `35%` is a share of the way down, and anything else is words to look for. */
function placeFrom(flags: Flags): Place {
  const said = asString(flags['at'])
  if (said === undefined) return { words: null, at: null }
  const share = /^(\d+(?:\.\d+)?)%$/.exec(said)?.[1]
  if (share === undefined) return { words: said, at: null }
  if (Number(share) > 100) throw new UsageError('--at goes from 0% to 100%')
  return { words: null, at: Number(share) / 100 }
}

/** What came of taking a picture, where an agent would do something about it. */
function sayTaken(taken: Captured, place: Place, retake: string): void {
  if (taken.picture === null) {
    console.log(`  ! no picture — ${taken.problem}`)
    console.log(`    The reference is kept with its link. To give it one:  ${retake} <file>`)
    return
  }
  if (taken.covered !== null) {
    console.log(`  ! the page is probably covered — ${taken.covered}`)
    console.log(`    Look at the picture. To take it again:  ${retake}`)
    console.log(`    To use a picture of your own:  ${retake} <file>`)
  }
  if (taken.cut) console.log('  the page is longer than the picture, which stops partway down')
  if (place.words !== null && place.at === null && taken.at === null) {
    console.log(`  ! "${place.words}" was not found on it, so it opens at the top`)
  }
}

/**
 * Where the line points in a reference's next picture, when nobody says.
 *
 * The page is captured again to be rid of something over it, not because the line changed. So the
 * words it was found by are looked for again. A supplied picture cannot be searched, and keeps the
 * share of the way down.
 */
const placeAgain = ({ at, words }: Reference, searched: boolean): Place => ({
  words,
  at: searched && words !== null ? null : at,
})

/** Takes a reference's picture again, or puts a supplied one in its place. */
async function picture(ref: string, rest: string[], flags: Flags, outside: Outside): Promise<void> {
  const [number, file, extra] = rest
  if (number === undefined || extra !== undefined) throw new UsageError(USAGE)
  const study = studyFor(ref, outside.cwd)
  const [reference] = numbered(study, [number])
  if (reference === undefined) return
  const again = flags['at'] === undefined
  const place = again ? placeAgain(reference, file === undefined) : placeFrom(flags)

  let taken: Captured
  if (file !== undefined) {
    taken = supply(file, outside.cwd)
  } else if (reference.url !== null) {
    taken = await outside.capture(reference.url, place.words)
  } else throw new Error(`${number} has no link to capture, so name a file`)

  console.log(`\n  ${study.id}  reference ${number}`)
  const at = place.at ?? (taken.picture === null ? null : taken.at)
  if (taken.picture !== null) {
    replacePicture(reference, taken.picture, { at, words: place.words, covered: taken.covered })
  }
  sayTaken(taken, place, retakeOf(study, reference.n))
  if (taken.picture !== null && again && at !== null) {
    console.log(`  the line is still about ${Math.round(at * 100)}% down; --at moves it`)
  }
  console.log()
}

// ## What the person said

/** Records a choice the person stated in chat, as the agent's record of it. */
function approve(study: Study, numbers: string[], approved: boolean): void {
  const chosen = numbered(study, numbers)
  console.log()
  for (const reference of chosen) {
    const changed = setApproval(reference, approved, 'agent')
    const now = approved ? 'approved' : 'not approved'
    console.log(`  ${reference.n} ${reference.name}  ${changed ? now : `already ${now}`}`)
  }
  console.log('  Recorded as the person’s choice, written down by the agent.\n')
}

/** Removes references nobody reacted to: all of the ones named, or none. */
function remove(study: Study, numbers: string[]): void {
  const chosen = numbered(study, [...new Set(numbers)])
  const kept = chosen.flatMap((reference) => {
    const reason = keptBecause(reference)
    return reason === null ? [] : [`\n    ${reference.n} ${reference.name} — ${reason}`]
  })
  if (kept.length > 0) throw new Error(`nothing was removed, because these stay:${kept.join('')}`)
  console.log()
  for (const reference of chosen) {
    removeReference(study, reference)
    console.log(`  removed ${reference.n} ${reference.name}`)
  }
  console.log()
}

// ## Reading it back

/** Prints the set and every reaction to it. */
function read(study: Study, asJson: boolean, cwd: string): void {
  const report = setReport(study, cwd)
  if (asJson) {
    console.log(json({ study: study.id, ...report }))
    return
  }
  const count = report.approved.length + report.notApproved.length
  const about = `${count} reference${count === 1 ? '' : 's'}`
  console.log(
    `${formatReport([heading(`${study.slug} / inspiration`, about), ...setSections(report)])}\n`,
  )
}
