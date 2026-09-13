#!/usr/bin/env node
import { messageOf } from '../src/lib/errors.ts'
import { report } from '../src/lib/exporter.ts'
import { run } from '../src/cli/index.ts'

// Node strips the types off this file and its imports and runs what is left, so
// there is no build step and nothing to keep in sync — see tsconfig.json.
run(process.argv.slice(2)).catch(async (err: unknown) => {
  const error = messageOf(err)
  console.error(`\n  atelier: ${error}\n`)
  // A gallery that forked this is told why, before the exit that would lose it.
  // Nothing happens here for a person running the command — see `report`.
  await report({ ok: false, error })
  process.exit(1)
})
