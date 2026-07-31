import { dev } from './dev.js'
import { init } from './init.js'
import { list } from './list.js'
import { newProject } from './new.js'
import { shot } from './shot.js'

const HELP = `
  atelier — design scaffold

  atelier new <name> [--names a,b|--count 3] [--empty]
                                             start a project; run it again on the same
                                             name to open the next round
  atelier dev [--port 4321] [--open]         serve the gallery + control panel
  atelier shot [ref] [--all] [--set k=v]     headless PNGs (for the agent's own eyes)
  atelier list                               what exists
  atelier init                               set up .atelier/ without creating a project

  Designs live at .atelier/<month>/<project>/<round>/<design>.tsx

  Refs are loose, and every part but the name is optional:
    checkout            latest round        checkout/v1      that round
    checkout/b          latest round, b     checkout/v1/b    that round, b
    2026-07/checkout/b  pinned to a month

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
