// # Scratch folders
//
// A test's throwaway folder under the OS temp dir, deleted when the test process ends, so
// no caller has to remember to.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** Every folder handed out in this process, waiting for the exit hook. */
const made = new Set<string>()

/**
 * A fresh folder named `<prefix>-XXXXXX` under the OS temp dir, removed when the process
 * exits.
 *
 * The hook is the process's `exit`, not a test's `after`. node:test runs a hook registered
 * inside a `before` as soon as that `before` returns, so a per-test hook would delete a
 * folder a suite's tests were about to use. `node --test` runs each file in its own process,
 * so a folder lives exactly as long as its file's tests, and `exit` runs after every hook,
 * however the file's tests ended.
 */
export function scratchDir(prefix: string): string {
  if (made.size === 0) process.once('exit', removeAll)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`))
  made.add(dir)
  return dir
}

/** Deletes every folder handed out, synchronously, because `exit` waits for nothing. */
function removeAll(): void {
  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true })
  made.clear()
}
