import assert from 'node:assert/strict'
import { it } from 'node:test'
import { run, type Tool } from '../src/cli.ts'
import { UsageError } from '../src/errors.ts'

function tool(calls: string[]): Tool {
  return {
    name: 'demo',
    summary: 'a demo',
    commands: {
      go: {
        run: (argv, cwd) => {
          calls.push(`go ${argv.join(' ')} in ${cwd}`)
        },
        forms: [{ usage: 'go <thing>', says: ['go somewhere'] }],
      },
      bad: {
        run: () => {
          throw new UsageError('bad <x> needs an x')
        },
        forms: [{ usage: 'bad <x>', says: ['fails'] }],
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

it('prints help for no command, help, and a command asked with --help; runs nothing', async (t) => {
  const printed = t.mock.method(console, 'log', () => {})
  const calls: string[] = []
  await run(tool(calls), [], '/')
  await run(tool(calls), ['--help'], '/')
  await run(tool(calls), ['go', '--help'], '/')
  assert.deepEqual(calls, [])
  assert.equal(printed.mock.callCount(), 3)
  assert.match(String(printed.mock.calls[2]?.arguments[0]), /demo go <thing> +go somewhere/)
})

it('answers a usage mistake with where the help is', async () => {
  await assert.rejects(run(tool([]), ['nope'], '/'), (err: unknown) => {
    assert.ok(err instanceof UsageError)
    assert.equal(err.message, 'unknown command "nope" — `demo help` lists them')
    return true
  })
  await assert.rejects(run(tool([]), ['bad'], '/'), (err: unknown) => {
    assert.ok(err instanceof UsageError)
    assert.equal(err.message, 'bad <x> needs an x\n  `demo bad --help` says how to call it')
    return true
  })
})
