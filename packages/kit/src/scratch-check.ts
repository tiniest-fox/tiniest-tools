// # The leak check
//
// A `node --test` global setup that fails the run when its tests leave anything in the temp
// dir. Every package's `test` script loads it with `--test-global-setup`.
//
// The run gets a temp dir of its own rather than counting entries in the shared one before
// and after. Another checkout, or another repository, writes to the shared one while this
// run is going, and a count would blame this run for their folders. The test processes are
// spawned after `globalSetup` and inherit `TMPDIR`, which `os.tmpdir()` reads on every call,
// so everything they make lands here.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** The run's own temp dir, once `globalSetup` has made it. */
let runDir: string | null = null

/** Points the run's temp dir at a fresh folder inside the real one. */
export function globalSetup(): void {
  runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiniestfox-test-'))
  process.env['TMPDIR'] = runDir
}

/**
 * Removes the run's temp dir, and fails the run if a test left anything in it.
 *
 * It removes before it fails, so a leak costs a failed run and never a folder. The names
 * go to stderr as well as into the error: node:test exits non-zero for a teardown that
 * throws, but prints nothing of what it threw.
 */
export function globalTeardown(): void {
  if (runDir === null) return
  // Chromium's own scratch, named `.org.chromium.Chromium.<random>`, is sometimes still
  // there at teardown when every browser a test launched was closed, now and then, under the
  // load of a whole suite. No test makes it, so no test can make it with scratchDir, and the
  // rmSync below deletes it all the same.
  const left = fs
    .readdirSync(runDir)
    .filter((name) => !name.startsWith('.org.chromium.Chromium.'))
    .toSorted()
  fs.rmSync(runDir, { recursive: true, force: true })
  if (left.length === 0) return
  const message = `the tests left these in the temp dir; make each with the kit's scratchDir, which deletes it:\n${left.map((name) => `  ${name}\n`).join('')}`
  process.stderr.write(message)
  throw new Error(message)
}
