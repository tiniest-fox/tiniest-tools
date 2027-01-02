import fs from 'node:fs'
import path from 'node:path'
import type { Command, Tool } from '@tiniestfox/kit/cli'
import { report } from '../lib/exporter.ts'
import { findAtelierDir } from '../lib/paths.ts'
import { archive } from './archive.ts'
import { adopt } from './adopt.ts'
import { inject } from './inject.ts'
import { inspiration } from './inspiration.ts'
import { brief } from './brief.ts'
import { catalogue } from './catalogue.ts'
import { check } from './check.ts'
import { dev } from './dev.ts'
import { exportRound } from './export.ts'
import { history } from './history.ts'
import { ensureInit, init } from './init.ts'
import { list } from './list.ts'
import { newStudy } from './new.ts'
import { note } from './note.ts'
import { pick } from './pick.ts'
import { proof } from './proof.ts'
import { prune } from './prune.ts'
import { read } from './read.ts'
import { restore } from './restore.ts'
import { shot } from './shot.ts'

const COMMANDS: Record<string, Command> = {
  new: {
    run: newStudy,
    forms: [
      {
        usage: 'new <name> [--names a,b|--count 3] [--empty]',
        says: ['start a study; run it again on the same name to open the next round'],
      },
    ],
  },
  dev: {
    run: dev,
    forms: [
      {
        usage: 'dev [--port <n>] [--open] [--built]',
        says: ['serve the gallery + control panel', '— already running? it says so and stops'],
      },
    ],
    detail: `
  options   --built     serve rounds as builds rather than live — for a gallery reached
                        through a slow proxy. Recent studies build ahead, an older one
                        when it is opened, and each rebuilds once edits settle
            --no-shot   take no pictures: none for the library's cards, none beside a save`,
  },
  read: {
    run: read,
    forms: [
      {
        usage: 'read [ref] [--scope <name>]',
        says: ['what is actually on screen, as text', '— reach for this first; it is ~40x cheaper'],
      },
    ],
    detail: `
  options   --scope <name>       one data-atelier region — the common call
            --specimen <name>    one exhibit of a design that draws several
            --set dark=true      read a particular combination of knobs
            --css font-family    any computed property, by name
            --only contrast      one advisory check on its own`,
  },
  check: {
    run: check,
    forms: [
      {
        usage: 'check [ref]',
        says: [
          'is anything broken? the one command that fails',
          '— renders, manifest, then every knob',
        ],
      },
    ],
  },
  shot: {
    run: shot,
    forms: [
      { usage: 'shot [ref] [--set k=v]', says: ['headless PNGs — when you have to *see* it'] },
    ],
    detail: `
  options   --width 1280  --height 900  --dpr 1  --out <dir>
            --full               the whole design — when a shot says it cropped
            --scope <name>       crop to one data-atelier region — a cheap look
            --specimen <name>    one exhibit of a design that produces several
            --set dark=true      render one combination of the design's knobs
            --sweep pad=sm,md,lg one sheet comparing a knob's values
            --r2 [--bucket <name>]  publish that PNG, and print the link
                                 — renders at --dpr 2 and never shrinks a sheet:
                                   the reader is a person, not an agent
                                 — the ref must name a design; it cannot be sealed`,
  },
  proof: {
    run: proof,
    forms: [
      {
        usage: 'proof <path> [--as <name>]',
        says: [
          'look at a component that already exists',
          '— no study, no round; delete it when done',
        ],
      },
    ],
  },
  adopt: {
    run: adopt,
    forms: [
      {
        usage: 'adopt <path>... [--round <ref>]',
        says: ['copy real components in, frozen, imports repointed'],
      },
    ],
  },
  inject: {
    run: inject,
    forms: [
      {
        usage: 'inject <target> <host>',
        says: ['replace a component inside a live one, no copies'],
      },
      {
        usage: 'inject <host>',
        says: [
          'design something new inside a live one',
          '— for the subject you are changing, never retype it',
        ],
      },
    ],
  },
  brief: {
    run: brief,
    forms: [
      {
        usage: 'brief [ref] [--json]',
        says: [
          'a round in a page: claims, knobs, saves, notes',
          '— read this after a context clear, not the .tsx',
        ],
      },
    ],
  },
  catalogue: {
    run: catalogue,
    forms: [
      {
        usage: 'catalogue list',
        says: [
          'every component the repo declares, and the knobs its props types imply — no files, nothing generated; configure it with "catalogue" in .atelier/atelier.config.json',
        ],
      },
    ],
  },
  // Not `export` — a reserved word cannot be a function name. `newStudy` set the same
  // precedent for the same reason.
  export: {
    run: exportRound,
    forms: [
      {
        usage: 'export [ref] [--tweakable]',
        says: [
          'the round as one HTML file that runs anywhere',
          '— the real gallery, no Node, no checkout, no server',
          '— name a design instead and it goes out alone, with no library, claim, notes or panel around it',
        ],
      },
      {
        usage: 'export [ref] --password',
        says: ['seal it behind a password that ships inside the file'],
      },
      {
        usage: 'export [ref] --r2 [--bucket <name>]',
        says: [
          'publish it, and print the link — via your own wrangler login',
          '— one bucket per owner, named after the git remote',
        ],
      },
    ],
  },
  pick: {
    run: (argv, cwd) => pick(argv, cwd),
    forms: [
      {
        usage: 'pick <design> [--add] [--set k=v]',
        says: [
          'write the settled design into a round of its own, knobs replaced by the chosen values',
          '— swaps what is there; --add keeps it',
          '— archives the whole study too, when the repository names an archive',
        ],
      },
    ],
  },
  archive: {
    run: (argv, cwd) => archive(argv, cwd),
    forms: [
      {
        usage: 'archive <study>',
        says: [
          'store the whole study in the archive, as a dated record that is never changed',
          '— "archive" in .atelier/atelier.config.json names it: hidden git refs in this clone or on a remote, or a private R2 bucket',
        ],
      },
      {
        usage: 'archive --confirm',
        says: [
          'agree to push studies to the remote the config names, once per remote',
          '— whoever can read that repository can read them; an agent runs this only when told to',
        ],
      },
      {
        usage: 'archive --copy-from <local|refs|r2>',
        says: ['copy this repository’s records from where it used to archive; the originals stay'],
      },
    ],
    detail: `
  options   --remote <git URL>              with --copy-from refs, when it was not origin
            --bucket <name> [--account <id>]  with --copy-from r2`,
  },
  history: {
    run: (argv, cwd) => history(argv, cwd),
    forms: [
      {
        usage: 'history [study[/round][@date]] [--open] [--json]',
        says: [
          'what is archived, or one record as text',
          '— the newest unless @date says which; --open fetches its page',
        ],
      },
    ],
  },
  restore: {
    run: (argv, cwd) => restore(argv, cwd),
    forms: [
      {
        usage: 'restore <study>[@date]',
        says: ['bring an archived study back', '— stops if that study is already here'],
      },
    ],
  },
  note: {
    run: note,
    forms: [
      { usage: 'note [ref] "<text>"', says: ['write down what was decided, for that brief'] },
      {
        usage: 'note <study>/inspiration[/<n>] "<text>"',
        says: ['the same about a study’s references, or about one of them'],
      },
    ],
  },
  list: { run: list, forms: [{ usage: 'list', says: ['what exists'] }] },
  inspiration: {
    run: (argv, cwd) => inspiration(argv, cwd),
    forms: [
      {
        usage: 'inspiration add <study> <url> --line "<what to look at>"',
        says: [
          'capture a website as a reference for a study, which it starts if there is none',
          '— a site that refuses is kept without a picture',
        ],
      },
      {
        usage: 'inspiration add <study> --image <file> --line "<what to look at>"',
        says: ['add a picture you already have'],
      },
      {
        usage: 'inspiration picture <study> <n> [<file>]',
        says: ['take a poor or missing picture again, or supply one'],
      },
      {
        usage: 'inspiration approve <study> <n>... [--undo]',
        says: [
          'record an approval the person stated in chat, or that they took one back',
          '— never the agent’s own judgment; it is marked as recorded by the agent',
        ],
      },
      {
        usage: 'inspiration remove <study> <n>...',
        says: [
          'clear out references nobody reacted to',
          '— refuses one that is approved, was added by the person or has a note',
        ],
      },
      {
        usage: 'inspiration read <study> [--json]',
        says: ['what is approved, what is not, and every note — `brief` prints this too'],
      },
    ],
    detail: `
  options   --name "<name>"      what to call it; its site’s name otherwise
            --at "<words>"       some text on the page the line is about, or 35% for that far down
            --image <file>       a PNG, JPEG, WebP or GIF, instead of capturing the link`,
  },
  prune: {
    run: (argv, cwd) => prune(argv, cwd),
    forms: [
      {
        usage: 'prune [study|study/round|proof] [--derived] [--force]',
        says: [
          'what is taking up room, and the only thing that removes any of it — bare, it just reports',
          '— --derived frees shots, exports and cache, all of which come back on demand',
          '— refuses a study, round or design that is in neither git nor the archive; --force deletes it anyway',
        ],
      },
    ],
  },
  init: {
    run: init,
    forms: [{ usage: 'init', says: ['set up .atelier/ without creating a study'] }],
  },
}

const FOOTER = `
  Designs live at .atelier/<month>/<study>/<round>/<design>.tsx

  Refs are loose, and every part but the name is optional:
    checkout            latest round        checkout/v1      that round
    checkout/b          latest round, b     checkout/v1/b    that round, b
    2026-07/checkout/b  pinned to a month`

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

export const ATELIER: Tool = {
  name: 'atelier',
  summary: 'design harness',
  footer: FOOTER,
  commands: COMMANDS,
  before(command, rest, cwd) {
    refreshGenerated(command, cwd)
    log(command, rest, cwd)
  },
  // A gallery that forked this is told why, before the exit that would lose it.
  // Nothing happens here for a person running the command — see `report`.
  onError: (error) => report({ ok: false, error }),
}
