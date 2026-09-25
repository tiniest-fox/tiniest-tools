import { build } from './build.ts'
import { check } from './check.ts'
import { hunks } from './hunks.ts'
import { init } from './init.ts'
import { read } from './read.ts'
import { reference } from './reference.ts'

const HELP = `
  walkdown — walk a merged change from its headline down to the hunks it touched

  walkdown hunks <commit> --repo <dir> [--ids | --json]
                                 the commit's hunks, each with the id a record names
  walkdown check <record.yaml> [--repo <dir>]
                                 is the record valid? with --repo, do its hunk ids resolve,
                                 and which hunks does nothing name (a warning)
  walkdown read <record.yaml> [--repo <dir>]
                                 the record as text, screen by screen: the top page, then
                                 each drawer that opens from it. With --repo, folded files
                                 print their counts and numbered lines
  walkdown build <record.yaml> --repo <dir> --out <file.html>
                                 one self-contained page of the record, opened from disk
                                 with no network. Refuses a record check --repo refuses
  walkdown reference [--json]    every field of the record format, from the schema
  walkdown init <dir>            write the authoring skill into <dir>, and keep it current

  The tool assumes nothing about where anything lives: every path is yours to give.
`

type Command = (argv: string[]) => void | Promise<void>

const COMMANDS: Record<string, Command> = { hunks, check, read, build, reference, init }

export async function run(argv: string[]): Promise<void> {
  const [name, ...rest] = argv
  if (name === undefined || name === 'help' || name === '--help' || name === '-h') {
    console.log(HELP)
    return
  }
  const command = COMMANDS[name]
  if (command === undefined) {
    console.log(HELP)
    throw new Error(`unknown command "${name}"`)
  }
  await command(rest)
}
