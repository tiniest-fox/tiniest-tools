import { dev } from './dev.js'
import { init } from './init.js'
import { list } from './list.js'
import { newProject } from './new.js'
import { shot } from './shot.js'

const HELP = `
  atelier — design scaffold

  atelier new <name> [--names a,b|--count 3] [--empty]
                                             start a project, seeded with variant files
  atelier dev [--port 4321] [--open]         serve the gallery + control panel
  atelier shot [ref] [--all] [--set k=v]     headless PNGs (for the agent's own eyes)
  atelier list                               what exists
  atelier init                               set up .atelier/ without creating a project

  Refs are loose: "checkout", "checkout/b", or "2026-07/checkout/b".

  shot options   --width 1280  --height 900  --theme dark  --full  --out <dir>
`

const COMMANDS = { new: newProject, dev, shot, list, init }

export async function run(argv) {
  const [command, ...rest] = argv
  const cwd = process.cwd()

  if (!command || command === 'help' || command === '--help' || command === '-h') {
    console.log(HELP)
    return
  }

  const handler = COMMANDS[command]
  if (!handler) throw new Error(`unknown command "${command}"\n${HELP}`)

  await handler(rest, cwd)
}
