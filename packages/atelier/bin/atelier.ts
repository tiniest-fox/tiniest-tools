#!/usr/bin/env node
import { messageOf } from '../src/lib/errors.ts'
import { run } from '../src/cli/index.ts'

// Node strips the types off this file and its imports and runs what is left, so
// there is no build step and nothing to keep in sync — see tsconfig.json.
run(process.argv.slice(2)).catch((err: unknown) => {
  console.error(`\n  atelier: ${messageOf(err)}\n`)
  process.exit(1)
})
