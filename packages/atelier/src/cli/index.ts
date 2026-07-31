import { dev } from './dev.ts'
import { init } from './init.ts'
import { list } from './list.ts'
import { newProject } from './new.ts'
import { shot } from './shot.ts'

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

/**
 * Every command takes the same two arguments and prints its own output. Some are
 * synchronous — `run` awaits either.
 */
type Command = (argv: string[], cwd: string) => void | Promise<void>

const COMMANDS: Record<string, Command> = { new: newProject, dev, shot, list, init }

export async function run(argv: string[]): Promise<void> {
  const [command, ...rest] = argv
  const cwd = process.cwd()

  if (command === undefined || command === 'help' || command === '--help' || command === '-h') {
    console.log(HELP)
    return
  }

  const handler = COMMANDS[command]
  if (handler === undefined) throw new Error(`unknown command "${command}"\n${HELP}`)

  await handler(rest, cwd)
}
