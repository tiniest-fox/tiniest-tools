import { messageOf, UsageError } from './errors.ts'
import { commandHelp, type Form, helpText } from './help.ts'

/*
 * The shape every tool's command line shares: `<tool> <command> ...argv`, help drawn from
 * what the commands declare, and one line on stderr and exit 1 for anything thrown. What a
 * tool does around its commands — refreshing generated files, logging what was reached for —
 * is its `before`, not a feature of this.
 *
 * This is the one place outside a tool's `src/cli/` that prints: it is the tool's command
 * line, run from its `bin/`, and printing is its whole job.
 */

/** A command reads its own argv and prints its own output. */
export type Run = (argv: string[], cwd: string) => void | Promise<void>

export interface Command {
  readonly run: Run
  /** The ways to call it, in the order help lists them. */
  readonly forms: readonly Form[]
  /** Printed by `<tool> <command> --help`, under the forms: options, examples. */
  readonly detail?: string
}

export interface Tool {
  readonly name: string
  /** The line under the tool's name in its help: what it is. */
  readonly summary: string
  readonly commands: Readonly<Record<string, Command>>
  /** Printed after the commands in the tool's help, as it is. */
  readonly footer?: string
  /** Runs before the named command, after it has been found. */
  readonly before?: (command: string, argv: string[], cwd: string) => void
  /** Awaited with the message of anything thrown, before the process exits. */
  readonly onError?: (message: string) => Promise<void>
}

const asksForHelp = (arg: string | undefined): boolean =>
  arg === 'help' || arg === '--help' || arg === '-h'

export async function run(tool: Tool, argv: string[], cwd: string): Promise<void> {
  const [name, ...rest] = argv
  if (name === undefined || asksForHelp(name)) {
    console.log(helpText(tool))
    return
  }
  const command = tool.commands[name]
  if (command === undefined) {
    throw new UsageError(`unknown command "${name}" — \`${tool.name} help\` lists them`)
  }
  if (rest.includes('--help') || rest.includes('-h')) {
    console.log(commandHelp(tool, name))
    return
  }
  tool.before?.(name, rest, cwd)
  try {
    await command.run(rest, cwd)
  } catch (err) {
    // A usage mistake is answered by the one command's help, so the error says where it is.
    if (err instanceof UsageError) {
      throw new UsageError(
        `${err.message}\n  \`${tool.name} ${name} --help\` says how to call it`,
        {
          cause: err,
        },
      )
    }
    throw err
  }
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
