// # `stillroom archive`
//
// Puts a whole experiment in the archive the repository names, as a dated record that is never
// changed. Nothing goes to a remote or a bucket until a person has agreed to that experiment
// going there, having been shown what is in it.

import fs from 'node:fs'
import path from 'node:path'
import type { Place } from '@tiniestfox/kit/archive/place'
import { author } from '@tiniestfox/kit/archive/record'
import type { OpenStore } from '@tiniestfox/kit/archive/shelf'
import { asBoolean, asList, type Flags, parseArgs } from '@tiniestfox/kit/args'
import { UsageError } from '@tiniestfox/kit/errors'
import { fields, formatReport, heading, list, section, WIDTH, wrap } from '@tiniestfox/kit/report'
import { type About, aboutOf, buildRecord, notAnExperiment } from '../archive/build.ts'
import { CONFIG_PATH, ignoredConfig } from '../archive/config.ts'
import {
  type Contents,
  contentsOf,
  type Found,
  leaveOut,
  putBack,
  rememberLeftOut,
  tooMuch,
  totalOf,
} from '../archive/contents.ts'
import { recordRef } from '../archive/record.ts'
import {
  agree,
  destinationOf,
  isAgreed,
  openShelf,
  placeOf,
  readersOf,
  storeRecord,
  unconfirmed,
} from '../archive/shelf.ts'
import { formatOf } from '../exhibit/files.ts'
import { columnsOf } from '../exhibit/table.ts'
import { FILES } from '../experiment/format.ts'
import { experimentsDir, foldersIn, rootOf } from '../experiment/place.ts'
import { sizeOf } from '../page/lookups.ts'
import { STOOD } from './history.ts'
import { named } from './named.ts'

const USAGE = `usage: stillroom archive <experiment> [--leave-out <path>]… [--put-back <path>]…
       stillroom archive <experiment> --confirm`

/** The experiment being archived: its folder and its name. */
type Subject = { dir: string; name: string }

/** Archives the experiment named, or records that a person agreed to it leaving this machine. */
export async function archive(argv: string[], cwd: string, open?: OpenStore): Promise<void> {
  const { flags, positional } = parseArgs(argv, { booleans: ['confirm'] })
  const [name, ...extra] = positional
  const known = new Set(['confirm', 'leave-out', 'put-back'])
  const out = pathsIn(flags, 'leave-out')
  const back = pathsIn(flags, 'put-back')
  const confirming = asBoolean(flags['confirm'])
  // One thing at a time, so what a person agrees to is what they were last shown.
  const mixed = confirming && out.length + back.length > 0
  const stray = Object.keys(flags).some((flag) => !known.has(flag))
  if (name === undefined || extra.length > 0 || stray || mixed) throw new UsageError(USAGE)

  const root = rootOf(cwd)
  const subject = subjectOf(root, name)
  const { dir } = subject
  // Before anything can refuse, so a copy is known by its path even if it is edited next.
  rememberLeftOut(dir)
  const why = notAnExperiment(dir)
  if (why !== null) throw new Error(`${name} cannot be archived: ${why}`)
  const { place, limit } = placeOf(root)
  if (back.length > 0) putBack(dir, back.map(inside(name)))
  if (out.length > 0) leaveOut(dir, out.map(inside(name)))

  // Before agreeing, since what is left out is part of what somebody agrees to.
  const contents = contentsOf(dir)
  const much = tooMuch(dir, contents, { place, limit })
  if (much !== null) throw new Error(tooMuchSays(name, much))

  const destination = destinationOf(root, place)
  if (confirming) confirm(root, subject, contents, place, destination)
  else await store(root, subject, contents, { place, destination, open })
}

/** The experiment here by that name. */
function subjectOf(root: string, name: string): Subject {
  const under = experimentsDir(root)
  const dir = path.join(under, name)
  if (!foldersIn(under).includes(name)) {
    throw new UsageError(`no experiment ${name} in ${path.relative(root, under)}/`)
  }
  return { dir, name }
}

