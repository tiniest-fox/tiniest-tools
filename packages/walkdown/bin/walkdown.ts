#!/usr/bin/env node
import { run } from '../src/cli/index.ts'
import { messageOf } from '../src/lib/errors.ts'

// Node strips the types off this file and its imports and runs what is left, so
// there is no build step in a checkout — see tsconfig.json.
run(process.argv.slice(2)).catch((err: unknown) => {
  console.error(`\n  walkdown: ${messageOf(err)}\n`)
  process.exit(1)
})
