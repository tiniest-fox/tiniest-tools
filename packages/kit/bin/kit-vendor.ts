#!/usr/bin/env node
import path from 'node:path'
import { messageOf } from '../src/errors.ts'
import { packageRoot } from '../src/paths.ts'
import { vendorKit } from '../src/vendor.ts'

// `kit-vendor <dist>`: run by a tool's `build` once `tsc` has emitted its `dist/`.
const dist = process.argv[2]
if (dist === undefined) {
  console.error("\n  kit-vendor <dist> — the directory a tool's tsc emitted\n")
  process.exit(1)
}
try {
  const { rewritten } = vendorKit(packageRoot(import.meta.url), path.resolve(dist))
  console.log(`kit-vendor: ${dist}/kit written, ${rewritten.length} files pointed at it`)
} catch (err) {
  console.error(`\n  kit-vendor: ${messageOf(err)}\n`)
  process.exit(1)
}
