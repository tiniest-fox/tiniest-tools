import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * The package root — found rather than counted. `src/lib/paths.ts` is one depth in a
 * checkout and another under `dist/`, so walking up to the nearest `package.json` is the
 * only answer that is right from both.
 */
function packageRoot(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url))
  for (;;) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir
    const parent = path.dirname(dir)
    if (parent === dir) throw new Error('walkdown: could not locate the package root')
    dir = parent
  }
}

export const PKG_ROOT = packageRoot()
export const TEMPLATES = path.join(PKG_ROOT, 'templates')
