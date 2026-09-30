import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { it } from 'node:test'
import { THEME_CSS } from '../src/lib/theme.ts'
import { APP_ROOT, KIT_ROOT } from '../src/lib/paths.ts'

const declared = (css: string): string[] =>
  [...css.matchAll(/(--tf-[\w-]+)\s*:/g)].map((m) => m[1] ?? '')

/*
 * A shared property the chrome reads and nothing declares is not an error anywhere: the
 * rule falls back to its initial value, so a colour goes transparent or a face goes to
 * the browser's default, and the gallery keeps rendering. This is where that is caught.
 */
it('declares every shared property the chrome reads', () => {
  const base = fs.readFileSync(path.join(KIT_ROOT, 'ui', 'base.css'), 'utf8')
  const defined = new Set([...declared(THEME_CSS), ...declared(base)])
  const missing = new Set<string>()
  for (const file of fs.globSync('**/*.{css,tsx}', { cwd: APP_ROOT })) {
    const text = fs.readFileSync(path.join(APP_ROOT, file), 'utf8')
    for (const m of text.matchAll(/var\((--tf-[\w-]+)/g)) {
      const name = m[1] ?? ''
      if (!defined.has(name)) missing.add(`${name} in ${file}`)
    }
  }
  assert.deepEqual([...missing], [])
})
