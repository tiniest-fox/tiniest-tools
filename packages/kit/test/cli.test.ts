import assert from 'node:assert/strict'
import { it } from 'node:test'
import { run, type Tool } from '../src/cli.ts'

function tool(calls: string[]): Tool {
  return {
    name: 'demo',
    help: 'demo — help',
    commands: {
      go: (argv, cwd) => {
        calls.push(`go ${argv.join(' ')} in ${cwd}`)
      },
    },
    before: (command) => calls.push(`before ${command}`),
  }
}

it('runs the named command with the rest of argv and the cwd, after `before`', async () => {
  const calls: string[] = []
  await run(tool(calls), ['go', 'a', '--b'], '/here')
  assert.deepEqual(calls, ['before go', 'go a --b in /here'])
})

it('prints help and runs nothing for no command, and fails an unknown one', async (t) => {
  const printed = t.mock.method(console, 'log', () => {})
  const calls: string[] = []
  await run(tool(calls), [], '/')
  await run(tool(calls), ['--help'], '/')
  await assert.rejects(run(tool(calls), ['nope'], '/'), /unknown command "nope"/)
  assert.deepEqual(calls, [])
  assert.equal(printed.mock.callCount(), 3)
})
