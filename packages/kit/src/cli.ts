import { messageOf } from './errors.ts'

/*
 * The shape every tool's command line shares: `<tool> <command> ...argv`, a help text the
 * tool writes by hand, and one line on stderr and exit 1 for anything thrown. What a tool
 * does around its commands — refreshing generated files, logging what was reached for — is
 * its `before`, not a feature of this.
 *
 * This is the one place outside a tool's `src/cli/` that prints: it is the tool's command
 * line, run from its `bin/`, and printing is its whole job.
 */

/** A command reads its own argv and prints its own output. */
export type Command = (argv: string[], cwd: string) => void | Promise<void>

export interface Tool {
  readonly name: string
  /** Printed as it is, for `help`, `--help`, `-h`, no command at all, and an unknown one. */
  readonly help: string
  readonly commands: Readonly<Record<string, Command>>
  /** Runs before the named command, after it has been found. */
  readonly before?: (command: string, argv: string[], cwd: string) => void
  /** Awaited with the message of anything thrown, before the process exits. */
  readonly onError?: (message: string) => Promise<void>
}

export async function run(tool: Tool, argv: string[], cwd: string): Promise<void> {
  const [name, ...rest] = argv
  if (name === undefined || name === 'help' || name === '--help' || name === '-h') {
    console.log(tool.help)
    return
  }
  const command = tool.commands[name]
  if (command === undefined) {
    console.log(tool.help)
    throw new Error(`unknown command "${name}"`)
  }
  tool.before?.(name, rest, cwd)
  await command(rest, cwd)
}

/** What a tool's `bin/` calls. */
export function main(tool: Tool): void {
  run(tool, process.argv.slice(2), process.cwd()).catch(async (err: unknown) => {
    const message = messageOf(err)
    console.error(`\n  ${tool.name}: ${message}\n`)
    await tool.onError?.(message)
    process.exit(1)
  })
}
