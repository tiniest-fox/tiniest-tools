import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * The root of the package that `from` — a caller's `import.meta.url` — belongs to,
 * found rather than counted.
 *
 * A counted depth is right in a checkout and wrong from `dist/`, which is one directory
 * deeper, and it fails as a missing `templates/` file rather than as anything that names
 * the cause. Walking up to the nearest `package.json` is right from both, because `dist/`
 * does not contain one.
 *
 * The URL is the caller's, never this file's: resolved from here it would find the kit's
 * own root, not the tool's.
 */
export function packageRoot(from: string): string {
  const start = path.dirname(fileURLToPath(from))
  let dir = start
  for (;;) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir
    const parent = path.dirname(dir)
    if (parent === dir) throw new Error(`no package.json above ${start}`)
    dir = parent
  }
}
