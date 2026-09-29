import fs from 'node:fs'
import path from 'node:path'
import { findAtelierDir } from '../lib/paths.ts'
import { adopt } from './adopt.ts'
import { inject } from './inject.ts'
import { brief } from './brief.ts'
import { catalogue } from './catalogue.ts'
import { check } from './check.ts'
import { dev } from './dev.ts'
import { exportRound } from './export.ts'
import { ensureInit, init } from './init.ts'
import { list } from './list.ts'
import { newStudy } from './new.ts'
import { note } from './note.ts'
import { pick } from './pick.ts'
import { proof } from './proof.ts'
import { prune } from './prune.ts'
import { read } from './read.ts'
import { shot } from './shot.ts'

const HELP = `
  atelier — design harness

  atelier new <name> [--names a,b|--count 3] [--empty]
                                             start a study; run it again on the same
                                             name to open the next round
  atelier dev [--port <n>] [--open]          serve the gallery + control panel
                                             — already running? it says so and stops
  atelier read [ref] [--scope <name>]        what is actually on screen, as text
                                             — reach for this first; it is ~40x cheaper
  atelier check [ref]                        is anything broken? the one command that fails
                                             — renders, manifest, then every knob
  atelier shot [ref] [--set k=v]             headless PNGs — when you have to *see* it
  atelier proof <path> [--as <name>]         look at a component that already exists
                                             — no study, no round; delete it when done
  atelier adopt <path>... [--round <ref>]    copy real components in, frozen, imports repointed
  atelier inject <target> <host>            replace a component inside a live one, no copies
  atelier inject <host>                     design something new inside a live one
                                             — for the subject you are changing, never retype it
  atelier brief [ref] [--json]               a round in a page: claims, knobs, saves, notes
                                             — read this after a context clear, not the .tsx
  atelier export [ref] [--tweakable]         the round as one HTML file that runs anywhere
                                             — the real gallery, no Node, no checkout, no server
                                             — name a design instead and it goes out alone,
                                               with no library, claim, notes or panel around it
                     [--password]            seal it behind a password that ships inside the file
                     [--r2] [--bucket <name>]  publish it, and print the link — via your own wrangler login
                                             — one bucket per owner, named after the git remote
  atelier pick <design> [--add] [--set k=v]  write the settled design into a round of its
                                             own, knobs replaced by the chosen values
                                             — swaps what is there; --add keeps it
  atelier note [ref] "<text>"                write down what was decided, for that brief
  atelier catalogue list                     every component the repo declares, and the
                                             knobs its props types imply — no files, nothing
                                             generated; configure it with "catalogue" in
                                             .atelier/atelier.config.json
  atelier list                               what exists
  atelier prune [study|study/round|proof]    what is taking up room, and the only thing
                     [--derived]             that removes any of it — bare, it just reports
                                             — --derived frees shots, exports and cache,
                                               all of which come back on demand
  atelier init                               set up .atelier/ without creating a study

  Designs live at .atelier/<month>/<study>/<round>/<design>.tsx

  Refs are loose, and every part but the name is optional:
    checkout            latest round        checkout/v1      that round
    checkout/b          latest round, b     checkout/v1/b    that round, b
    2026-07/checkout/b  pinned to a month

  read options   --scope <name>       one data-atelier region — the common call
                 --specimen <name>    one exhibit of a design that draws several
                 --set dark=true      read a particular combination of knobs
                 --css font-family    any computed property, by name
                 --only contrast      one advisory check on its own

  shot options   --width 1280  --height 900  --dpr 1  --out <dir>
                 --full               the whole design — when a shot says it cropped
                 --scope <name>       crop to one data-atelier region — a cheap look
                 --specimen <name>    one exhibit of a design that produces several
                 --set dark=true      render one combination of the design's knobs
                 --sweep pad=sm,md,lg one sheet comparing a knob's values
                 --r2 [--bucket <name>]  publish that PNG, and print the link
                                      — renders at --dpr 2 and never shrinks a sheet:
                                        the reader is a person, not an agent
                                      — the ref must name a design; it cannot be sealed
`

