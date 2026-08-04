import path from 'node:path'
import { findAtelierDir } from '../lib/paths.ts'
import { adopt } from './adopt.ts'
import { inject } from './inject.ts'
import { brief } from './brief.ts'
import { dev } from './dev.ts'
import { ensureInit, init } from './init.ts'
import { list } from './list.ts'
import { newStudy } from './new.ts'
import { note } from './note.ts'
import { shot } from './shot.ts'

const HELP = `
  atelier — design scaffold

  atelier new <name> [--names a,b|--count 3] [--empty]
                                             start a study; run it again on the same
                                             name to open the next round
  atelier dev [--port 4321] [--open]         serve the gallery + control panel
  atelier shot [ref] [--all] [--set k=v]     headless PNGs (for the agent's own eyes)
  atelier adopt <path>... [--round <ref>]    copy real components in, frozen, imports repointed
  atelier inject <target> <host>            replace a component inside a live one, no copies
  atelier inject <host>                     design something new inside a live one
                                             — for the subject you are changing, never retype it
  atelier brief [ref] [--json]               a round in a page: claims, knobs, saves, notes
                                             — read this after a context clear, not the .tsx
  atelier note [ref] "<text>"                write down what was decided, for that brief
  atelier list                               what exists
  atelier init                               set up .atelier/ without creating a study

  Designs live at .atelier/<month>/<study>/<round>/<design>.tsx

  Refs are loose, and every part but the name is optional:
    checkout            latest round        checkout/v1      that round
    checkout/b          latest round, b     checkout/v1/b    that round, b
    2026-07/checkout/b  pinned to a month

  shot options   --width 1280  --height 900  --dpr 1  --full  --out <dir>
                 --scope <name>       crop to one data-atelier region — a cheap look
                 --specimen <name>    one exhibit of a design that produces several
                 --set dark=true      render one combination of the design's knobs
                 --sweep pad=sm,md,lg one sheet comparing a knob's values
`

/**
 * Every command takes the same two arguments and prints its own output. Some are
 * synchronous — `run` awaits either.
 */
type Command = (argv: string[], cwd: string) => void | Promise<void>

const COMMANDS: Record<string, Command> = {
  new: newStudy,
  dev,
  shot,
  adopt,
  inject,
  brief,
  note,
  list,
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

  await handler(rest, cwd)
}
