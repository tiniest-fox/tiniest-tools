#!/usr/bin/env node
import { run } from '../src/cli/index.js'

run(process.argv.slice(2)).catch((err) => {
  console.error(`\n  atelier: ${err?.message ?? err}\n`)
  process.exit(1)
})
