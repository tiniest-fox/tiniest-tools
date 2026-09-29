import assert from 'node:assert/strict'
import { it } from 'node:test'
import { commandHelp, helpText, type HelpText } from '../src/help.ts'

const help: HelpText = {
  name: 'demo',
  summary: 'a demo',
  commands: {
    go: { forms: [{ usage: 'go <thing>', says: ['go somewhere', '— and come back'] }] },
    far: {
      forms: [
        {
          usage: 'far <a-very-long-argument> [--with-a-flag <value>] [--and-another]',
          says: ['a long one'],
        },
      ],
      detail: '  options   --x   an option',
    },
  },
  footer: '  Things live somewhere.',
}

it('puts what a form says in one column, and below a usage too long to share a line', () => {
  const lines = helpText(help).split('\n')
  assert.equal(lines[1], '  demo — a demo')
  const go = lines.findIndex((l) => l.startsWith('  demo go <thing>'))
  const column = lines[go]?.indexOf('go somewhere') ?? -1
  assert.ok(column > '  demo go <thing>'.length)
  assert.equal(lines[go + 1], `${' '.repeat(column)}— and come back`)
  const far = lines.findIndex((l) => l.startsWith('  demo far'))
  assert.equal(lines[far + 1], `${' '.repeat(column)}a long one`)
})

it('ends with the footer and names the commands that say more', () => {
  const text = helpText(help)
  assert.match(text, /\n {2}Things live somewhere\.\n/)
  assert.match(text, /demo <command> --help says more about a command: far\n$/)
})

it('wraps a long line, hanging a note under its own text', () => {
  const long = { forms: [{ usage: 'x', says: [`— ${'word '.repeat(30)}`] }] }
  const lines = commandHelp({ ...help, commands: { x: long } }, 'x')
    .split('\n')
    .filter((l) => l.includes('word'))
  assert.ok(lines.length > 1)
  assert.ok(lines.every((l) => l.length <= 100))
  assert.match(lines[1] ?? '', /^ +word/)
  assert.equal(lines[1]?.indexOf('word'), (lines[0]?.indexOf('—') ?? 0) + 2)
})

it('prints one command with its detail', () => {
  assert.match(
    commandHelp(help, 'far'),
    /demo far <a-very-long-argument>[\s\S]*options {3}--x {3}an option/,
  )
})
