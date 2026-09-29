/*
 * A tool's help, drawn from what its commands declare rather than written out by hand: a
 * hand-aligned column is the part of a help text that goes wrong first, and every tool
 * aligned its own differently. Each form of a command is its usage and what it says; the
 * usage sits in the left column and what it says wraps in the right one, or starts on the
 * next line when the usage is too long to leave room.
 */

/** One way to call a command. */
export interface Form {
  /** Everything after the tool's name: `export [ref] [--tweakable]`. */
  readonly usage: string
  /**
   * What it does, a line of intent each; each wraps on its own. One that starts with `—` is a
   * note on the line above it, and hangs under its own text when it wraps.
   */
  readonly says: readonly string[]
}

export interface HelpText {
  readonly name: string
  /** The line under the tool's name: what it is. */
  readonly summary: string
  readonly commands: Readonly<
    Record<string, { readonly forms: readonly Form[]; readonly detail?: string }>
  >
  /** Printed after the commands, as it is. */
  readonly footer?: string
}

const WIDTH = 100
const INDENT = '  '
/** Where what a form says begins, unless every usage is shorter. */
const MAX_COLUMN = 46

function wrap(text: string, width: number): string[] {
  const hang = text.startsWith('— ') ? '  ' : ''
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter((w) => w !== '')) {
    const next = line === '' ? word : `${line} ${word}`
    if (next.length > width && line !== '') {
      lines.push(line)
      line = `${hang}${word}`
    } else {
      line = next
    }
  }
  if (line !== '') lines.push(line)
  return lines
}

function formLines(name: string, forms: readonly Form[], column: number): string[] {
  const out: string[] = []
  const pad = ' '.repeat(column)
  for (const form of forms) {
    const usage = `${INDENT}${name} ${form.usage}`
    const said = form.says.flatMap((line) => wrap(line, WIDTH - column))
    const [first, ...rest] = said
    if (first === undefined) out.push(usage)
    else if (usage.length + 2 <= column) out.push(usage.padEnd(column) + first)
    else out.push(usage, pad + first)
    for (const line of rest) out.push(pad + line)
  }
  return out
}

function columnFor(name: string, forms: readonly Form[]): number {
  const longest = Math.max(0, ...forms.map((f) => INDENT.length + name.length + 1 + f.usage.length))
  return Math.min(longest + 2, MAX_COLUMN)
}

/** The whole tool: every command's forms, then the footer. */
export function helpText(help: HelpText): string {
  const all = Object.values(help.commands).flatMap((c) => c.forms)
  const column = columnFor(help.name, all)
  const detailed = Object.entries(help.commands).filter(([, c]) => c.detail !== undefined)
  const lines = [
    '',
    `${INDENT}${help.name} — ${help.summary}`,
    '',
    ...formLines(help.name, all, column),
  ]
  if (help.footer !== undefined)
    lines.push('', ...help.footer.replace(/^\n+|\n+$/g, '').split('\n'))
  if (detailed.length > 0) {
    const names = detailed.map(([name]) => name).join(', ')
    lines.push('', `${INDENT}${help.name} <command> --help says more about a command: ${names}`)
  }
  return `${lines.join('\n')}\n`
}

/** One command: its forms, and its detail when it has one. */
export function commandHelp(help: HelpText, command: string): string {
  const spec = help.commands[command]
  if (spec === undefined) return helpText(help)
  const lines = ['', ...formLines(help.name, spec.forms, columnFor(help.name, spec.forms))]
  if (spec.detail !== undefined)
    lines.push('', ...spec.detail.replace(/^\n+|\n+$/g, '').split('\n'))
  return `${lines.join('\n')}\n`
}