/** The paths a repeatable flag was given. */
const pathsIn = (flags: Flags, key: string): string[] =>
  asList(flags[key]).map((value) => {
    if (typeof value !== 'string' || value === '') {
      throw new UsageError(`--${key} needs a path\n${USAGE}`)
    }
    return value
  })

/** A path as the experiment's folder has it, whether or not it was named from above it. */
const inside =
  (name: string) =>
  (file: string): string => {
    const at = path.posix.normalize(file).replace(/^\.experiments\//, '')
    return at.startsWith(`${name}/`) ? at.slice(name.length + 1) : at
  }

// ## Too large

/** Files one to a line, their sizes in a column. */
const rows = (files: Found[]): string =>
  files.map((one) => `\n    ${sizeOf(one.size).padStart(9)}  ${one.path}`).join('')

/** The refusal of a record that is too large, naming what to choose from. */
function tooMuchSays(name: string, much: NonNullable<ReturnType<typeof tooMuch>>): string {
  const choose =
    much.files.length === 0
      ? ''
      : `. The largest that can be left out:${rows(much.files)}\n  Choose which to leave out:  stillroom archive ${name} --leave-out <path>`
  const stuck =
    much.stuck.length === 0
      ? ''
      : `\n  These cannot be left out, so they have to be made smaller:${rows(much.stuck)}`
  return `${name} was not archived: ${much.why}${choose}${stuck}\n  The limit is "archive.limitMB" in ${CONFIG_PATH}.`
}

// ## Agreeing

/** Shows what would go and to whom, and writes down that somebody agreed. */
function confirm(
  root: string,
  { dir, name }: Subject,
  contents: Contents,
  place: Place,
  destination: string | null,
): void {
  if (destination === null) {
    throw new Error(
      'an archive kept in this clone sends nothing anywhere, so it needs no agreement',
    )
  }
  // Gathered first, so nobody has agreed to a screen that could not be drawn.
  const shown = whatGoes(root, { dir, name }, contents, { place, destination })
  const already = isAgreed(dir, name, destination)
  if (!already) agree(dir, name, destination, author(root))
  console.log(
    formatReport([
      ...shown,
      '',
      ...wrap(
        already
          ? 'Agreed already.'
          : `Agreed: every record of ${name} from now on can go there. Nothing has been sent yet; stillroom archive ${name} sends one.`,
        WIDTH - 2,
      ),
      ...noteOf(root),
    ]),
  )
}

/** What a run left, which a take keeps in a folder of its own, third in the file's path. */
const isLog = (one: Found): boolean => one.path.split('/')[2] === FILES.runs

/** What the take was given, kept the same way. */
const isInput = (one: Found): boolean => one.path.split('/')[2] === FILES.inputs

/** One kind of file a record holds, or nothing when it holds none. */
const part = (title: string, some: Found[], body: string[]): string[] =>
  some.length === 0 ? [] : section(title, [`${some.length}`, sizeOf(totalOf(some))], body)

/**
 * Everything a record would hold, for a person to look at before it leaves: its files, and
 * each thing its manifest says. A test holds this to the manifest, so a new field is said here.
 */
function whatGoes(
  root: string,
  subject: Subject,
  { files, leftOut }: Contents,
  { place, destination }: { place: Place; destination: string },
): string[] {
  const { dir, name } = subject
  const about = aboutOf(root, subject, openShelf(root).repository)
  const logs = files.filter(isLog)
  const tables = files.filter((one) => !isLog(one) && formatOf(one.path) !== null)
  const inputs = files.filter((one) => isInput(one) && !tables.includes(one))
  const rest = files.filter((one) => ![logs, tables, inputs].some((some) => some.includes(one)))
  return [
    heading(name, `${files.length} files`, sizeOf(totalOf(files))),
    '',
    ...fields([
      ['to', destination],
      ['readers', `${readersOf(place, destination)} What is sent is hard to take back.`],
    ]),
    ...section('each record also says', [], fields(alsoSays(about), WIDTH - 6)),
    ...part('tables', tables, list(tables.map((one) => tableSays(dir, one)))),
    ...part('inputs', inputs, named(inputs)),
    ...part('runs', logs, [
      ...wrap('each run’s command, times and errors, and what its code printed:', WIDTH - 4),
      ...named(logs),
    ]),
    ...part('words and code', rest, named(rest)),
    ...(leftOut.length === 0
      ? []
      : section(
          'left out',
          ['each name and size is sent', 'what is in the file stays here'],
          [...named(leftOut), ...wrap(NEW_FILE, WIDTH - 4)],
        )),
  ]
}

/** What leaving a file out cannot hold back, for the person to know before they agree. */
const NEW_FILE =
  'A copy made and edited outside stillroom’s commands, before the next take, run or archive, counts as a new file and would be sent. So does a file named here, once it is renamed and edited that way, and anything a run’s own code writes from one.'

/** What the manifest says beyond the files themselves, a field to a line. */
function alsoSays({
  format,
  experiment,
  repository,
  commit,
  by,
  stages,
}: About): [string, string][] {
  const { owner, name } = repository
  return [
    ['archived by', `${by} — the git name, or else the login, of whoever archives it`],
    [
      'commit',
      `${commit ?? 'none yet'} — the ID of the one this checkout is on when it is archived`,
    ],
    ['repository', owner === null ? name : `${owner}/${name}`],
    ['title', experiment.title],
    ['time', 'when it was archived'],
    [
      'stages',
      stages.length === 0
        ? 'none yet'
        : stages
            .map(
              ({ id, title, tone, current }) =>
                `${id}, ${title}: ${STOOD[tone]}${current ? ', being worked on' : ''}`,
            )
            .join('\n'),
    ],
    [
      'files',
      'each one’s name, size, SHA-256 hash and whether it can be run, and one hash of them all',
    ],
    ['format', `${format}, the version of the record’s layout`],
  ]
}

/** One table: where it is, its size, and its columns, which say what kind of rows it holds. */
function tableSays(dir: string, { path: file, size }: Found): string {
  const format = formatOf(file)
  const columns = format === null ? [] : columnsOf(path.join(dir, file), format)
  return `${file}  ${sizeOf(size)}  —  ${columns.length === 0 ? 'no columns' : columns.join(', ')}`
}

// ## Storing

/** Stores the record, or shows what would go and stops when nobody has agreed. */
async function store(
  root: string,
  subject: Subject,
  contents: Contents,
  to: { place: Place; destination: string | null; open: OpenStore | undefined },
): Promise<void> {
  const { dir, name } = subject
  const { place, destination, open } = to
  if (destination !== null && !isAgreed(dir, name, destination)) {
    console.log(formatReport(whatGoes(root, subject, contents, { place, destination })))
    console.log()
    throw new Error(unconfirmed(name, destination))
  }
  const shelf = openShelf(root, { open, storing: subject })
  // A login that has expired costs a message rather than the wait to read everything.
  await shelf.store.prepare()
  const built = buildRecord(root, subject, shelf.repository)
  await storeRecord(shelf, built)
  const { files, leftOut } = built.record
  console.log(
    formatReport([
      `archived  ${recordRef(built.record)}`,
      `${files.length} files, ${sizeOf(totalOf(files))}, to ${shelf.place}`,
      ...leftOut.map((one) => `left out  ${one.path}  ${sizeOf(one.size)}`),
      ...noteOf(root),
    ]),
  )
}

/** The line about a config file git ignores, when it does. */
function noteOf(root: string): string[] {
  const note = fs.existsSync(path.join(root, CONFIG_PATH)) ? ignoredConfig(root) : null
  return note === null ? [] : ['', ...wrap(note, WIDTH - 2)]
}
