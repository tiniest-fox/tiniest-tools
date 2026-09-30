import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { it } from 'node:test'
import { pathToFileURL } from 'node:url'
import { isObject } from '../src/json.ts'
import { vendorKit } from '../src/vendor.ts'

const KIT = path.resolve(import.meta.dirname, '..')

function dist(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-vendor-'))
  fs.writeFileSync(path.join(dir, 'package.json'), '{ "type": "module" }')
  const out = path.join(dir, 'dist')
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true })
    fs.writeFileSync(path.join(out, rel), text)
  }
  return out
}

it('compiles the kit into dist/kit and points every import at it, from any depth', async () => {
  const out = dist({
    'bin/tool.js':
      "import { messageOf } from '@tiniestfox/kit/errors'\nexport const m = messageOf('x')\n",
    'src/lib/deep.js':
      "import { parseArgs } from \"@tiniestfox/kit/args\"\nexport const f = parseArgs(['--a', 'b']).flags\n",
  })
  const { rewritten } = vendorKit(KIT, out)
  assert.deepEqual(rewritten.toSorted(), ['bin/tool.js', 'src/lib/deep.js'])
  assert.match(
    fs.readFileSync(path.join(out, 'bin/tool.js'), 'utf8'),
    /from '\.\.\/kit\/errors\.js'/,
  )
  assert.match(
    fs.readFileSync(path.join(out, 'src/lib/deep.js'), 'utf8'),
    /from "\.\.\/\.\.\/kit\/args\.js"/,
  )
  // The proof is that it loads: the kit's own imports inside dist/kit resolve too.
  const deep: unknown = await import(pathToFileURL(path.join(out, 'src/lib/deep.js')).href)
  assert.ok(isObject(deep))
  assert.deepEqual(deep['f'], { a: 'b' })
})

it('refuses an import of a module the kit does not export', () => {
  const out = dist({ 'a.js': "import { x } from '@tiniestfox/kit/nope'\n" })
  assert.throws(
    () => vendorKit(KIT, out),
    /imports @tiniestfox\/kit\/nope, which the kit does not export/,
  )
})

/**
 * A kit shaped like the UI section: a `.tsx` component importing a sibling module, a
 * stylesheet naming a font beside it, and exports that reach both through subpath patterns.
 * Written out rather than read from the real kit, whose UI section is being built alongside
 * this. `node_modules` is the real kit's, so its `tsc` and its build config do the compiling.
 */
function uiKit(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-ui-'))
  const files: Record<string, string> = {
    'package.json': JSON.stringify({
      type: 'module',
      exports: {
        './plain': './src/plain.ts',
        './ui/*': './src/ui/*.tsx',
        './ui/*.css': './src/ui/*.css',
      },
    }),
    'tsconfig.build.json': JSON.stringify({
      extends: path.join(KIT, 'tsconfig.build.json'),
      compilerOptions: { rootDir: 'src' },
      include: ['src'],
    }),
    'src/plain.ts': 'export const label = "plain"\n',
    // Stands in for `@types/react`, which the fixture has no business depending on.
    'src/jsx.d.ts': [
      "declare module 'react/jsx-runtime' {",
      '  export namespace JSX {',
      '    type Element = unknown',
      '    interface IntrinsicElements { [name: string]: unknown }',
      '  }',
      '  export function jsx(...args: unknown[]): unknown',
      '}',
    ].join('\n'),
    'src/ui/mark.tsx':
      'import { label } from \'../plain.ts\'\nexport function Mark() {\n  return <b className="tf-mark">{label}</b>\n}\n',
    'src/ui/base.css':
      "@font-face { font-family: Face; src: url('./fonts/face.woff2') format('woff2'); }\n",
    'src/ui/fonts/face.woff2': 'wOF2\u0000\u0001',
  }
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    fs.writeFileSync(path.join(root, rel), text)
  }
  fs.symlinkSync(path.join(KIT, 'node_modules'), path.join(root, 'node_modules'))
  return root
}

it('compiles .tsx, copies stylesheets and fonts, and resolves subpath patterns', () => {
  const kit = uiKit()
  const out = dist({
    'src/app.js': [
      "import { Mark } from '@tiniestfox/kit/ui/mark'",
      "import { label } from '@tiniestfox/kit/plain'",
      "import '@tiniestfox/kit/ui/base.css'",
      'export { Mark, label }',
      '',
    ].join('\n'),
  })
  const { rewritten, copied } = vendorKit(kit, out)
  assert.deepEqual(rewritten, ['src/app.js'])
  assert.equal(
    fs.readFileSync(path.join(out, 'src/app.js'), 'utf8'),
    [
      "import { Mark } from '../kit/ui/mark.js'",
      "import { label } from '../kit/plain.js'",
      "import '../kit/ui/base.css'",
      'export { Mark, label }',
      '',
    ].join('\n'),
  )
  // The component is JavaScript on the automatic runtime, and its own import was rewritten.
  const mark = fs.readFileSync(path.join(out, 'kit/ui/mark.js'), 'utf8')
  assert.match(mark, /from "react\/jsx-runtime"|from 'react\/jsx-runtime'/)
  assert.match(mark, /from '\.\.\/plain\.js'/)
  assert.doesNotMatch(mark, /<b/)
  // Everything tsc does not emit arrives byte for byte, where the stylesheet looks for it;
  // the declaration file is TypeScript, so it is not an asset.
  assert.deepEqual(copied.toSorted(), ['kit/ui/base.css', 'kit/ui/fonts/face.woff2'])
  for (const rel of ['ui/base.css', 'ui/fonts/face.woff2']) {
    assert.deepEqual(
      fs.readFileSync(path.join(out, 'kit', rel)),
      fs.readFileSync(path.join(kit, 'src', rel)),
    )
  }
})

it('refuses a name a subpath pattern matches when no file stands behind it', () => {
  const out = dist({ 'a.js': "import '@tiniestfox/kit/ui/nope'\n" })
  assert.throws(
    () => vendorKit(uiKit(), out),
    /imports @tiniestfox\/kit\/ui\/nope, which the kit does not export/,
  )
})