/**
 * Every command takes the same two arguments and prints its own output. Some are
 * synchronous — `run` awaits either.
 */
type Command = (argv: string[], cwd: string) => void | Promise<void>

const COMMANDS: Record<string, Command> = {
  new: newStudy,
  dev,
  read,
  check,
  shot,
  proof,
  adopt,
  inject,
  brief,
  catalogue,
  // Not `export` — a reserved word cannot be a function name. `new: newStudy`
  // above set the same precedent for the same reason.
  export: exportRound,
  pick,
  note,
  list,
  prune,
  init,
}

/**
 * The generated files — `atelier.ts`, the skill, the worked examples — are
 * refreshed before every command rather than by whichever ones happen to write.
 * `dev`, `shot` and `new` each used to do it themselves, on the reasoning that
 * they are where a stale helper is met first: a design written against a newer
 * contract fails to typecheck against an `atelier.ts` predating it, and an
 * example that no longer renders teaches the wrong shape confidently.
 *
 * The commands that did *not* do it are the cheap ones — `brief`, `note`,
 * `list` — and that turned out to be the gap that matters. `brief` is what you
 * read after a context clear, so it is the command most likely to be the first
 * one run in a session, and it was reporting a round out of an `.atelier/` that
 * no command had refreshed. It printed a study missing the examples' notes
 * entirely, which reads as the notes not existing rather than as staleness.
 *
 * It **refreshes but never creates**: `atelier list` in a directory that has
 * never used atelier should say so, not scaffold one. `new` and `init` own
 * creation, and each still calls `ensureInit` itself for the directory it
 * decides on. `ensureInit` compares contents and only writes on a difference,
 * so a re-run costs a dozen file reads and prints nothing — the notes it
 * returns are dropped here, which is what keeps `brief --json` valid JSON.
 */
function refreshGenerated(command: string, cwd: string): void {
  if (command === 'new' || command === 'init') return
  const existing = findAtelierDir(cwd)
  if (existing === null) return
  ensureInit(path.dirname(existing))
}

/**
 * What was actually reached for, one line per invocation.
 *
 * Several things shipped at once here — five flags on `read`, and a skill that
 * argues for reading over shooting — and each was a judgement about what would get
 * used rather than an observation. This is how those get revisited on evidence:
 * which flags are ever passed, and what the read-to-shot ratio settles at once
 * looking is cheap. A month of it is worth more than another argument.
 *
 * The whole CLI rather than `read` alone, because "how is `read` used" is a
 * narrower question than the one worth asking, and the interesting number is a
 * ratio between two commands.
 *
 * Flag *names* without their values: the point is which questions get asked, and a
 * `--set` value is the answer to one, not the shape of it. Best-effort — a command
 * that cannot write this still runs, because failing a `shot` over a log file
 * would be a much worse trade than the one being made here.
 */
function log(command: string, rest: string[], cwd: string): void {
  const dir = findAtelierDir(cwd)
  if (dir === null) return
  const flags = rest
    .filter((arg) => arg.startsWith('--'))
    .map((arg) => arg.split('=')[0])
    .join(' ')
  const line = `${new Date().toISOString()}  ${command}${flags === '' ? '' : ` ${flags}`}\n`
  try {
    fs.appendFileSync(path.join(dir, '.log'), line)
  } catch {
    // Not recorded is survivable; not running is not.
  }
}

export async function run(argv: string[]): Promise<void> {
  const [command, ...rest] = argv
  const cwd = process.cwd()

  if (command === undefined || command === 'help' || command === '--help' || command === '-h') {
    console.log(HELP)
    return
  }

  const handler = COMMANDS[command]
  if (handler === undefined) throw new Error(`unknown command "${command}"\n${HELP}`)

  refreshGenerated(command, cwd)
  log(command, rest, cwd)

  await handler(rest, cwd)
}
